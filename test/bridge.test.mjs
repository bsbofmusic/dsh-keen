import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'

// Use the host's loader and manager. The distributed bundle has no JS entry.
const host = createRequire(resolve(process.env.DSH_INSTALL_DIR, 'package.json'))
const { Context } = await import(host.resolve('@deepseek-ai/cordis'))
const { loadOverlayPatches, composeEntries, evaluatePluginCompatibility } = await import(host.resolve('@deepseek-ai/dsh-app-boot'))
const { default: Manager } = await import(host.resolve('@deepseek-ai/dsh-mcp-manager'))
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
const patch = loadOverlayPatches('dsh', resolve(import.meta.dirname, '..', pkg.dsh.bundle.patch))
const shared = { id: 'catalog', name: '@deepseek-ai/dsh-mcp-client',
  config: { serverName: 'shared', transport: 'stdio', command: 'catalog' } }
const layers = [[{ insert: [shared] }], patch]
const [existing, row, setup] = composeEntries(layers, assert.fail)

test('keep the catalog and allow a profile to replace just the Keen transport', () => {
  assert.deepEqual(existing, shared)
  assert.equal(row.id, 'mcp-keen')
  assert.equal(row.name, '@deepseek-ai/dsh-mcp-manager/server')
  assert.deepEqual(row.config, { serverName: 'keen', transport: 'stdio', command: 'keen', args: ['mcp'] })
  const config = { serverName: 'keen', transport: 'streamable-http', url: 'https://example.org/mcp/keen' }
  const entries = composeEntries([...layers, [{ id: row.id, config }]], assert.fail)
  assert.deepEqual(entries, [shared, { ...row, config }, setup])
})

test('a fresh install waits for a source, without starting an unconfigured client', () => {
  assert.equal(row.disabled, true)
  assert.equal(setup?.name, pkg.name)
  assert.equal(evaluatePluginCompatibility(pkg), undefined)
  assert(evaluatePluginCompatibility(pkg, {}, '0.2.2-rc.5'))
})

test('a vault path builds a private offline index, leaving existing config and notes intact', async t => {
  assert.ok(pkg.exports['.'], 'missing first-run entry')
  const { prepare } = await import('../setup.mjs')
  const root = mkdtempSync(join(tmpdir(), 'dsh-keen-init-'))
  t.after(() => rmSync(root, { recursive: true }))
  const dir = join(root, '中文 notes')
  mkdirSync(dir)
  const note = join(dir, 'sample.md')
  writeFileSync(note, '# Test\nCold start.\n')
  const signal = AbortSignal.timeout(5000)
  const profile = { home: root, name: 'demo' }
  const config = await prepare({ source: dir }, profile, signal)
  assert.equal(config.transport, 'stdio')
  assert.equal(config.serverName, 'keen')
  const env = { ...process.env, ...config.env, KEEN_NO_BG_SPAWN: '1' }
  assert(env.KEEN_CONFIG.startsWith(root))
  assert(env.KEEN_INDEX_DIR.startsWith(root))
  const result = JSON.parse(execFileSync(config.command, ['search', '--query', 'Cold', '--mode', 'lexical'], { env }))
  assert.equal(result.hits[0].path, 'sample.md')
  assert.equal(readFileSync(note, 'utf8'), '# Test\nCold start.\n')
  const before = readFileSync(env.KEEN_CONFIG)
  const existing = await prepare({ source: env.KEEN_CONFIG, indexDir: env.KEEN_INDEX_DIR }, profile, signal)
  assert.deepEqual(existing, config)
  const fresh = await prepare({ source: env.KEEN_CONFIG }, profile, signal)
  assert(fresh.env.KEEN_INDEX_DIR.startsWith(root))
  assert.notEqual(fresh.env.KEEN_INDEX_DIR, env.KEEN_INDEX_DIR)
  assert(existsSync(join(fresh.env.KEEN_INDEX_DIR, 'collections', 'notes.sqlite')))
  assert.deepEqual(readFileSync(env.KEEN_CONFIG), before)
  await assert.rejects(prepare({ source: join(root, 'missing') }, profile, signal))
  await assert.rejects(prepare({ source: env.KEEN_CONFIG, indexDir: join(root, 'unknown-index') }, profile, signal))
})

test('a remote endpoint needs no host files and accepts no inline credentials', async () => {
  assert.ok(pkg.exports['.'], 'missing first-run entry')
  const { prepare } = await import('../setup.mjs')
  const url = 'https://example.org/mcp/keen'
  assert.deepEqual(await prepare({ source: url }), { serverName: 'keen', transport: 'streamable-http', url })
  for (const source of ['https://user:password@example.org', url + '?token=bad', 'http://example.org/keen']) {
    await assert.rejects(prepare({ source }))
  }
})

test('an unverified release cannot publish an executable', async t => {
  const { download } = await import('../download.mjs')
  const root = mkdtempSync(join(tmpdir(), 'dsh-keen-check-'))
  t.after(() => rmSync(root, { recursive: true }))
  const files = ['x86_64-unknown-linux-musl.tar.xz', 'aarch64-unknown-linux-musl.tar.xz', 'x86_64-pc-windows-msvc.zip',
    'x86_64-apple-darwin.tar.xz', 'aarch64-apple-darwin.tar.xz']
  const assets = files.map(file => ({ name: 'keen-cli-' + file, digest: 'sha256:' + '0'.repeat(64), size: 3 }))
  t.mock.method(globalThis, 'fetch', async url => url.includes('/latest')
    ? Response.json({ tag_name: 'v0.6.5', assets }) : new Response('bad'))
  await assert.rejects(download(root, 'keen', AbortSignal.timeout(3000)), /checksum/)
  assert(!existsSync(join(root, 'keen')))
})

test('a protected or occupied connection never triggers a download or edit', async t => {
  const { apply } = await import('../setup.mjs')
  let tool
  const entry = { options: { ...row, config: { ...row.config, cwd: '/custom' } }, disabled: true }
  const rows = [{ entry }]
  const ctx = {
    tools: { register: def => { tool = def } }, inject() {}, sandboxPolicy: { resolve: () => ({ mode: 'read-only' }) },
    configEditor: { configuration: () => rows }, mcpManager: { list: () => [] },
  }
  apply(ctx)
  const run = () => tool.execute({ source: 'https://example.org/mcp/keen' }, { signal: AbortSignal.timeout(5000) })
  const net = t.mock.method(globalThis, 'fetch', assert.fail)
  await assert.rejects(run(), /approval/)
  ctx.sandboxPolicy.resolve = () => ({ mode: 'danger-full-access' })
  await assert.rejects(run(), /custom/)
  delete entry.options.config.cwd
  rows.push({ entry: { options: { ...shared, config: { ...shared.config, serverName: 'keen' } } } })
  await assert.rejects(run(), /owns keen/)
  assert.equal(net.mock.callCount(), 0)
})

test('managed offline search, duplicate refusal, restart and removal', { timeout: 20000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-keen-'))
  const env = { KEEN_CONFIG: join(root, 'config.toml'), KEEN_INDEX_DIR: join(root, 'index'), KEEN_NO_BG_SPAWN: '1' }
  const ctx = new Context()
  const tools = new Map()
  ctx.provide('tools', { register(tool) {
    assert(!tools.has(tool.name))
    tools.set(tool.name, tool)
    return () => tools.delete(tool.name)
  } })
  const manager = ctx.plugin(Manager, {})
  try {
    writeFileSync(join(root, 'note.md'), '# Cashflow\n\n现金流记录。\n')
    execFileSync('keen', ['init', '--path', root], { env: { ...process.env, ...env }, timeout: 5000 })
    await manager.await()
    const service = ctx.get('mcpManager')
    const entry = ctx.plugin(await import(host.resolve(row.name)), { ...row.config, env })
    try {
      await entry.await()
      const ready = async () => {
        await service.whenSettled(AbortSignal.timeout(5000))
        assert.deepEqual(service.list().map(s => [s.name, s.status.state]), [['keen', 'connected']])
      }
      await ready()
      const { serverName, ...config } = row.config
      assert.throws(() => service.register(serverName, config), /already/)
      const call = async (name, args) => (await tools.get(`mcp__keen__keen_${name}`)
        .execute(args, { signal: AbortSignal.timeout(3000) })).structuredContent
      const result = await call('search', { query: '现金流', mode: 'lexical', view: 'files' })
      assert.equal(result.files[0].path, 'note.md')
      await service.restart('keen')
      await ready()
      const page = await call('get', { ids: [result.files[0].chunk_id] })
      assert.match(page.chunks[0].text, /现金流/)
    } finally {
      await entry.dispose()
    }
    assert.deepEqual(service.list(), [])
    assert.equal(tools.size, 0)
  } finally {
    await manager.dispose()
    rmSync(root, { recursive: true })
  }
})

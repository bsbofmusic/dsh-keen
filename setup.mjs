import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, realpath, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { isAbsolute, join, sep } from 'node:path'
import { isDeepStrictEqual, promisify } from 'node:util'

export const name = 'dsh-keen'
export const inject = ['profileContext', 'configEditor', 'pluginManager', 'mcpManager', 'mcpClientHost', 'tools', 'sandboxPolicy']
const usage = 'Keen · /keen local | /keen <绝对目录、配置路径或 MCP 地址 / absolute folder, TOML path or MCP URL>'
const run = promisify(execFile)
const binary = process.platform === 'win32' ? 'keen.exe' : 'keen'
const cache = p => join(p.home, 'cache', name, p.name, `${process.platform}-${process.arch}`)
const data = p => join(p.home, 'data', name, p.name)
const rowId = 'dsh-keen-server'
const ACTIVE = 2 // Cordis FiberState is a TypeScript const enum, not a runtime export.

// The DSH config editor writes overrides back to their owning layer. Setup is profile-only.
function checkOwner(profile) {
  const { loadOptionalPatches } = createRequire(profile.installAnchor)('@deepseek-ai/dsh-app-boot')
  for (const file of [join(profile.home, 'cordis.patch.yml'), ...profile.overlayPaths ?? []]) {
    const patches = loadOptionalPatches('dsh', file) ?? []
    if (patches.some(p => p.id === rowId || p.insert?.some(r => r.id === rowId))) {
      throw new Error('Keen 由共享层管理。The shared or launch configuration owns this row. No changes made.')
    }
  }
}

// Give one-shot CLI calls the same credential boundary as the DSH stdio client.
function environment(overrides) {
  const vars = Object.entries(process.env).filter(([key]) => !/^DSH_|KEY|PASSWORD|SECRET|TOKEN/i.test(key))
  return { ...Object.fromEntries(vars), ...overrides }
}

// Keep PATH installations under their original package manager. Never change PATH.
async function executable(profile, signal) {
  const dir = cache(profile)
  const cached = join(dir, binary)
  const env = environment()
  const usable = async command => {
    try {
      const opts = { env, signal, timeout: 5000, windowsHide: true }
      const version = JSON.parse((await run(command, ['--version'], opts)).stdout)
      if (version.name !== 'keen' || !version.version) return false
      const help = await run(command, ['mcp', '--help'], opts)
      return help.stdout.includes('--index-dir')
    } catch {
      signal.throwIfAborted()
      return false
    }
  }
  if (await usable(binary)) return binary
  if (await usable(cached)) return cached
  const { download } = await import('./download.mjs')
  await download(dir, binary, signal, env, usable)
  return cached
}

function migrationHint(command, env, external = false) {
  const windows = process.platform === 'win32'
  const quote = value => `'${value.replaceAll("'", windows ? "''" : "'\\''")}'`
  const exe = command === binary ? binary : (windows ? '& ' : '') + quote(command)
  const config = env.KEEN_CONFIG ? ` --config ${quote(env.KEEN_CONFIG)}` : ''
  const index = env.KEEN_INDEX_DIR ? ` --index-dir ${quote(env.KEEN_INDEX_DIR)}` : ''
  const after = external
    ? '迁移后请在连接器中保留原路径并重连。Reconnect in Connectors with the same paths.'
    : '迁移后请重试 /keen。After migration, retry /keen.'
  return `旧索引只读，请先备份索引目录再手动迁移。Legacy indexes are read-only. Back up the index directory before migration. (${windows ? 'PowerShell' : 'sh'})\n${exe} migrate --collection all${config}${index}\n${after}`
}

export async function prepare({ source, indexDir, collections }, profile, signal, notify) {
  if (!source || /[\0\r\n]|\$\{/.test(source + (indexDir ?? ''))) throw new Error(usage)
  if (/^https?:\/\//i.test(source)) {
    const url = new URL(source)
    const loopback = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
    if (indexDir || collections || url.username || url.password || url.search || url.hash || (!loopback && url.protocol !== 'https:')) {
      throw new Error('Supply a dedicated HTTPS or loopback MCP URL. Set credentials separately in Connectors.')
    }
    return { serverName: 'keen', transport: 'streamable-http', url: url.href }
  }
  if (source !== 'local' && !isAbsolute(source)) throw new Error(usage)
  const path = source === 'local' ? null : await realpath(source)
  const info = path && await stat(path)
  if (info && !info.isDirectory() && !(info.isFile() && /\.toml$/i.test(path))) throw new Error(usage)
  if (indexDir && (!isAbsolute(indexDir) || info?.isDirectory())) throw new Error('Use an absolute indexDir with local or config.toml.')
  if (collections && (indexDir || !info?.isFile() || !collections.length || collections.some(c => !c.trim() || /[,\0\r\n]/.test(c)))) {
    throw new Error('Select collections only when building from a TOML file.')
  }
  const command = await executable(profile, signal)
  const env = {}
  const cli = async (args, timeout = 15000) => {
    try {
      const result = await run(command, args, { env: environment(env), signal, timeout, windowsHide: true })
      return JSON.parse(result.stdout)
    } catch (error) {
      signal.throwIfAborted()
      if (['init', 'index'].includes(args[0]) && [error.stderr, error.stdout].some(s => s?.includes('uses legacy vectors. Run `keen migrate'))) {
        throw new Error(migrationHint(command, env))
      }
      if (error.stderr?.includes('no collections to index') || error.stdout?.includes('no collections to index')) {
        throw new Error('没有默认集合。Tell DSH which collections to index with this TOML file.')
      }
      throw new Error(`${command} ${args[0]} 执行失败。Check the host path, config and permissions, then retry /keen.`)
    }
  }
  if (path && !indexDir) {
    const id = createHash('sha256').update(path).digest('hex').slice(0, 20)
    const dir = join(data(profile), id)
    await mkdir(dir, { recursive: true, mode: 0o700 })
    env.KEEN_CONFIG = info.isDirectory() ? join(dir, 'config.toml') : path
    env.KEEN_INDEX_DIR = join(dir, 'index')
    if (info.isDirectory()) await cli(['init', '--path', path, '--name', 'notes'], 300000)
    else await cli(['index', '--no-embed', ...(collections ?? []).map(c => `--collection=${c}`)], 300000)
  } else {
    if (path) env.KEEN_CONFIG = path
    if (indexDir) env.KEEN_INDEX_DIR = indexDir
  }
  const status = await cli(['status'])
  if (!status.collections.some(c => c.built && !c.error && c.chunks > 0 &&
      (!collections || collections.includes('all') || collections.includes(c.name)))) {
    throw new Error('No indexed Markdown. Check the folder, or run keen index for your existing configuration.')
  }
  if (status.collections.some(c => c.vector_backend === 'sqlite-vec')) {
    notify?.(migrationHint(command, { KEEN_CONFIG: process.env.KEEN_CONFIG, KEEN_INDEX_DIR: status.index_dir, ...env }, Boolean(indexDir)))
  }
  return { serverName: 'keen', transport: 'stdio', command, args: ['mcp'], ...(Object.keys(env).length ? { env } : {}) }
}

async function connect(ctx, args, signal) {
  checkOwner(ctx.profileContext)
  const rows = ctx.configEditor.configuration()
  const row = rows.find(r => r.entry.options.id === rowId)
  if (!row || row.inserted || row.entry.options.name !== '@deepseek-ai/dsh-mcp-manager/server' ||
      row.entry.options.config?.serverName !== 'keen') throw new Error('Check the dsh-keen-server row in Connectors.')
  const { entry } = row
  const before = structuredClone(entry.options.config)
  const wasOff = entry.disabled
  if (rows.some(r => r !== row && r.entry.options.config?.serverName === 'keen') ||
      rows.some(r => r.entry.options.name === '@deepseek-ai/dsh-mcp-manager' && Object.hasOwn(r.entry.options.config?.servers ?? {}, 'keen')) ||
      (entry.disabled && ctx.mcpManager.list().some(s => s.name === 'keen'))) {
    throw new Error('Another connection owns keen. Keep one registration. No changes made.')
  }
  const allowed = ['serverName', 'transport', 'url', 'command', 'args', 'env']
  if (Object.keys(before).some(key => !allowed.includes(key)) ||
      (before.command && !['keen', binary, join(cache(ctx.profileContext), binary)].includes(before.command)) ||
      (before.env?.KEEN_INDEX_DIR && !before.env.KEEN_INDEX_DIR.startsWith(data(ctx.profileContext) + sep)) ||
      (before.env?.KEEN_CONFIG && !before.env.KEEN_INDEX_DIR) ||
      Object.keys(before.env ?? {}).some(k => !['KEEN_CONFIG', 'KEEN_INDEX_DIR'].includes(k)) ||
      (before.args && !isDeepStrictEqual(before.args, ['mcp']))) {
    throw new Error('已保留自定义设置，请在连接器中管理。Manage this custom connection in Plugins → Connectors.')
  }
  const active = async expected => {
    const fiber = entry.fiber
    await fiber?.await()
    if (fiber?.state !== ACTIVE || entry.fiber !== fiber || entry.disabled || !isDeepStrictEqual(entry.options.config, expected)) {
      throw new Error('当前 Keen 插件行未激活或已变更。Keen row inactive or changed. Check Connectors before retrying.')
    }
  }
  if (!wasOff) await active(before)
  let hint = ''
  const config = await prepare(args, ctx.profileContext, signal, text => { hint = `\n${text}` })
  const client = ctx.mcpClientHost
  const probe = await client.probe(client.validate(config, ['keen']), { signal })
  if (!probe.ok || !probe.closeConfirmed || probe.cleanupError || !['keen_search', 'keen_get'].every(k => probe.toolNames.includes(k))) {
    const stage = probe.ok ? 'expected keen_search and keen_get' : probe.stage
    throw new Error(`Keen 探测失败，未保存。Probe failed (${stage}). Check the source and retry /keen. Set credentials in Connectors.`)
  }
  signal.throwIfAborted()
  const replace = (expected, next) => ctx.configEditor.editRow(entry, current => {
    checkOwner(ctx.profileContext)
    if (!isDeepStrictEqual(current, expected)) throw new Error('Connection changed during setup. Retry.')
    return next
  })
  const toggle = async enabled => {
    checkOwner(ctx.profileContext)
    const result = await ctx.pluginManager.setPluginEnabled(entry.id, enabled)
    if (result.application !== 'applied') throw new Error(`Keen activation: ${result.application}. Check Plugins → Connectors.`)
  }
  if (entry.disabled !== wasOff || !isDeepStrictEqual(entry.options.config, before)) throw new Error('Connection changed. Retry.')
  const changed = !isDeepStrictEqual(config, before)
  if (changed) await replace(before, config)
  try {
    if (wasOff) await toggle(true)
    else if (!changed && (config.transport === 'stdio' || ctx.mcpManager.list().some(s => s.name === 'keen' && s.status.state === 'failed'))) {
      // Keen reads its TOML once per process, including when that path stays the same.
      await active(config)
      await ctx.mcpManager.restart('keen')
    }
    await active(config)
    for await (const servers of ctx.mcpManager.watch(AbortSignal.any([signal, AbortSignal.timeout(15000)]))) {
      const status = servers.find(s => s.name === 'keen')?.status
      if (status?.state === 'connected') {
        await active(config)
        return `Keen 已连接 / connected · ${status.toolCount} tools · ${config.transport}${hint}`
      }
      if (status?.state === 'failed') break
    }
    throw new Error('Keen 未连接。Check Plugins → Connectors and retry /keen.')
  } catch (error) {
    // A successful probe does not guarantee the persistent connection can start.
    if (isDeepStrictEqual(entry.options.config, config)) {
      if (wasOff && !entry.disabled) await toggle(false)
      if (changed) await replace(config, before)
    }
    throw error
  }
}

export function apply(ctx) {
  let busy = false
  const setup = async (args, signal) => {
    if (busy) throw new Error('Keen setup is already running.')
    busy = true
    try { return await connect(ctx, args, signal) } finally { busy = false }
  }
  ctx.inject(['commands'], ({ commands }) => commands.register({
    name: 'keen', description: 'Connect Keen / 连接笔记库', input: { hint: 'local | /path/to/notes | config.toml | URL' }, recordInput: false,
    async handler({ rawInput, signal }) {
      if (!rawInput.trim()) return { kind: 'success', text: usage }
      try { return { kind: 'success', text: await setup({ source: rawInput.trim() }, signal) } }
      catch (error) { return { kind: 'error', text: error.message } }
    },
  }))
  ctx.tools.register({
    name: 'dsh_keen_setup',
    description: 'Only on user request, connect Keen for this DSH profile. Local setup downloads missing Keen and indexes a supplied folder offline. Never pass secrets.',
    parameters: { type: 'object', additionalProperties: false, required: ['source'], properties: {
      source: { type: 'string', description: 'Absolute Markdown folder or Keen TOML path on the DSH host, local for existing defaults, or dedicated MCP URL.' },
      indexDir: { type: 'string', description: 'Existing index directory for local or TOML.' },
      collections: { type: 'array', items: { type: 'string' }, description: 'TOML only. Index the named collections on explicit request. Otherwise use Keen defaults.' },
    } },
    output: { schema: { type: 'string' }, render: (_, text) => [{ type: 'text', text }] },
    async execute(args, { agent, callId, signal }) {
      if (ctx.sandboxPolicy.resolve(agent ? { session: agent.session } : {}).mode !== 'danger-full-access') {
        const decision = agent && await ctx.get('approval')?.request({ agent, callId, signal, toolName: 'dsh_keen_setup',
          reason: `Set up Keen on this host for all profile sessions. May download Keen, index notes and save the connection. ${JSON.stringify(args)}` })
        if (decision !== 'allowed-once') throw new Error('Keen setup requires approval.')
      }
      signal.throwIfAborted()
      return setup(args, signal)
    },
  })
}

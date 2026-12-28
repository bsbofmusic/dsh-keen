import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { prepare } from '../setup.mjs'

function isolate(t, fetch = () => assert.fail('unexpected download')) {
  const home = mkdtempSync(join(tmpdir(), 'keen-private-'))
  const path = process.env.PATH
  t.after(() => { process.env.PATH = path; rmSync(home, { recursive: true }) })
  process.env.PATH = home
  t.mock.method(globalThis, 'fetch', fetch)
  return { home, name: 'demo' }
}

test('an outdated PATH installation gets an upgrade prompt before indexing or downloading', { skip: process.platform === 'win32' }, async t => {
  const profile = isolate(t)
  writeFileSync(join(profile.home, 'keen'), `#!/bin/sh
case "$1" in
  --version) echo '{"name":"keen","version":"0.7.1"}' ;;
  *) echo "$1" > "$PATH/invoked"; exit 1 ;;
esac\n`, { mode: 0o700 })
  await assert.rejects(prepare({ source: profile.home }, profile, AbortSignal.timeout(5000)), /0\.8.*PATH/i)
  assert(!existsSync(join(profile.home, 'invoked')))
  assert(!existsSync(join(profile.home, 'data')))
})

test('a failed setup after download leaves the previous cached command runnable and untouched', { skip: process.platform === 'win32' }, async t => {
  const tar = execFileSync('/bin/sh', ['-c', 'command -v tar'], { encoding: 'utf8' }).trim()
  const profile = isolate(t, async url => url.endsWith('/latest')
    ? Response.json({ tag_name: 'v0.8.0', assets: [asset] }) : new Response(archive))
  const { home } = profile
  symlinkSync(tar, join(home, 'tar'))
  const previous = join(home, 'cache', 'dsh-keen', profile.name, `${process.platform}-${process.arch}`)
  mkdirSync(previous, { recursive: true })
  const command = join(previous, 'keen')
  const launcher = `#!/bin/sh
if [ "$1" = mcp ]; then echo original; exit 0; fi
echo "$1" > "$PATH/probed"
echo '{"name":"keen","version":"0.7.1"}'\n`
  writeFileSync(command, launcher, { mode: 0o750 })
  const mode = statSync(command).mode

  const stem = `keen-cli-${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}-${process.platform === 'linux' ? 'unknown-linux-musl' : 'apple-darwin'}`
  mkdirSync(join(home, stem))
  writeFileSync(join(home, stem, 'keen'), `#!/bin/sh
[ "$1" = --version ] || exit 1
echo '{"name":"keen","version":"0.8.0"}'\n`)
  const archive = execFileSync(tar, ['-cf', '-', `${stem}/keen`], { cwd: home })
  const asset = { name: `${stem}.tar.xz`, size: archive.length, digest: 'sha256:' + createHash('sha256').update(archive).digest('hex') }
  await assert.rejects(prepare({ source: 'local' }, profile, AbortSignal.timeout(5000)), /status/)
  assert.equal(readFileSync(command, 'utf8'), launcher)
  assert.equal(statSync(command).mode, mode)
  assert(!existsSync(join(home, 'probed')))
  assert.equal(execFileSync(command, ['mcp'], { encoding: 'utf8' }).trim(), 'original')
})

test('a cached engine stays offline and reports partial availability without private diagnostics', { skip: process.platform === 'win32' }, async t => {
  const profile = isolate(t)
  const cache = join(profile.home, 'cache', 'dsh-keen', profile.name, 'turso', `${process.platform}-${process.arch}`)
  mkdirSync(cache, { recursive: true })
  const command = join(cache, 'keen')
  writeFileSync(command, `#!/bin/sh
case "$1" in
  --version) echo '{"name":"keen","version":"0.8.0"}' ;;
  status) echo '{"collections":[{"built":true,"chunks":1,"error":null},{"built":false,"chunks":0,"error":"private diagnostic"}]}' ;;
  *) echo 'private diagnostic' >&2; exit 1 ;;
esac\n`, { mode: 0o700 })
  const signal = AbortSignal.timeout(5000)
  let warning = ''
  const config = await prepare({ source: 'local' }, profile, signal, message => { warning = message })
  assert.equal(config.command, command)
  assert.equal(config.env, undefined)
  assert.match(warning, /some collections/i)
  assert.doesNotMatch(warning, /private/)
  await assert.rejects(prepare({ source: profile.home }, profile, signal), ({ message }) => {
    assert.match(message, /init/)
    assert.doesNotMatch(message, /private/)
    return true
  })
})

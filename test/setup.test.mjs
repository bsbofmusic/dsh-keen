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

for (const [platform, arch] of [['darwin', 'arm64'], ['win32', 'x64'], ['linux', 'arm']]) {
  test(`${platform}/${arch} allows HTTP but rejects local setup before probing or downloading`, async t => {
    const profile = isolate(t)
    t.mock.property(process, 'platform', platform)
    t.mock.property(process, 'arch', arch)
    writeFileSync(join(profile.home, 'keen'), '#!/bin/sh\necho "$1" > "$PATH/probed"\n', { mode: 0o700 })
    for (const source of ['local', join(profile.home, 'missing')]) {
      await assert.rejects(prepare({ source }, profile, AbortSignal.timeout(5000)), /Linux/)
    }
    const source = 'https://example.org/mcp/keen'
    assert.deepEqual(await prepare({ source }), { serverName: 'keen', transport: 'streamable-http', url: source })
    assert(!existsSync(join(profile.home, 'probed')))
    assert.equal(fetch.mock.callCount(), 0)
  })
}

test('an outdated PATH installation gets an upgrade prompt before indexing or downloading', async t => {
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

test('Linux arm64 installs the aarch64 archive and preserves the old cache if setup fails', async t => {
  t.mock.property(process, 'arch', 'arm64')
  const [tar, xz] = execFileSync('/bin/sh', ['-c', 'command -v tar; command -v xz'], { encoding: 'utf8' }).trim().split('\n')
  const stem = 'keen-cli-aarch64-unknown-linux-musl'
  const profile = isolate(t, async url => {
    if (url.endsWith('/latest')) return Response.json({ tag_name: 'v0.8.1', assets: [asset] })
    assert.equal(url, `https://github.com/bsbofmusic/keen/releases/download/v0.8.1/${stem}.tar.xz`)
    return new Response(archive)
  })
  const { home } = profile
  symlinkSync(tar, join(home, 'tar'))
  symlinkSync(xz, join(home, 'xz'))
  const previous = join(home, 'cache', 'dsh-keen', profile.name, 'linux-arm64')
  mkdirSync(previous, { recursive: true })
  const command = join(previous, 'keen')
  const launcher = `#!/bin/sh
if [ "$1" = mcp ]; then echo original; exit 0; fi
echo "$1" > "$PATH/probed"
echo '{"name":"keen","version":"0.7.1"}'\n`
  writeFileSync(command, launcher, { mode: 0o750 })
  const mode = statSync(command).mode

  mkdirSync(join(home, stem))
  writeFileSync(join(home, stem, 'keen'), `#!/bin/sh
[ "$1" = --version ] || exit 1
echo '{"name":"keen","version":"0.8.1"}'\n`)
  const archive = execFileSync(tar, ['-cJf', '-', `${stem}/keen`], { cwd: home })
  const asset = { name: `${stem}.tar.xz`, size: archive.length, digest: 'sha256:' + createHash('sha256').update(archive).digest('hex') }
  await assert.rejects(prepare({ source: 'local' }, profile, AbortSignal.timeout(5000)), /status/)
  assert(existsSync(join(home, 'cache', 'dsh-keen', profile.name, 'turso', 'linux-arm64', 'keen')))
  assert.equal(readFileSync(command, 'utf8'), launcher)
  assert.equal(statSync(command).mode, mode)
  assert(!existsSync(join(home, 'probed')))
  assert.equal(execFileSync(command, ['mcp'], { encoding: 'utf8' }).trim(), 'original')
})

test('a cached engine stays offline and reports partial availability without private diagnostics', async t => {
  const profile = isolate(t)
  const cache = join(profile.home, 'cache', 'dsh-keen', profile.name, 'turso', `linux-${process.arch}`)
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

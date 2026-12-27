// Cold local setup only. Extract a single verified executable, never run a shell installer.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

export async function download(dir, binary, cancel, env, usable) {
  const win = process.platform === 'win32'
  const os = { linux: 'unknown-linux-musl', darwin: 'apple-darwin', win32: 'pc-windows-msvc' }[process.platform]
  const cpu = { x64: 'x86_64', arm64: 'aarch64' }[process.arch]
  if (!os || !cpu) throw new Error('Use an existing Keen installation or a remote endpoint on this platform.')
  const stem = `keen-cli-${cpu}-${os}`
  const asset = `${stem}.${win ? 'zip' : 'tar.xz'}`
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(90000)])
  const get = async url => {
    const response = await fetch(url, { signal })
    if (!response.ok) throw new Error(`Keen release download failed (HTTP ${response.status}). Install Keen locally and retry.`)
    return response
  }
  const release = await (await get('https://api.github.com/repos/bsbofmusic/keen/releases/latest')).json()
  const file = release.assets.find(a => a.name === asset)
  if (!file?.digest?.startsWith('sha256:') || file.size > 64 * 1024 * 1024) {
    throw new Error(`No verified Keen release for ${cpu}-${os}. Install Keen locally or use a gateway.`)
  }
  const url = `https://github.com/bsbofmusic/keen/releases/download/${encodeURIComponent(release.tag_name)}/${asset}`
  const data = Buffer.from(await (await get(url)).arrayBuffer())
  if (data.length !== file.size || `sha256:${createHash('sha256').update(data).digest('hex')}` !== file.digest) {
    throw new Error('Keen release checksum mismatch. No executable installed.')
  }
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const stage = await mkdtemp(join(dir, '.install-'))
  try {
    const archive = join(stage, asset)
    await writeFile(archive, data)
    const { stdout } = await promisify(execFile)('tar', ['-xOf', archive, win ? binary : `${stem}/${binary}`],
      { encoding: 'buffer', maxBuffer: 128 * 1024 * 1024, signal, env, windowsHide: true }).catch(() => {
      signal.throwIfAborted()
      throw new Error(`Keen needs ${win ? 'Windows tar.exe' : 'tar with xz support'} to unpack. Install Keen manually or use a gateway.`)
    })
    if (!stdout.length) throw new Error('Keen release contains no executable.')
    await writeFile(join(stage, binary), stdout, { mode: 0o700 })
    if (!await usable(join(stage, binary))) throw new Error('Downloaded Keen could not start. Check execution permissions or install Keen manually.')
    await rename(join(stage, binary), join(dir, binary))
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

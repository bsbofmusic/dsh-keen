// Cold local setup only. Extract a single verified executable, never run a shell installer.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'

export function linuxTarget() {
  const cpu = { x64: 'x86_64', arm64: 'aarch64' }[process.arch]
  if (process.platform !== 'linux' || !cpu) {
    throw new Error('本地接入仅支持 Linux x86_64 或 aarch64。Use a dedicated MCP URL on other hosts.')
  }
  return `${cpu}-unknown-linux-musl`
}

export async function download(destination, cancel, env, usable) {
  const target = linuxTarget()
  const stem = `keen-cli-${target}`
  const asset = `${stem}.tar.xz`
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(90000)])
  const get = async url => {
    const response = await fetch(url, { signal })
    if (!response.ok) throw new Error(`Keen release download failed (HTTP ${response.status}). Install Keen locally and retry.`)
    return response
  }
  const release = await (await get('https://api.github.com/repos/bsbofmusic/keen/releases/latest')).json()
  const file = release.assets.find(a => a.name === asset)
  if (!file?.digest?.startsWith('sha256:') || file.size > 64 * 1024 * 1024) {
    throw new Error(`No verified Keen release for ${target}. Install Keen locally or use a gateway.`)
  }
  const url = `https://github.com/bsbofmusic/keen/releases/download/${encodeURIComponent(release.tag_name)}/${asset}`
  const data = Buffer.from(await (await get(url)).arrayBuffer())
  if (data.length !== file.size || `sha256:${createHash('sha256').update(data).digest('hex')}` !== file.digest) {
    throw new Error('Keen release checksum mismatch. No executable installed.')
  }
  const dir = dirname(destination)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const stage = await mkdtemp(join(dir, '.install-'))
  try {
    const archive = join(stage, asset)
    await writeFile(archive, data)
    const { stdout } = await promisify(execFile)('tar', ['-xOf', archive, `${stem}/keen`],
      { encoding: 'buffer', maxBuffer: 128 * 1024 * 1024, signal, env }).catch(() => {
      signal.throwIfAborted()
      throw new Error('Keen needs tar with xz support to unpack. Install Keen manually or use a gateway.')
    })
    if (!stdout.length) throw new Error('Keen release contains no executable.')
    const binary = join(stage, 'keen')
    await writeFile(binary, stdout, { mode: 0o700 })
    if (!await usable(binary)) throw new Error('Downloaded Keen could not start. Check execution permissions or install Keen manually.')
    await rename(binary, destination)
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, realpath, stat } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { isDeepStrictEqual, promisify } from 'node:util'

export const name = 'dsh-keen'
export const inject = ['profileContext', 'configEditor', 'pluginManager', 'mcpManager', 'mcpClientHost', 'tools', 'sandboxPolicy']
const usage = 'Keen · /keen local | /keen <绝对目录、配置路径或 MCP 地址 / absolute folder, TOML path or MCP URL>'
const run = promisify(execFile)

// Give one-shot CLI calls the same credential boundary as the DSH stdio client.
function environment(overrides) {
  const vars = Object.entries(process.env).filter(([key]) => !/^DSH_|KEY|PASSWORD|SECRET|TOKEN/i.test(key))
  return { ...Object.fromEntries(vars), ...overrides }
}

// Keep PATH installations under their original package manager. Never change PATH.
async function executable(profile, signal) {
  const binary = process.platform === 'win32' ? 'keen.exe' : 'keen'
  const dir = join(profile.home, 'cache', name, profile.name, `${process.platform}-${process.arch}`)
  const cached = join(dir, binary)
  for (const command of [binary, cached]) {
    try {
      const { stdout } = await run(command, ['--version'], { env: environment(), signal, timeout: 5000 })
      if (JSON.parse(stdout).name !== 'keen') throw new Error('Unexpected executable.')
      return command
    } catch (error) {
      signal.throwIfAborted()
      if (error.code !== 'ENOENT') throw new Error('Could not verify the Keen CLI. Check keen --version on the DSH host.')
    }
  }
  const { download } = await import('./download.mjs')
  await download(dir, binary, signal, environment())
  return cached
}

export async function prepare({ source, indexDir }, profile, signal) {
  if (!source || /[\0\r\n]|\$\{/.test(source + (indexDir ?? ''))) throw new Error(usage)
  if (/^https?:\/\//i.test(source)) {
    const url = new URL(source)
    const loopback = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
    if (indexDir || url.username || url.password || url.search || url.hash || (!loopback && url.protocol !== 'https:')) {
      throw new Error('Supply a dedicated HTTPS or loopback MCP URL. Set credentials separately in Connectors.')
    }
    return { serverName: 'keen', transport: 'streamable-http', url: url.href }
  }
  if (source !== 'local' && !isAbsolute(source)) throw new Error(usage)
  const path = source === 'local' ? null : await realpath(source)
  const info = path && await stat(path)
  if (info && !info.isDirectory() && !(info.isFile() && /\.toml$/i.test(path))) throw new Error(usage)
  if (indexDir && (!isAbsolute(indexDir) || info?.isDirectory())) throw new Error('Use an absolute indexDir with local or config.toml.')
  const command = await executable(profile, signal)
  const env = {}
  const cli = async (args, timeout = 15000) => {
    try {
      const result = await run(command, args, { env: environment(env), signal, timeout, windowsHide: true })
      return JSON.parse(result.stdout)
    } catch {
      signal.throwIfAborted()
      throw new Error(`Keen ${args[0]} failed. Check the source and permissions with keen doctor on the DSH host.`)
    }
  }
  if (path && !indexDir) {
    const id = createHash('sha256').update(path).digest('hex').slice(0, 20)
    const dir = join(profile.home, 'data', name, profile.name, id)
    await mkdir(dir, { recursive: true, mode: 0o700 })
    env.KEEN_CONFIG = info.isDirectory() ? join(dir, 'config.toml') : path
    env.KEEN_INDEX_DIR = join(dir, 'index')
    if (info.isDirectory()) await cli(['init', '--path', path, '--name', 'notes'], 300000)
    else await cli(['index', '--no-embed'], 300000)
  } else {
    if (path) env.KEEN_CONFIG = path
    if (indexDir) env.KEEN_INDEX_DIR = indexDir
  }
  const status = await cli(['status'])
  if (!status.collections.some(c => c.built && !c.error && c.chunks > 0)) {
    throw new Error('No indexed Markdown. Check the folder, or run keen index for your existing configuration.')
  }
  return { serverName: 'keen', transport: 'stdio', command, args: ['mcp'], ...(Object.keys(env).length ? { env } : {}) }
}

async function connect(ctx, args, signal) {
  const rows = ctx.configEditor.configuration()
  const row = rows.find(r => r.entry.options.id === 'mcp-keen')
  if (!row || row.inserted || row.entry.options.name !== '@deepseek-ai/dsh-mcp-manager/server' ||
      row.entry.options.config?.serverName !== 'keen') throw new Error('Check the mcp-keen row in Connectors.')
  const { entry } = row
  const before = entry.options.config
  if (rows.some(r => r !== row && r.entry.options.config?.serverName === 'keen') ||
      (entry.disabled && ctx.mcpManager.list().some(s => s.name === 'keen'))) {
    throw new Error('Another connection owns keen. Keep one registration. No changes made.')
  }
  const allowed = ['serverName', 'transport', 'url', 'command', 'args', 'env']
  if (Object.keys(before).some(key => !allowed.includes(key)) ||
      Object.keys(before.env ?? {}).some(k => !['KEEN_CONFIG', 'KEEN_INDEX_DIR'].includes(k)) ||
      (before.args && !isDeepStrictEqual(before.args, ['mcp']))) {
    throw new Error('This connection has custom settings. Manage it in Connectors to preserve them.')
  }
  const config = await prepare(args, ctx.profileContext, signal)
  const client = ctx.mcpClientHost
  const probe = await client.probe(client.validate(config, ['keen']), { signal })
  if (!probe.ok || !probe.closeConfirmed || probe.cleanupError || !['keen_search', 'keen_get'].every(k => probe.toolNames.includes(k))) {
    throw new Error('Keen connection test failed. Check the source in Connectors. No connection settings saved.')
  }
  signal.throwIfAborted()
  if (!isDeepStrictEqual(config, before)) {
    await ctx.configEditor.editRow(entry, current => {
      if (!isDeepStrictEqual(current, before)) throw new Error('Connection changed during setup. Retry.')
      return config
    })
  }
  if (entry.disabled) {
    const result = await ctx.pluginManager.setPluginEnabled(entry.id, true)
    if (result.application !== 'applied') throw new Error(`Keen activation: ${result.application}. Check Plugins → Connectors.`)
  }
  for await (const servers of ctx.mcpManager.watch(AbortSignal.any([signal, AbortSignal.timeout(15000)]))) {
    const status = servers.find(s => s.name === 'keen')?.status
    if (status?.state === 'connected') return `Keen 已连接 / connected · ${status.toolCount} tools · ${config.transport}`
    if (status?.state === 'failed') break
  }
  throw new Error('Keen is not connected yet. Check Plugins → Connectors.')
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

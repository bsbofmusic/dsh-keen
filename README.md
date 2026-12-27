# Keen for DeepSeek Harness

[中文说明](#中文说明) · [Keen engine](https://github.com/bsbofmusic/keen) · [Releases](https://github.com/bsbofmusic/dsh-keen/releases)

Search Markdown notes from DSH. Install the bundle, then tell DSH which folder, Keen configuration or dedicated MCP endpoint to use. Setup runs only on request. The [DSH MCP manager](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.5/packages/mcp/mcp-manager/README.md#declaring-a-server-as-its-own-row) connects directly to Keen and discovers its tools. Keen owns indexing, search, models and refreshes.

## Get started

Use DSH Web or Desktop with the MCP manager and profile hot reload, version 0.3.0-rc.5 or later. Under **Plugins → Experimental plugins**, enable **Custom plugin indexes**, then add the [Keen index](https://raw.githubusercontent.com/bsbofmusic/dsh-keen/main/index.json) in **Discover**. Alternatively, install `github:bsbofmusic/dsh-keen` under **Add plugin**. Select **Enable now**. The server stays off until setup succeeds. Installation alone never downloads Keen or reads notes.

Ask DSH to “connect Keen to my Markdown folder at /home/me/notes” or enter **one** command in chat. Supply an absolute path on the DSH host. Spaces are fine, without quotes.

| Starting point | Example | What happens |
| --- | --- | --- |
| Markdown folder | `/keen /home/me/notes` | Keen creates a private offline keyword index. |
| Working Keen defaults | `/keen local` | Reuse the configured collections and index without rebuilding. |
| Keen config file | `/keen /home/me/keen.toml` | Keen builds a separate keyword index with `--no-embed`. To reuse a specific index, give the agent both the config and index directory paths. |
| Existing MCP gateway | `/keen https://example.org/mcp/keen` | Connect to the dedicated endpoint over Streamable HTTP. No local engine is needed. |

After connection, ask DSH to find a note and quote the matching lines. For large results, request `view="files"` then read by ID. Test or switch the connection under **Plugins → Connectors → keen** when Connectors is enabled. `keen_doctor` checks index health separately.

## Operating notes

- The command and `dsh_keen_setup` use the same setup function. The agent needs full access or one-call approval. The saved connection applies to all sessions in this profile. Existing custom settings and duplicate names should be managed in Connectors.
- A TOML file uses its default collections. If none are selected, tell the agent which collections to index and name them in searches. After editing the file, repeat setup to reconnect just Keen.
- Local setup prefers `keen` on the host's PATH. If missing, it caches the latest [official release](https://github.com/bsbofmusic/keen/releases/latest) after checking the GitHub asset SHA-256. This requires GitHub access and `tar` with xz support on Linux/macOS or Windows `tar.exe` with ZIP support. Supported release targets are Linux/macOS x64 and arm64, Windows x64. For an air-gapped host, preinstall Keen. Avoid unrelated npm packages named `keen` or `keen-cli`.
- New data and the optional executable live under the DSH home in `data/dsh-keen` and `cache/dsh-keen`, separated by profile. Disabling or uninstalling keeps them. The bundle does not change PATH, add a daemon or proxy searches. For manual setup, `keen init --path ./notes` builds a new index and `keen index` refreshes it.
- Use trusted HTTPS or loopback endpoints. Keep credentials in Connectors, outside chat and URLs. A `shared` catalog can coexist with `keen`. Keep one owner of `keen`, including disabled manager dictionary entries. A gateway uses the same `dsh-keen-server` row as local mode.
- Keen leaves Markdown files unchanged. Later searches may refresh the derived index or send queries and passages to providers configured in Keen. For offline keyword queries use `mode="lexical"`.
- **Upgrading from v0.1.2** keeps the `mcp__keen__` namespace. The old `mcp-keen` row becomes `dsh-keen-server` to avoid collisions. Run `/keen local` for the default setup. For a custom command, index, or credentials, transfer those settings in Connectors before switching on the new row. The old overrides are left alone. For profiles without a manager, such as stock ACP or headless, keep the [direct bridge](https://github.com/bsbofmusic/dsh-keen/tree/v0.1.2).

## 中文说明

`dsh-keen` 负责首次接入。DSH 原生管理连接、启停和工具发现，所有检索直接交给 [Keen 本体](https://github.com/bsbofmusic/keen/blob/main/README.zh-CN.md)。

### 安装后只需给一次配置

使用带 MCP 管理器和热重载的 DSH Web 或 Desktop，版本从 0.3.0-rc.5 起。在「插件 → 实验性插件」启用「自定义插件索引」，在「发现」添加 [Keen 索引源](https://raw.githubusercontent.com/bsbofmusic/dsh-keen/main/index.json)。也可通过「添加插件」安装 `github:bsbofmusic/dsh-keen`。安装后点「立即启用」。首次配置成功才会自动打开连接，单独安装不会下载引擎或扫描笔记。

直接告诉 DSH「用 Keen 接入我的笔记目录 /home/me/notes」，或在对话框输入下列任意一条。请使用 **DSH 所在机器**的绝对路径，路径含空格也无需引号。

| 你已有的资料 | 示例 | 首次接入行为 |
| --- | --- | --- |
| 一个 Markdown 目录 | `/keen /home/me/notes` | 由 Keen 建立独立的离线关键词索引。 |
| 正在使用的默认 Keen 配置和索引 | `/keen local` | 直接复用，不重建。 |
| 一份 Keen 配置 | `/keen /home/me/keen.toml` | 用 `--no-embed` 单独建关键词索引。已有专用索引时，把配置文件和索引目录两个路径一起告诉 DSH 即可复用。 |
| 已有共享网关 | `/keen https://example.org/mcp/keen` | 直连专用端点，无需本地引擎。 |

看到已连接后，让 DSH「找一篇关于现金流的笔记，并回读命中原文」。启用连接器后，可在「插件 → 连接器 → keen」测试、切换或停用连接。索引健康单独看 `keen_doctor`。

### 边界与升级

- 配置对当前 Profile 的所有会话生效。Agent 使用 `dsh_keen_setup` 需要完整权限或本次授权。已有自定义连接时请在连接器里调整。密钥交给凭据管理，不要放进聊天或 URL。远程使用可信 HTTPS 或本机回环地址。
- TOML 模式沿用配置中的默认集合。没有默认集合时，请告诉 DSH 具体要索引和搜索的集合名。修改原配置后重复接入即可单独重连 Keen。
- 本地优先使用 PATH 中的 Keen。缺少时从 [Keen 官方发行页](https://github.com/bsbofmusic/keen/releases/latest) 下载并校验 SHA-256。Linux 和 macOS 支持 x64、arm64，需 `tar` 支持 xz。Windows x64 需系统 `tar.exe` 支持 ZIP。离线环境请提前安装 Keen。npm 同名包属于其他项目。
- 新建资料和按需下载的程序分别保存在 DSH 主目录的 `data/dsh-keen` 与 `cache/dsh-keen` 下，按 Profile 隔离。停用或卸载会保留它们。插件不改 PATH、不加守护进程。手动新建索引用 `keen init --path ./notes`，增量刷新用 `keen index`。
- `shared` 等不同名的共享目录可以共存。`keen` 只保留一个注册来源，管理器字典里的同名禁用项也会占名。使用网关时切换原有连接即可，无需再注册一份。
- Keen 不改写 Markdown。后续检索可能在后台更新索引，或向已配置的外部模型发送查询和候选片段。纯关键词查询可指定 `mode="lexical"`。
- **从 v0.1.2 升级**保留 `mcp__keen__` 工具前缀。为避开其他包的同名行，内部 ID 从 `mcp-keen` 改为 `dsh-keen-server`。默认配置用 `/keen local` 接回。旧的自定义程序、索引目录和凭据请在连接器中核对并迁移后再开启，新版保留旧覆盖项。未加载管理器的 ACP、headless 等环境可沿用[直连版](https://github.com/bsbofmusic/dsh-keen/tree/v0.1.2)。

## License

[MIT + NO CLAUDE](https://github.com/bsbofmusic/dsh-keen/blob/main/LICENSE) (MITNC-1.0). The [Keen icon](https://github.com/bsbofmusic/keen/blob/v0.6.5/docs/assets/keen-logo.png) uses the same license.

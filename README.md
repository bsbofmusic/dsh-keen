# Keen

[中文说明](#中文说明) · [Keen engine](https://github.com/bsbofmusic/keen) · [Releases](https://github.com/bsbofmusic/dsh-keen/releases)

The sharpest hybrid search blade for Markdown in DSH. Search your local notes and history by both exact words and meaning, read-only.

```bash
dsh plugin --profile web add github:bsbofmusic/dsh-keen
```

Or add the [Discover index](https://raw.githubusercontent.com/bsbofmusic/dsh-keen/main/index.json) under **Plugins → Discover** (enable **Custom plugin indexes** in **Plugins → Experimental plugins**). Requires DSH 0.3.0-rc.5+ (Web or Desktop).

> No settings UI yet; configure via Keen CLI, `~/.config/keen/config.toml`, or your agent.

## Stock DSH vs with `dsh-keen`

| | Stock DSH | With `dsh-keen` |
| --- | --- | --- |
| Search method | Literal `grep` / `glob` | BM25 + vector + reranking (hybrid) |
| Finds paraphrased notes | Misses wording shifts | Semantic + keyword recall |
| Result shape | Raw file hits | Section-aware snippets with line ranges |
| Vault safety | Read/write | Strictly read-only — never edits Markdown |

## Quick example

1. Ask DSH: *"Find my note about cashflow runways and quote the exact lines."*
2. DSH calls `mcp__keen__keen_search` (add `view="files"` for broad queries to get one hit per file).
3. DSH calls `mcp__keen__keen_get` on the hit ID (or path + `from_line`/`max_lines`) to quote the live lines verbatim.

## Connect once

Run **one** command in chat (use an absolute path on the DSH host):

| Starting point | Command | What happens |
| --- | --- | --- |
| Markdown folder | `/keen /path/to/notes` | Builds a private offline keyword index. |
| Existing Keen defaults | `/keen local` | Reuses your current collections and index as-is. |
| Keen config file | `/keen /path/to/keen.toml` | Indexes with that TOML (pass an index dir too if reusing one). |
| Dedicated MCP endpoint | `/keen https://example.org/mcp/keen` | Connects over Streamable HTTP; no local binary needed. |

Manage or toggle the live connection under **Plugins → Connectors → keen**.

Keen 0.7 can search older indexes read-only. To update one, back up its index directory, run `keen migrate --collection all --config PATH --index-dir DIR` with the paths shown by setup, then retry `/keen`. Migration needs no model. Setup keeps working binaries. Upgrade via your package manager or put the new `keen` on the DSH host’s `PATH` to override a cached copy.

## For agents

- **Routing rule**: Use `mcp__keen__keen_search` for notes, concepts, paraphrased questions, and vault history. Use `rg` / `grep` / `glob` for exact strings, symbols, code, and filename patterns.
- **Verify**:

```bash
keen status                              # Collections, counts, and active switches
keen doctor                              # Config, key files, and index health
dsh plugin --profile web list            # Confirm dsh-keen is registered
```

---

## 中文说明

给 DSH 配一把最强 Markdown 混合搜索刀。同时按关键词和意思翻你的本地笔记与历史记录，只读不改原文件。

```bash
dsh plugin --profile web add github:bsbofmusic/dsh-keen
```

或在「插件 → 实验性插件」开启「自定义插件索引」后，在「发现」添加 [Keen 索引源](https://raw.githubusercontent.com/bsbofmusic/dsh-keen/main/index.json)。需要 DSH 0.3.0-rc.5+（Web 或 Desktop）。

> 目前不提供设置面板，配置交给 Agent 或改 `~/.config/keen/config.toml` / Keen CLI。

### 原生 DSH vs 装上 `dsh-keen`

| | 原生 DSH | 装上 `dsh-keen` |
| --- | --- | --- |
| 检索方式 | 字面量 `grep` / `glob` | BM25 + 向量 + 精排（混合检索） |
| 换个说法找笔记 | 容易漏召回 | 语义 + 关键词双召回 |
| 返回结果 | 原始行匹配 | 带段落上下文与行号范围的片段 |
| 笔记安全性 | 读写 | 严格只读，绝不改动原 Markdown |

### 一次典型检索

1. 问 DSH：「找一篇关于现金流跑道的笔记，并引用原文。」
2. DSH 调用 `mcp__keen__keen_search`（宽泛查询可加 `view="files"`，每篇只返回一条）。
3. DSH 调用 `mcp__keen__keen_get` 按 ID（或路径 + `from_line`/`max_lines`）回读原文并原样引用。

### 接入一次即可

在对话框输入以下任意一条（使用 DSH 所在主机的绝对路径）：

| 你的现状 | 命令 | 行为 |
| --- | --- | --- |
| 一个 Markdown 文件夹 | `/keen /path/to/notes` | 建立独立的离线关键词索引 |
| 已有默认 Keen 配置 | `/keen local` | 直接复用现有集合与索引，不重建 |
| 一份 Keen 配置文件 | `/keen /path/to/keen.toml` | 按该配置建立索引（复用旧索引时一并给出索引目录） |
| 专用 MCP 端点 | `/keen https://example.org/mcp/keen` | Streamable HTTP 直连，无需本地程序 |

连接后可在「插件 → 连接器 → keen」测试、切换或停用。

Keen 0.7 仍能只读检索旧库。要更新，先备份索引目录，按接入提示的路径手动运行 `keen migrate --collection all --config PATH --index-dir DIR`，再重试 `/keen`。迁移无需模型。插件不会自动升级可用的引擎。请用原包管理器升级，或把新版 `keen` 放到 DSH 主机的 `PATH` 中，优先于缓存版本使用。

### 给 Agent 的规则

- **路由规则**：查笔记、概念、历史决策和模糊表达用 `mcp__keen__keen_search`；查代码、精确字符串、符号和文件名用 `rg` / `grep` / `glob`。
- **快速自检**：

```bash
keen status                              # 查看集合、数量与生效开关
keen doctor                              # 检查配置、密钥与索引健康
dsh plugin --profile web list            # 确认 dsh-keen 已注册
```

---

<details>
<summary>Details & upgrade notes / 细节与升级说明</summary>

- **On-demand binary & isolation**: Setup prefers `keen` on `PATH`. If missing, it downloads the latest [official release](https://github.com/bsbofmusic/keen/releases/latest) and checks its GitHub asset SHA-256 (Linux/macOS x64/arm64 with xz-capable `tar`, Windows x64 with `tar.exe`). Data and the optional binary live under DSH home in `data/dsh-keen` and `cache/dsh-keen`, isolated per profile, and stay intact if disabled or uninstalled. Avoid unrelated npm packages named `keen` or `keen-cli`.
- **Privacy & refresh**: Keen never edits Markdown files. Later searches may refresh the derived index or send queries/passages to providers configured in Keen; pass `mode="lexical"` for strictly offline keyword search.
- **No daemon, one owner**: The bundle does not modify `PATH` or add a background daemon. Keep only one `keen` registration (including disabled MCP manager entries); `shared` catalogs coexist fine.
- **Upgrading from v0.1.2**: Tool prefix stays `mcp__keen__`. The internal row ID changed from `mcp-keen` to `dsh-keen-server` to prevent collisions. Run `/keen local` for default setups; move custom commands, index paths, or credentials in Connectors before enabling the new row. Profiles without an MCP manager (e.g., stock ACP / headless) can stay on the [v0.1.2 direct bridge](https://github.com/bsbofmusic/dsh-keen/tree/v0.1.2).
- **TOML behavior**: A TOML file uses its default collections; if none are set, tell the agent which collections to index and search. Re-run setup after editing the file.
- **中文补充**：安装本身不会下载引擎或扫描笔记；本地缺失 `keen` 时才从官方发行页校验 SHA-256 后下载。新数据与二进制按 Profile 隔离在 DSH 主目录的 `data/dsh-keen` 与 `cache/dsh-keen`，停用或卸载不会删除。npm 同名包属于其他项目。从 v0.1.2 升级保留 `mcp__keen__` 前缀，内部 ID 从 `mcp-keen` 改为 `dsh-keen-server`；无管理器的 ACP / headless 可继续使用 [v0.1.2 直连版](https://github.com/bsbofmusic/dsh-keen/tree/v0.1.2)。

</details>

## License

[MIT + NO CLAUDE](https://github.com/bsbofmusic/dsh-keen/blob/main/LICENSE) (MITNC-1.0). The [Keen icon](https://github.com/bsbofmusic/keen/blob/v0.6.5/docs/assets/keen-logo.png) uses the same license.

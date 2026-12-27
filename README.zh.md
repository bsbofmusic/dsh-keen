# Keen

[English](README.md) · [Keen 本体](https://github.com/bsbofmusic/keen) · [Releases](https://github.com/bsbofmusic/dsh-keen/releases)

给 DSH 配一把最强 Markdown 混合搜索刀。同时按关键词和意思翻你的本地笔记与历史记录，只读不改原文件。

```bash
dsh plugin --profile web add github:bsbofmusic/dsh-keen
```

或在「插件 → 实验性插件」开启「自定义插件索引」后，在「发现」添加 [Keen 索引源](https://raw.githubusercontent.com/bsbofmusic/dsh-keen/main/index.json)。需要 DSH 0.3.0-rc.5+（Web 或 Desktop）。

> 目前不提供设置面板，配置交给 Agent 或改 `~/.config/keen/config.toml` / Keen CLI。

## 原生 DSH vs 装上 `dsh-keen`

| | 原生 DSH | 装上 `dsh-keen` |
| --- | --- | --- |
| 检索方式 | 字面量 `grep` / `glob` | BM25 + 向量 + 精排（混合检索） |
| 换个说法找笔记 | 容易漏召回 | 语义 + 关键词双召回 |
| 返回结果 | 原始行匹配 | 带段落上下文与行号范围的片段 |
| 笔记安全性 | 读写 | 严格只读，绝不改动原 Markdown |

## 一次典型检索

1. 问 DSH：「找一篇关于现金流跑道的笔记，并引用原文。」
2. DSH 调用 `mcp__keen__keen_search`（宽泛查询可加 `view="files"`，每篇只返回一条）。
3. DSH 调用 `mcp__keen__keen_get` 按 ID（或路径 + `from_line`/`max_lines`）回读原文并原样引用。

## 接入一次即可

在对话框输入以下任意一条（使用 DSH 所在主机的绝对路径）：

| 你的现状 | 命令 | 行为 |
| --- | --- | --- |
| 一个 Markdown 文件夹 | `/keen /path/to/notes` | 建立独立的离线关键词索引 |
| 已有默认 Keen 配置 | `/keen local` | 直接复用现有集合与索引，不重建 |
| 一份 Keen 配置文件 | `/keen /path/to/keen.toml` | 按该配置建立索引（复用旧索引时一并给出索引目录） |
| 专用 MCP 端点 | `/keen https://example.org/mcp/keen` | Streamable HTTP 直连，无需本地程序 |

连接后可在「插件 → 连接器 → keen」测试、切换或停用。

Keen 0.7 仍能只读检索旧库。要更新，先备份索引目录，按接入提示的路径手动运行 `keen migrate --collection all --config PATH --index-dir DIR`，再重试 `/keen`。迁移无需模型。插件不会自动升级可用的引擎。请用原包管理器升级，或把新版 `keen` 放到 DSH 主机的 `PATH` 中，优先于缓存版本使用。

## 给 Agent 的规则

- **路由规则**：查笔记、概念、历史决策和模糊表达用 `mcp__keen__keen_search`；查代码、精确字符串、符号和文件名用 `rg` / `grep` / `glob`。
- **快速自检**：

```bash
keen status                              # 查看集合、数量与生效开关
keen doctor                              # 检查配置、密钥与索引健康
dsh plugin --profile web list            # 确认 dsh-keen 已注册
```

<details>
<summary>细节与升级说明</summary>

- **按需下载与隔离**：安装本身不会下载引擎或扫描笔记；本地缺失 `keen` 时才从[官方发行页](https://github.com/bsbofmusic/keen/releases/latest)下载并校验 SHA-256（Linux/macOS 支持 x64/arm64 需支持 xz 的 `tar`，Windows x64 需系统 `tar.exe`）。新数据与二进制按 Profile 隔离在 DSH 主目录的 `data/dsh-keen` 与 `cache/dsh-keen`，停用或卸载不会删除。npm 同名包属于其他项目。
- **隐私与刷新**：Keen 不改写 Markdown 原文件。后续检索可能后台刷新索引或向已配置的外部模型发送查询与候选片段；纯离线关键词检索可传 `mode="lexical"`。
- **无守护进程、单来源**：插件不改 `PATH`、不启动额外守护进程。`keen` 仅保留一个注册来源（包括已禁用的 MCP 管理器条目）；`shared` 等不同名共享目录可共存。
- **从 v0.1.2 升级**：保留 `mcp__keen__` 工具前缀，内部 ID 从 `mcp-keen` 改为 `dsh-keen-server` 以避免冲突。默认配置执行 `/keen local`；旧自定义路径与凭据请在连接器中核对迁移后再开启。无管理器的 ACP / headless 可继续使用 [v0.1.2 直连版](https://github.com/bsbofmusic/dsh-keen/tree/v0.1.2)。
- **TOML 模式**：沿用配置中的默认集合；未设置默认集合时请告知 Agent 具体集合名。修改配置后重新接入即可。

</details>

## License

[MIT + NO CLAUDE](https://github.com/bsbofmusic/dsh-keen/blob/main/LICENSE) (MITNC-1.0)。[Keen 图标](https://github.com/bsbofmusic/keen/blob/v0.6.5/docs/assets/keen-logo.png)采用相同许可证。

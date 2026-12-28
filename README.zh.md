# dsh-keen

[English](README.md) · [Keen 本体](https://github.com/bsbofmusic/keen) · [发行版](https://github.com/bsbofmusic/dsh-keen/releases)

**给 DeepSeek Harness 装上 keen 这把超轻量级 Markdown 搜索刀。**

对话里一条 `/keen` 命令，接上笔记库。Agent 直接拿到原文片段、文件路径和行号。不改你的 Markdown。

## 卖点

- **一条命令，四种接法。** `/keen /path/to/notes` 建私有离线关键词索引；`/keen local` 复用已有索引；`/keen <toml>` 按配置接入；`/keen <MCP 地址>` 直连远程端点，DSH 主机系统不限。
- **keen 的满血能力原样带进来。** 通过 MCP 直连 keen：默认离线关键词检索，在 Keen 里配置嵌入和重排后可按意思搜；纯机械检索可传 `mode="lexical"`。
- **装插件不下载、不扫描。** 只安装插件不会下载引擎，也不会扫描笔记。
- **引擎按需准备，下载必校验。** 本地接入优先用 `PATH` 里的 Keen 0.8+，其次用本配置档缓存；都没有才下载官方发布包，核对 GitHub 提供的 SHA-256，不一致就不安装。
- **干净、隔离。** 不改 `PATH`，不装守护进程；数据和程序缓存按配置档分开存放。
- **部分损坏不全停。** 复用索引时某个集合读不出来，插件会提示，其余集合照常可搜。

## 安装

使用带 MCP 管理器的 DSH Web 或 Desktop，版本需为 0.3.0-rc.5 或更高。把下面的 `web` 换成自己的配置档名称。

```bash
dsh plugin --profile web add github:bsbofmusic/dsh-keen
```

也可以在「插件 → 实验性插件」开启「自定义插件索引」，再到「插件 → 发现」添加 [Keen 索引源](https://raw.githubusercontent.com/bsbofmusic/dsh-keen/main/index.json)。

## 连接笔记库

在对话框里任选一条命令。本地接入要求 DSH 主机运行 **Linux x86_64 或 aarch64**，路径请填写该主机上的绝对路径。连接专用 MCP 端点时，DSH 主机的系统和架构不限。

| 命令 | 会做什么 |
| --- | --- |
| `/keen /path/to/notes` | 给当前配置档单独建一份离线关键词索引。 |
| `/keen local` | 沿用 Keen 默认配置和已有索引，不重建。 |
| `/keen /path/to/keen.toml` | 按 TOML 的默认集合单独建关键词索引，跳过向量生成。 |
| `/keen https://example.org/mcp/keen` | 通过 Streamable HTTP 直连专用 MCP 端点，无需本地引擎。 |

TOML 没指定默认集合时，告诉 Agent 要索引哪些集合。要复用指定目录里的索引，可请 Agent 调用 `dsh_keen_setup`，把 `source` 设为 TOML 路径或 `local`，把 `indexDir` 设为已有索引目录。自定义程序、路径和凭据请在「插件 → 连接器 → keen」管理。不要把凭据放进对话或网址。`keen` 只保留一个注册来源，已停用的条目也算。

试着问「找出我写过的现金流笔记，引用原文并标明行号」。DSH 可以先用 `mcp__keen__keen_search` 加 `view="files"`，每篇笔记取一条结果，再用 `mcp__keen__keen_get` 传入路径和 `from_line` 或 `max_lines`，回读磁盘上的原文。

## 升级到 Keen 0.8

只有本地接入时才会检查程序是否为 **Keen 0.8 或更高版本**。插件优先使用 DSH 主机 `PATH` 中的 `keen`，旧版本请用原包管理器升级。主机上没有安装时，插件会使用当前配置档的 Turso 专用缓存，或从[官方发行页](https://github.com/bsbofmusic/keen/releases/latest)下载并校验。远程连接只核对 `keen_search` 和 `keen_get` 两项工具，不检查引擎版本。

**已保存的连接继续按原命令启动。** 升级引擎并检查索引后，请手动重跑原接入命令，例如默认配置用 `/keen local`。如果连接器指向旧缓存程序或其他自定义路径，请在连接器里把启动命令改为新版程序，核对 `KEEN_CONFIG` 和 `KEEN_INDEX_DIR`，再重启连接。接入时不会读取、覆盖或删除旧缓存。

- **Turso 索引（schema 2）**可以直接复用，包括 Keen 0.7.x 已经写好的 Turso 索引。保留原配置、索引和向量。复用索引时若只有部分集合读取失败，插件会提示「部分集合不可用」，正常集合仍可检索。
- **更早格式的索引**即使只存关键词，Keen 也不会读取或覆盖。保留旧目录，从原始 Markdown 在新的空目录里重建，再把连接器指向新目录。下面的命令沿用已有 TOML，需要指定集合时加上 `--collection NAME`。

```bash
keen index --config /path/to/keen.toml --index-dir /path/to/new-index --no-embed
```

这条命令只建关键词索引。后续生成向量可能产生嵌入费用。

## 存储与隐私

- 插件单独创建的数据放在 DSH 主目录下的 `data/dsh-keen/<profile>`，程序缓存在 `cache/dsh-keen/<profile>/turso/linux-<arch>`（`x64` 或 `arm64`）。停用或卸载插件后仍会保留。插件不改 `PATH`，也不安装守护进程。
- 插件用 GitHub 提供的 SHA-256 摘要校验下载包，再用支持 xz 的 `tar` 解压 Keen。
- 检索后可能在后台刷新索引。已配置的模型服务可能收到查询和候选片段。只用本地关键词检索时可传 `mode="lexical"`。使用远程 MCP 时，请求会发给对应端点。

## 许可证

[MIT + NO CLAUDE](https://github.com/bsbofmusic/dsh-keen/blob/main/LICENSE)（MITNC-1.0）。[Keen 图标](https://github.com/bsbofmusic/keen/blob/v0.6.5/docs/assets/keen-logo.png)采用相同许可证。

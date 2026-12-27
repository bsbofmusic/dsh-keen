# dsh-keen

`dsh-keen` is the **DeepSeek Harness (DSH) plugin wrapper / shell around [`keen`](https://github.com/bsbofmusic/keen)** — a zero-runtime `@deepseek-ai/dsh-mcp-client` bridge that exposes `keen mcp` as a first-class DSH plugin card and the `mcp__keen__keen_search` tool (plus `keen_get`, `keen_metadata`, `keen_status`, and `keen_doctor`).

> **No settings UI panel yet:** `dsh-keen` currently does **not** ship a Web GUI settings page. Configure collections, embeddings, rerankers, and switches through the `keen` CLI, `~/.config/keen/config.toml`, or your agent.

English | [中文](#中文说明)

## How It Works

```text
DSH agent -> mcp__keen__keen_search -> @deepseek-ai/dsh-mcp-client (stdio) -> keen mcp -> read-only vault index
```

No wrapper code or npm runtime dependencies are bundled — `package.json` points DSH directly at `cordis.patch.yml`.

## Prerequisites

1. Install [`keen`](https://github.com/bsbofmusic/keen) and confirm the `keen` binary is on `PATH`.
2. Initialize and index at least one Markdown vault collection:

```bash
keen init
keen update
```

## Install & Update

Install directly from GitHub:

```bash
dsh plugin --profile web add github:bsbofmusic/dsh-keen
```

Update to the latest commit/release:

```bash
dsh plugin --profile web up --latest dsh-keen
```

Restart your DSH profile (`dsh --profile web`) after installing or updating.

## Configuration

### 1. Plugin bridge (`cordis.patch.yml`)

What `dsh-keen` mounts into your DSH profile:

```yaml
- insert:
  - id: mcp-keen
    name: '@deepseek-ai/dsh-mcp-client'
    config:
      serverName: keen
      transport: stdio
      command: keen
      args: ['mcp']
      reconnect:
        enabled: true
```

Common profile-level overrides:

- **Absolute binary path**: if DSH does not inherit your shell `PATH`, override `command` with the full path to `keen`.
- **Custom config or index location**: set `KEEN_CONFIG` and `KEEN_INDEX_DIR` in your DSH environment (or pass `env` overrides to `mcp-keen`).
- **Remote / shared daemon**: override `transport` to `streamable-http` with `url` if running `keen` behind an HTTP MCP proxy.
- **Multiple vaults side by side**: adjust `serverName` or add `personaPrefix` to keep tool names distinct.

### 2. `keen` config file

`keen` reads its configuration from:

- Linux / macOS: `~/.config/keen/config.toml` (index dir: `~/.local/state/keen`)
- Windows: `%APPDATA%\keen\config.toml` (index dir: `%LOCALAPPDATA%\keen`)

Override either path with `KEEN_CONFIG` and `KEEN_INDEX_DIR`.

## Agent Routing Guide

Use **`mcp__keen__keen_search`** vs **`grep` / `glob` / `rg`** deliberately:

| Task | Preferred Tool | Why |
| :--- | :--- | :--- |
| Conceptual recall, paraphrased questions, cross-note synthesis across Markdown vaults | `mcp__keen__keen_search` | Hybrid/ranked retrieval with section-aware snippets, line ranges, and frontmatter filtering |
| Read exact lines/chunks returned by a search hit | `mcp__keen__keen_get` | Reads indexed chunks by `ids` or live file lines by `path` (`from_line`, `max_lines`) |
| Check available frontmatter filter fields/values | `mcp__keen__keen_metadata` | Shows real YAML frontmatter schema before filtering |
| Exact string, symbol, regex, or code lookup in a known repo/directory | `rg` / `grep` / `glob` | Zero-latency literal matching on live files |
| File discovery by filename pattern | `glob` | Direct filesystem match |

## Quick Verification

```bash
keen status                              # Verify collections, counts, and active switches
keen doctor                              # Check key files, config, and index health
dsh plugin --profile web list            # Confirm dsh-keen is registered in the profile
```

---

## 中文说明

`dsh-keen` 是 [`keen`](https://github.com/bsbofmusic/keen) 的 **DeepSeek Harness（DSH）插件外壳 / 零运行时桥接包**，通过 `@deepseek-ai/dsh-mcp-client` 将 `keen mcp` 挂载为 DSH 一等插件卡片，并向 Agent 暴露 `mcp__keen__keen_search` 等 5 个只读检索工具（`keen_search`、`keen_get`、`keen_metadata`、`keen_status`、`keen_doctor`）。

> **暂无设置面板：** `dsh-keen` 目前**不提供** Web GUI 设置页面。集合、嵌入模型、重排器和开关统一通过 `keen` CLI、`~/.config/keen/config.toml` 或 Agent 进行配置。

### 工作方式

```text
DSH Agent -> mcp__keen__keen_search -> @deepseek-ai/dsh-mcp-client (stdio) -> keen mcp -> 只读记忆库索引
```

包内不包含额外包装代码或运行时依赖，`package.json` 直接通过 `cordis.patch.yml` 挂载 MCP 客户端。

### 前置条件

1. 安装 [`keen`](https://github.com/bsbofmusic/keen) 并确保 `keen` 位于 `PATH` 中。
2. 初始化并构建至少一个 Markdown 记忆库集合的索引：

```bash
keen init
keen update
```

### 安装与更新

从 GitHub 直接安装：

```bash
dsh plugin --profile web add github:bsbofmusic/dsh-keen
```

更新到最新版本：

```bash
dsh plugin --profile web up --latest dsh-keen
```

安装或更新后重启 `dsh --profile web` 即可生效。

### 配置说明

#### 1. 插件桥接配置（`cordis.patch.yml`）

```yaml
- insert:
  - id: mcp-keen
    name: '@deepseek-ai/dsh-mcp-client'
    config:
      serverName: keen
      transport: stdio
      command: keen
      args: ['mcp']
      reconnect:
        enabled: true
```

常见覆盖项：

- **绝对路径**：若 DSH 未继承终端 `PATH`，将 `command` 覆盖为 `keen` 的绝对路径。
- **自定义配置 / 索引目录**：设置环境变量 `KEEN_CONFIG` 与 `KEEN_INDEX_DIR`，或在 `mcp-keen` 中传入 `env`。
- **远端 HTTP 模式**：如通过 HTTP MCP 代理运行，可将 `transport` 改为 `streamable-http` 并配置 `url`。
- **多记忆库并行**：调整 `serverName` 或设置 `personaPrefix` 区分工具前缀。

#### 2. `keen` 配置文件路径

- Linux / macOS：`~/.config/keen/config.toml`（索引目录：`~/.local/state/keen`）
- Windows：`%APPDATA%\keen\config.toml`（索引目录：`%LOCALAPPDATA%\keen`）

可用环境变量 `KEEN_CONFIG` 和 `KEEN_INDEX_DIR` 覆盖。

### Agent 工具路由建议

| 场景 | 优先工具 | 原因 |
| :--- | :--- | :--- |
| 记忆库语义检索、概念召回、跨笔记归纳 | `mcp__keen__keen_search` | 混合排序检索，返回片段、行号与 frontmatter 过滤能力 |
| 按 ID 或路径精读命中片段/原文行 | `mcp__keen__keen_get` | 支持按 `ids` 或 `path`（`from_line`/`max_lines`）只读读取 |
| 查询集合实际的 YAML frontmatter 字段分布 | `mcp__keen__keen_metadata` | 过滤前确认真实字段与取值 |
| 代码仓库内的精确字符串、正则或符号查找 | `rg` / `grep` / `glob` | 实时文件精确匹配，零索引延迟 |
| 按文件名通配查找文件 | `glob` | 直接匹配文件系统 |

### 快速验证

```bash
keen status                              # 查看集合状态、文档数与生效开关
keen doctor                              # 检查配置、密钥与索引健康
dsh plugin --profile web list            # 确认 dsh-keen 已在 profile 中注册
```

## License

MIT + NO CLAUDE License (`MITNC-1.0`). See [`LICENSE`](./LICENSE).

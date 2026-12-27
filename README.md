# dsh-keen

Zero-runtime MCP bridge that mounts [`keen`](https://github.com/bsbofmusic/keen) — a read-only Rust search engine for Markdown vaults — into [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) via `@deepseek-ai/dsh-mcp-client`.

Provides the five read-only MCP tools (`keen_search`, `keen_get`, `keen_metadata`, `keen_status`, `keen_doctor`) with no extra wrapper code or runtime dependencies.

## Quickstart

### Prerequisite

Install [`keen`](https://github.com/bsbofmusic/keen) and make sure `keen` is on your `PATH`, with at least one initialized collection (`keen init` + `keen update`).

### Install

```bash
dsh plugin --profile web add dsh-keen
```

Or install directly from GitHub:

```bash
dsh plugin --profile web add github:bsbofmusic/dsh-keen#main
```

Restart DSH (`dsh --profile web`) after installing.

## Overrides & Tips

- **Custom config or index path**: set `KEEN_CONFIG` and `KEEN_INDEX_DIR` in your DSH environment (or pass `env` overrides to `mcp-keen` in your profile patch).
- **Remote / shared daemon**: override `transport` to `streamable-http` with `url` in your profile patch if you run `keen` behind an HTTP MCP proxy instead of local `stdio`.
- **Tool name prefix / routing**: add `personaPrefix` (or adjust `serverName`) in your profile patch if you run multiple vault instances side by side.
- **Absolute binary path**: if DSH does not inherit your shell `PATH`, override `command` with the absolute path to `keen`.

---

## 中文快速开始

零运行时依赖的 MCP 桥接插件，通过 `@deepseek-ai/dsh-mcp-client` 将纯 Rust 只读 Markdown 记忆库检索工具 [`keen`](https://github.com/bsbofmusic/keen) 挂载到 DeepSeek Harness（DSH）。

### 前置条件

确保已安装 [`keen`](https://github.com/bsbofmusic/keen) 且 `keen` 位于 `PATH` 中，并已初始化至少一个集合（`keen init` + `keen update`）。

### 安装

```bash
dsh plugin --profile web add dsh-keen
```

也可直接从 GitHub 安装：

```bash
dsh plugin --profile web add github:bsbofmusic/dsh-keen#main
```

安装后重启 `dsh --profile web` 即可生效。

### 覆盖配置与提示

- **自定义配置或索引目录**：设置环境变量 `KEEN_CONFIG` / `KEEN_INDEX_DIR`，或在 profile patch 中覆盖 `mcp-keen` 的 `env`。
- **HTTP 模式**：如通过远端/常驻 MCP 服务接入，可将 `transport` 覆盖为 `streamable-http` 并指定 `url`。
- **多实例前缀路由**：如需并行挂载多个记忆库，可在 profile patch 中调整 `serverName` 或设置 `personaPrefix`。
- **绝对路径**：若 DSH 未继承终端 `PATH`，将 `command` 覆盖为 `keen` 的绝对路径。

## License

MIT + NO CLAUDE License (`MITNC-1.0`). See [`LICENSE`](./LICENSE).

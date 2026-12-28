# dsh-keen

[简体中文](README.zh.md) · [Keen engine](https://github.com/bsbofmusic/keen) · [Releases](https://github.com/bsbofmusic/dsh-keen/releases)

**Mount keen into DeepSeek Harness. An ultra-lightweight Markdown search blade.**

One `/keen` command in chat attaches your notes. It returns passages, file paths and line numbers. Read-only. Your Markdown is not edited.

## What it does

- **One command. Four ways in.** `/keen /path/to/notes` builds a private offline keyword index. `/keen local` reuses the existing index. `/keen <toml>` connects through a config. `/keen <MCP URL>` connects to a remote endpoint. Works from any DSH host.
- **keen's full power, unchanged.** It connects straight to keen over MCP. Offline keyword search by default. Configure embeddings and a reranker in Keen, and search by meaning. For pure lexical search, pass `mode="lexical"`.
- **Installing downloads nothing. Scans nothing.** The plugin alone pulls no engine and reads no notes.
- **Engine on demand. Downloads verified.** Local setup prefers Keen 0.8+ on `PATH`, then the profile's cache. Only if neither exists does it download the official release and check it against GitHub's SHA-256 digest. A mismatch is not installed.
- **No environment changes. Isolated per profile.** It never changes `PATH`. It installs no daemon. Data and binary caches are kept per profile.
- **One bad collection does not stop the rest.** When reusing an index, unreadable collections are reported. Healthy ones stay searchable.

## Install

Use DSH Web or Desktop 0.3.0-rc.5 or later with the MCP manager. Replace `web` with your profile name.

```bash
dsh plugin --profile web add github:bsbofmusic/dsh-keen
```

You can also enable **Custom plugin indexes** in **Plugins → Experimental plugins** and add the [Keen index](https://raw.githubusercontent.com/bsbofmusic/dsh-keen/main/index.json) in **Plugins → Discover**.

## Connect

Run one command in chat. Local setup requires a **Linux x86_64 or aarch64** DSH host. Use absolute paths on that host. You can connect to a dedicated MCP endpoint from any DSH host.

| Command | What happens |
| --- | --- |
| `/keen /path/to/notes` | Builds a private offline keyword index for this profile. |
| `/keen local` | Uses Keen's default configuration and existing index without rebuilding. |
| `/keen /path/to/keen.toml` | Builds a private keyword index for the TOML's default collections, without embedding. |
| `/keen https://example.org/mcp/keen` | Connects to a dedicated MCP endpoint over Streamable HTTP. No local engine required. |

For a TOML without default collections, tell the agent which collections to index. To reuse a specific index, ask it to call `dsh_keen_setup` with `source` set to the TOML path or `local` and `indexDir` set to the existing directory. Manage custom commands, paths and credentials in **Plugins → Connectors → keen**. Keep credentials out of chat and URLs. Keep only one `keen` registration, including disabled entries.

Try asking *"Find my notes about cash flow and quote the original lines."* DSH can use `mcp__keen__keen_search` with `view="files"` for one hit per file, then `mcp__keen__keen_get` with a path and `from_line` or `max_lines` to read the current text.

## Upgrade to Keen 0.8

Only local setup checks for **Keen 0.8 or later**. It prefers `keen` on the DSH host's `PATH`. Upgrade an older copy with its package manager. If Keen is absent, setup uses the profile's Turso cache or downloads a verified [official release](https://github.com/bsbofmusic/keen/releases/latest). Remote connections check for `keen_search` and `keen_get` without checking the engine version.

**Saved connections keep their launch command.** After upgrading the engine and checking your index, rerun the same setup command manually, for example `/keen local` for defaults. If the connector points to an older cached executable or another custom path, update the command in Connectors, check `KEEN_CONFIG` and `KEEN_INDEX_DIR`, then restart the connection. Setup never reads, replaces or removes the old cache.

- **Turso indexes (schema 2), including those built by Keen 0.7.x**, work as they are. Keep the configuration, index and vectors. When reusing an index, setup reports any unreadable collections and keeps healthy collections searchable.
- **Older indexes**, including keyword-only ones, cannot be opened or overwritten. Keep the old directory. Rebuild from the original Markdown in a new, empty directory, then point the connector at that directory. For example, use the following command with your existing TOML. Add `--collection NAME` if needed.

```bash
keen index --config /path/to/keen.toml --index-dir /path/to/new-index --no-embed
```

The command builds a keyword index. Creating vectors later can incur provider charges.

## Storage and privacy

- Private data lives under `data/dsh-keen/<profile>` in the DSH home. Setup caches binaries in `cache/dsh-keen/<profile>/turso/linux-<arch>` (`x64` or `arm64`). Disabling or removing the plugin leaves both in place. The plugin never changes `PATH` or installs a daemon.
- Setup verifies downloads against GitHub's SHA-256 digest and uses `tar` with xz support to extract Keen.
- Searches can refresh the index in the background. Configured providers may receive queries and passages. Use `mode="lexical"` for local keyword search. A remote MCP endpoint receives requests sent to it.

## License

[MIT + NO CLAUDE](https://github.com/bsbofmusic/dsh-keen/blob/main/LICENSE) (MITNC-1.0). The [Keen icon](https://github.com/bsbofmusic/keen/blob/v0.6.5/docs/assets/keen-logo.png) uses the same license.

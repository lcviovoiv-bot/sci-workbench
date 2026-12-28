---
name: sci-workbench-dsh-dev
description: >-
  Runbook for developing, testing, bundling, and running SciWorkbench plugins
  on top of DeepSeek Harness (dsh 0.4.x) on macOS without modifying upstream
  packages or the Desktop app runtime. Use when creating/editing dsh bundles,
  custom plugin market indexes, branding slots, or launching the local
  SciWorkbench preview server.
---

# SciWorkbench / DSH 0.4.x Local Development Runbook

## 1. Isolated Toolchain & Runtime (macOS)

- **Do NOT use** DeepSeek Desktop's bundled `node` binary to launch open-source `dsh` Web UI: its macOS Hardened Runtime Team ID signature rejects `dlopen` of npm-downloaded native addons (e.g., `node-addon-require-builtin-darwin-arm64`).
- Use the standalone official Node `24.x` runtime:
  - `NODE_BIN=/Users/flunent/.local/node-v24.24.0-darwin-arm64/bin/node`
  - `PNPM_DIR=/Users/flunent/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/pnpm/bin`
- **Provide a `pnpm` shim**: `PNPM_DIR` only contains `pnpm.cjs`/`pnpm.mjs`. Create `$DSH_HOME/.bin/pnpm` forwarding to `"$NODE_BIN" "$PNPM_DIR/pnpm.cjs" "$@"` (`chmod +x`) and prepend `$DSH_HOME/.bin` to `PATH` before running `dsh plugin`.
- **Isolate `DSH_HOME`** per environment so the Desktop app's `~/.dsh` is never mutated (e.g., `~/.dsh-sci-workbench` for SciWorkbench on port `3089`).
- When invoking `pnpx.cjs @deepseek-ai/dsh@0.4.0-alpha.1` for the first time, if pnpm prompts to allow lifecycle builds, allow `@deepseek-ai/dsh-subprocess-local`, `koffi`, and `node-pty`, and leave `protobufjs` unchecked (no-op).

## 2. Repository & Upstream Isolation Conventions

- Keep custom bundles under `workbench/packages/<pkg>/`; avoid modifying upstream `packages/*` or root `.gitignore` unless strictly required.
- Put plugin source modules under `src/` — **never `lib/`**, because the upstream root `.gitignore` ignores `lib/` everywhere.
- Check `git status --ignored -s workbench/` after staging new packages to ensure no source files were silently ignored.
- Preserve MIT attribution (`LICENSE`) and keep `upstream` pointing to `deepseek-ai/deepseek-harness`.

## 3. DSH 0.4.x Plugin & Market Conventions

- **Bundle manifest**: declare `"type": "module"`, `"license": "MIT"`, `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }`, `"engines": { "dsh": ">=0.4.0-alpha.1" }`, plus `icon.svg`, `locale/zh.json`, and `locale/en.json` (`meta.title`, `meta.description`).
- **Zero-build client plugin**: emit `window.__ModuleLoader__.load({ id, factory(require) { ... } })` where `id` exactly matches `package.json`'s `name`. Use `@deepseek-ai/dsh-client-locale` (not `ui-locale`) in `dsh.client.inject`.
- **Branding replacement**: disable `ui-brand-official` in `cordis.patch.yml` and occupy `sidebar.brand.mark`, `sidebar.brand.name`, `conversation.hero.brand.mark`, and `conversation.hero.headline` (`kind: 'hoc'`, ignoring `children` to replace the default headline). Update `document.title` inside `ctx.effect()` and restore on cleanup.
- **Tool plugins**: register via `ctx.tools.register(...)` with explicit JSON Schema `parameters`, strict `output.schema`, pure `output.render`, optional `output.presentationMeta`, and pure `presentCall`/`presentResult`.
- **Custom plugin market index**: `market/index.json` must use `format: 1`, serve HTTP `200 OK` without redirects, reference existing relative SVG icons, and pin `source.type: "git"` entries to real 40-hex commit SHAs containing the exact `path`.

## 4. Validation Workflow

1. Run unit tests:
   `/Users/flunent/.local/node-v24.24.0-darwin-arm64/bin/node --test workbench/tests/sci-workbench.test.mjs`
2. Verify bundle installation and Cordis composition (no server bind):
   `./workbench/scripts/start-workbench.sh --check`
3. Inspect the live UI on the tokenized URL printed by `./workbench/scripts/start-workbench.sh` (do not probe the local port with `curl`/`lsof` when using the browser subagent).

# SciWorkbench — Open-Source AI4S Scientific Research Workbench

English | [中文](README.zh.md)

**SciWorkbench** is an open-source, zero-config scientific research workbench built on top of [DeepSeek Harness (`dsh` v0.4.0-alpha.1, MIT)](https://github.com/deepseek-ai/deepseek-harness), tailored for university research groups and independent scientists. All extensions live cleanly under [`workbench/`](workbench/) with zero edits to upstream `packages/*`.

### Highlights
- **Zero-CLI Launch**: Double-click [`workbench/Start-SciWorkbench.command`](workbench/Start-SciWorkbench.command) (macOS) or [`workbench/Start-SciWorkbench.bat`](workbench/Start-SciWorkbench.bat) (Windows), or run `./workbench/scripts/start-workbench.sh` (isolated in `~/.dsh-sci-workbench`).
- **53 Tier A Executable Scientific Plugins + 659 Open-Source AI4S Catalog**: Covers bioinformatics, structural biology, cheminformatics, materials science, physics/astronomy, climate, literature, and statistics — with strict `commercial-safe` vs `academic-byod` compliance gates and SHA-256 provenance.
- **Built-in Research Core**: Publication-grade plotting (`Nature` / `Science` / `Cell` / `ACS` / `IEEE` SVG + reproducible Python), 1H NMR verification, Kaplan-Meier survival analysis, climate xarray anomaly/trend analysis, lab handoff packaging, 4 hero starter templates, and budget runaway guards.
- **Lightweight `.tgz` Distribution**: All 663 plugins pack into ~6.6 MB total via `workbench/scripts/pack-plugins.mjs` and `sci-v*` Releases.

### Quick Start
```bash
# Verify isolated config & dependencies
./workbench/scripts/start-workbench.sh --check

# Launch Web UI (default http://127.0.0.1:3089)
./workbench/scripts/start-workbench.sh

# Run full test suite & 12-task eval harness
VERIFY_MARKET_COMMITS=1 node --test workbench/tests/*.test.mjs
node workbench/eval/run-eval.mjs --mock
```

### Contributing / Pull Requests
Community PRs (new Tier A scientific plugins, bug fixes, eval tasks, and docs) are welcome!

1. **Fork** this repository and create a branch from `main` (e.g. `git checkout -b feat/my-plugin`).
2. Keep all changes under `workbench/` (do not modify upstream `packages/*` or root `.gitignore`). Place plugin source files in `src/` (never `lib/`).
3. Follow [`workbench/docs/plugin-development.md`](workbench/docs/plugin-development.md) for compliance tiers (`commercial-safe` vs `academic-byod`), safe execution (`shell: false`), and synthetic-data unit tests.
4. Run local verification before opening a PR against `main`:
   ```bash
   node --test workbench/tests/*.test.mjs
   ./workbench/scripts/start-workbench.sh --check
   ```

See [`workbench/README.md`](workbench/README.md), [`workbench/docs/tier-roadmap.md`](workbench/docs/tier-roadmap.md), and [`workbench/docs/architecture.md`](workbench/docs/architecture.md) for full documentation.

---

# DeepSeek Harness (Upstream Base)

English | [中文](README.zh.md)

DeepSeek Harness (`dsh`) is an open-source agent harness developed by [DeepSeek AI](https://deepseek.com).

It is built on an **everything-is-a-plugin** architecture and powered by [Cordis](https://github.com/cordiverse/cordis), whose design is described in [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512).

Documentation: [https://deepseek-harness.github.io/deepseek-harness/](https://deepseek-harness.github.io/deepseek-harness/)

## Developer preview

DeepSeek Harness is in _developer preview_ and iterating rapidly. **THERE WILL BE COMPATIBILITY-BREAKING CHANGES.**

Review the [safety notice](SAFETY.md) before running the project.

## Run

### Run from `npm`

Install `Node.js`, then run:

```sh
npx @deepseek-ai/dsh web
```

The command starts the Web UI at `http://127.0.0.1:3080` by default and opens it in the default browser for a local launch. An SSH launch only prints the host URL because the SSH client or editor owns the local forwarded address. Pass `--no-open` to run the server without opening a browser. See [Web UI guide](docs/user/guide/index.md).

### Run from source

To run from a repository checkout:

```sh
git clone https://github.com/deepseek-ai/deepseek-harness.git
cd deepseek-harness
pnpm install
pnpm run build
pnpm dsh web
```

`pnpm run build` prepares the repository artifacts. `pnpm dsh web` uses those built artifacts without rebuilding.

## Community and support

- Submit feedback or bug reports through [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions).
- Add the [`dsh-plugin`](https://github.com/topics/dsh-plugin) topic to your plugin repository for discoverability.
- Join <a href="https://discord.gg/4MrtZUhpxg">DeepSeek Harness Discord community</a>.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Development

Start with the [development guide](docs/development.md) and [architecture documentation](docs/architecture.md).

`pnpm run dev:web` builds, serves, and rebuilds client bundles on source edits in one terminal, and `make help` lists the matching Make targets for Web and Desktop; the guide's application commands section owns the full table.

For agents, follow [AGENTS.md](AGENTS.md).

## Citation

```bibtex
@misc{deepseek-harness2026,
  title={DeepSeek Harness: Everything is a Plugin},
  author={DeepSeek-AI},
  year={2026},
  publisher={GitHub},
  howpublished={\url{https://github.com/deepseek-ai/deepseek-harness}},
}
```

## License

[MIT](LICENSE)

Third-party dependencies and their licenses are disclosed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

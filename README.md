# claude-config-public

Claude Code plugins for writing like a colleague, following git and ticket conventions, and keeping a setup healthy. Each plugin works on its own.

## Plugins

| Plugin | What it does |
|---|---|
| [`check-writing-rules`](plugins/check-writing-rules/README.md) | The writing guide, the `slopcheck` tool and the checks on outgoing copy |
| [`guard-github-commands`](plugins/guard-github-commands/README.md) | Guards for commits, branches, pushes, merges and pull request text |
| [`maintain-agent-config`](plugins/maintain-agent-config/README.md) | The deploy, health check and lint scripts, and the skills for changing a setup |
| [`design-ui-mockups`](plugins/design-ui-mockups/README.md) | Mocks up a feature on a design canvas, and matches a Figma animation in code |
| [`fix-chrome-extension-connection`](plugins/fix-chrome-extension-connection/README.md) | Diagnoses and fixes Claude in Chrome connection failures |
| [`override-plugin-instructions`](plugins/override-plugin-instructions/README.md) | Your own instructions for a skill or agent in another plugin, without forking it |
| [`match-work-to-rules`](plugins/match-work-to-rules/README.md) | Matches work against a pack of rule files and reports the ones not read since they changed |
| [`fence-work-by-domain`](plugins/fence-work-by-domain/README.md) | Keeps a session's writes inside the domain it started in |
| [`open-diffs-in-zed`](plugins/open-diffs-in-zed/README.md) | Opens a diff or a file in Zed |
| [`hide-routine-tool-rows`](plugins/hide-routine-tool-rows/README.md) | Hides routine tool rows in the transcript |
| [`wrap-typescript-language-server`](plugins/wrap-typescript-language-server/README.md) | Caps the Node heap of the TypeScript language server |

Each plugin's README is short and links to a `docs/` folder with the details.

## Deploy

```sh
python3 plugins/maintain-agent-config/scripts/deploy-config.py
```

Restart Claude Code afterwards. The script installs each plugin and runs the health check.

## Licence

MIT. See `LICENSE`. Material from other authors is listed in `THIRD-PARTY-NOTICES.md`.

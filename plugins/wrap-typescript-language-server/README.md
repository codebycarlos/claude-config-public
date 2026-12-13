# wrap-typescript-language-server

A small wrapper for `typescript-language-server` that caps the Node heap, so the language server
cannot grow without limit on a large project. It then runs the real binary with the same arguments.

## What it adds

| Kind | Name | Job |
|---|---|---|
| Script | `scripts/typescript-language-server` | Sets the heap cap and runs the real language server |

The plugin has no skills, agents or mods. Putting the script ahead of the real binary on your
`PATH` is a step you do yourself.

## Install

```text
/plugin install wrap-typescript-language-server --marketplace codebycarlos/claude-config-public
```

## Try it

```sh
TS_LSP_MAX_MB=1024 plugins/wrap-typescript-language-server/scripts/typescript-language-server --version
```

The wrapper finds the next `typescript-language-server` on `PATH` and runs it with
`--max-old-space-size=1024` added to `NODE_OPTIONS`. Without `TS_LSP_MAX_MB` the cap is 2048 MB.

## Guides

- [How it works](docs/how-it-works.md): the lookup, the heap cap and the failure case.
- [Put it on your PATH](docs/put-it-on-path.md): putting the script ahead of the real binary.

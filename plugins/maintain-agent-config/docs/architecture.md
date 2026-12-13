# Architecture

A Claude Code setup is built in layers, like an onion. Each layer depends on the ones inside it and knows nothing about the ones outside it. The layers meet only when they are enabled together, and they find each other by name.

## The layers

| Layer | Holds | May name |
|---|---|---|
| Engine | Claude Code itself: hooks, mods, the plugin system | Nothing in the setup |
| Core | Generic plugins and the contracts they publish | The engine |
| Domain | Data and rules for one company, client or project, written to fill the core contracts | The engine and the core |
| Personal | Identity, voice and the settings file that says which plugins are on | Everything inside it |

More than one domain layer can sit side by side. They know nothing of each other.

## The rule

Dependencies point inward only. An inner layer never names an outer one, in code, in data or in documents.

- Behaviour lives in the inner layer, as code that reads data it does not own.
- Facts live in the outer layer, as the data that code reads: folders, terms, repos, people.

A fact in an inner layer is a bug, because the layer is no longer generic. Behaviour in an outer layer is a bug too, because the next domain has to copy it.

## Injection

The plugin system already supplies what the onion needs.

| Idea | In this setup |
|---|---|
| Interface | A contract the core publishes: a `domain.json` format, a rules table, an `overrides/` folder |
| Implementation | A plugin in an outer layer that fills the contract with data |
| Constructor injection | A `dependencies` entry in `plugin.json`, written `name@marketplace`, which pulls the inner plugin in |
| Discovery | The core reads the enabled plugins and loads every one that carries its contract file |
| Composition root | The settings file: it lists the marketplaces and which plugins are on, so it is the only file that names every layer |

A core plugin never lists the plugins that fill its contract. It finds the enabled ones at run time. Enabling a new domain plugin adds a domain with no edit to the core.

## Contracts

| Contract | File | What the core does with it |
|---|---|---|
| Domain declaration | `domain.json` at a plugin's root | The domain guard reads folders, repos, terms and neutral entries from every enabled plugin |
| Shared declaration | `domain.json` with `"shared": true` | Its neutral entries apply to every domain |
| Rules pack | `rules-pack.json` and its rule files | The rules matcher loads the rules of every enabled plugin that carries one |
| Overrides | `overrides/<plugin>/...` | The overrides plugin adds the text to a skill or agent of the named plugin when it runs |

## Add a domain

1. Create a marketplace in the domain layer and give it a rank higher than the core's.
2. Add a plugin with a `domain.json` that lists what the domain owns, its scratch folders and its terms.
3. Declare `dependencies` on the core plugins it uses, and list the core marketplace under `allowCrossMarketplaceDependenciesOn`.
4. Add rules packs and overrides as data in the same plugins.
5. Enable the plugins in the settings file.

No file in the core or in another domain changes. Every other domain fences the new one the next time the guard reads the declarations.

## What stops it eroding

`plugin_lint.py --layers` checks the rule. The layers file maps each marketplace to a rank, and the personal layer owns it, so the lint code names no marketplace.

| Failure | Meaning |
|---|---|
| `layer-outward` | A plugin depends on one of the same or a higher rank, or its marketplace allows that |
| `layer-name` | A file names a marketplace of the same or a higher rank. It is counted against the baseline like any name |
| `layer-unranked` | A marketplace, or a dependency's marketplace, has no rank in the layers file |

Fix a `layer-outward` by moving the shared part into the inner layer, or by dropping the dependency. Fix a `layer-name` by removing the name: the inner file asks for a contract, and the outer layer supplies the answer. See [Plugin lint](plugin-lint.md) for the options.

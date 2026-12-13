"""The public view of a settings.json: what settings.example.json may carry."""

from app_hooks import owned, without_app_hooks, without_app_plugins
from config_repos import marketplace_name, own_repo

OWN_MARKETPLACE = marketplace_name(own_repo(__file__), "")
PUBLIC_MARKETPLACES = (OWN_MARKETPLACE,)
PUBLIC_PLUGIN_SOURCES = (OWN_MARKETPLACE, "builtin")
GENERIC_ENV_PREFIXES = ("CLAUDE_CODE_", "DISABLE_", "BASH_", "MAX_MCP_")


def public_example(settings):
    shown = dict(settings)
    markets = shown.get("extraKnownMarketplaces", {})
    shown["extraKnownMarketplaces"] = {k: v for k, v in markets.items() if k in PUBLIC_MARKETPLACES}
    plugins = shown.get("enabledPlugins", {})
    shown["enabledPlugins"] = {k: v for k, v in plugins.items() if k.rsplit("@", 1)[-1] in PUBLIC_PLUGIN_SOURCES}
    if str(shown.get("theme", "")).startswith("custom:"):
        del shown["theme"]
    shown.pop("skipDangerousModePermissionPrompt", None)
    env = shown.get("env") or {}
    shown["env"] = {k: v for k, v in env.items() if k.startswith(GENERIC_ENV_PREFIXES)}
    shown["hooks"] = {event: kept for event, groups in (shown.get("hooks") or {}).items() if (kept := [g for g in groups if not app_installed(g)])}
    return shown


def app_installed(group):
    """A hook that belongs to a desktop app, named by a marker in the private data file, which the setup does not own."""
    return all(owned(h) for h in group.get("hooks") or [{}])


def without_app_entries(settings):
    """A copy of the settings without the hooks and plugin keys the apps install, and any group left empty.

    The apps rewrite those themselves on every launch, so the private repo does not track them.
    """
    shown = dict(settings)
    shown["hooks"] = without_app_hooks(settings)
    if "enabledPlugins" in settings:
        shown["enabledPlugins"] = without_app_plugins(settings)
    return shown

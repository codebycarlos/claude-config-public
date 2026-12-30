# read-x-posts

Reads an X post or thread from its link, with its pictures. X refuses most automated fetches, so the plugin asks
[FxTwitter](https://github.com/FxEmbed/FxEmbed)'s public API instead. It needs no sign-in and no key.

## What it adds

| Kind | Name | Job |
|---|---|---|
| Skill | `read-x-posts` | Prints a post or thread as text and can save its photos |

## Install

```text
/plugin install read-x-posts --marketplace <owner>/claude-config-public
```

## Try it

Paste a post link and ask what it says.

## Privacy

The post's id goes to `api.fxtwitter.com`. Photos come from `pbs.twimg.com`.

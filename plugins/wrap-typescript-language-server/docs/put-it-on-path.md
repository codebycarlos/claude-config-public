# Put it on your PATH

The plugin ships the script and nothing that puts it on your `PATH`. To use it:

1. Install the real language server, for example with `npm install -g typescript-language-server`.
2. Link the script to a folder that comes before the real binary on `PATH`:

   ```sh
   ln -s /path/to/plugins/wrap-typescript-language-server/scripts/typescript-language-server ~/.local/bin/typescript-language-server
   ```

3. Check the order with `which -a typescript-language-server`. The link comes first, and the real binary comes after it.

The wrapper skips its own link, so it never calls itself. Set `TS_LSP_MAX_MB` in your profile
to change the cap.

An installed plugin copy moves when the plugin updates, so a link into the plugin cache can go
stale. Link to a path that does not change between versions.

import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { build } from "esbuild";

const { version } = JSON.parse(readFileSync("manifest.json", "utf8"));

// One file with two programs. Obsidian loads it as the plugin. The plugin then has the main process load the same file,
// which gives it src/host.ts. So nothing has to be written to disk and run from there.
await build({
  stdin: {
    contents: 'module.exports = process.type === "browser" ? require("./src/host.ts") : require("./src/plugin.ts");',
    resolveDir: ".",
  },
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "es2022",
  external: ["obsidian", "electron"],
  loader: { ".md": "text" },
  define: { VERSION: JSON.stringify(version) },
  banner: { js: "/* Tray Safe. Copyright (c) 2026 Antist. MIT License. Source: https://github.com/Antisubmissivist/obsidian-tray-safe */" },
  outfile: "main.js",
});
mkdirSync("dist", { recursive: true });
for (const file of ["main.js", "manifest.json"]) copyFileSync(file, `dist/${file}`);

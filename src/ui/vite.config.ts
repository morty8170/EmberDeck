import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// With the file extension: Vite's native config loader (to become the default) resolves no extensionless imports.
import { themableColorsPlugin } from "./src/themableColors.ts";
import { inputStatesPlugin } from "./src/inputStates.ts";
import { startBudgetPlugin } from "./src/bundleBudget.ts";
// Version of this build (package.json follows <Version> of the host project); a phone page compares it with the PC's.
const pageVersion = (JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string }).version;
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pageVersion) },
  // Every fixed colour in the stylesheet follows the active theme (see src/themableColors.ts). The start budget fails
  // a build whose JavaScript and CSS at start grow past it (see src/bundleBudget.ts). Hover and focus rules follow the last
  // input, so nothing stays highlighted after a tap (see src/inputStates.ts).
  plugins: [themableColorsPlugin(), inputStatesPlugin(), react(), startBudgetPlugin()],
  base: "./",
  // WebView2 (Chromium 130 or newer) and Safari of iOS 17.2: relative colours and nesting reach the browser unchanged, and
  // iOS 17 gets the prefixed properties it needs (-webkit-backdrop-filter, -webkit-user-select). An older iOS as target
  // would flatten all nesting (about 90 kB more). builtStyles.test.ts checks the result.
  // One bundle of about 1.4 MB on purpose: it is loaded from disk through a virtual host, not over a network, so the
  // 500 kB warning (meant for downloads) is only noise. The start budget is the limit that counts.
  // Two pages: the panel (index.html) and the phone and tablet page (remote.html, also the device center's preview).
  // Code both use lands in shared chunks, and the stylesheets in files, named "shared-…" (Test-ReleaseArtifacts.ps1
  // allows exactly the names index-…, remote-… and shared-…).
  build: {
    target: "es2022", cssTarget: ["chrome130", "ios17.2"], chunkSizeWarningLimit: 1600,
    rolldownOptions: {
      input: { index: "index.html", remote: "remote.html" },
      output: { chunkFileNames: "assets/shared-[hash].js", assetFileNames: "assets/shared-[hash][extname]" },
    },
  },
  server: { host: "127.0.0.1" },
});

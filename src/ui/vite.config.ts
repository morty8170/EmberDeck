import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// With the file extension: Vite's native config loader (to become the default) resolves no extensionless imports.
import { themableColorsPlugin } from "./src/themableColors.ts";
import { startBudgetPlugin } from "./src/bundleBudget.ts";
export default defineConfig({
  // Every fixed colour in the stylesheet follows the active theme (see src/themableColors.ts). The start budget fails
  // a build whose JavaScript and CSS at start grow past it (see src/bundleBudget.ts).
  plugins: [themableColorsPlugin(), react(), startBudgetPlugin()],
  base: "./",
  // WebView2 (Chromium) only: relative colours must reach the browser unchanged.
  // One bundle of about 1.4 MB on purpose: it is loaded from disk through a virtual host, not over a network, so the
  // 500 kB warning (meant for downloads) is only noise. The start budget is the limit that counts.
  build: { target: "es2022", cssTarget: "chrome130", chunkSizeWarningLimit: 1600 },
  server: { host: "127.0.0.1" },
});

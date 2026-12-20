// Renders the brand images from docs/assets/src (HTML/CSS) with the installed Microsoft Edge, headless:
//   banner-dark / banner-light (README header, transparent, 2x), social-preview (1280 x 640), logo-512,
//   download-en / download-de (README download button, transparent, 2x), discord-en / discord-de (README Discord
//   button, transparent, 2x).
// Needs docs/media/view-overview.webp and docs/media/phone-portrait.webp (the optional phone page in its generic drawn
// frame) from the capture run. Output: <EMBERDECK_SHOWCASE_OUT>/brand/*.png; the Optimize-Media step converts them into
// docs/assets without metadata.
import { test, chromium } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const out = path.resolve(process.env.EMBERDECK_SHOWCASE_OUT ?? "../../artifacts/showcase", "brand");
const assets = path.resolve("../../docs/assets");

test("brand images", async () => {
  await fs.access(path.resolve("../../docs/media/view-overview.webp"));
  await fs.access(path.resolve("../../docs/media/phone-portrait.webp"));
  const logo = await fs.readFile(path.join(assets, "logo.svg"), "utf8");
  await fs.mkdir(out, { recursive: true });
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const render = async (file: string, query: string, width: number, height: number, scale: number, name: string, transparent: boolean) => {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
      await page.goto(pathToFileURL(path.join(assets, "src", file)).href + query);
      await page.evaluate((svg) => document.querySelectorAll(".mark").forEach((m) => { m.innerHTML = svg; }), logo);
      await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(out, `${name}.png`), omitBackground: transparent });
      await page.close();
    };
    await render("banner.html", "?scheme=dark", 1280, 440, 2, "banner-dark", true);
    await render("banner.html", "?scheme=light", 1280, 440, 2, "banner-light", true);
    await render("banner.html", "?scheme=dark&lang=de", 1280, 440, 2, "banner-dark-de", true);
    await render("banner.html", "?scheme=light&lang=de", 1280, 440, 2, "banner-light-de", true);
    await render("social-preview.html", "", 1280, 640, 1, "social-preview", false);
    await render("download.html", "?lang=en", 300, 60, 2, "download-en", true);
    // "Für Windows herunterladen" is longer: a wider button instead of two lines (README.de.md shows it 340 wide).
    await render("download.html", "?lang=de", 340, 60, 2, "download-de", true);
    await render("discord.html", "?lang=en", 300, 60, 2, "discord-en", true);
    await render("discord.html", "?lang=de", 300, 60, 2, "discord-de", true);
    const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
    await page.setContent(`<body style="margin:0;background:transparent">${logo.replace('width="120" height="120"', 'width="512" height="512"')}</body>`);
    await page.screenshot({ path: path.join(out, "logo-512.png"), omitBackground: true });
  } finally { await browser.close(); }
});

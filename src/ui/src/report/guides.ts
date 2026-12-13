// The guides a finding may point to ("docs/windows-security.md#…"). The interface never opens an address itself: it asks
// the host for one of its fixed pages (system.open, LauncherService.WebTarget), in the interface language, like every
// other guide link of the app. A guide without such a page has no button; its path stays visible as a hint.
import type { Language } from "../i18n";

const pages: [RegExp, string][] = [
  [/^windows-security(\.de)?\.md/, "guide-security"],
  [/^integrations(\.de)?\.md#home-assistant/, "guide-ha"],
  [/^integrations(\.de)?\.md#discord/, "guide-discord"],
  [/^integrations(\.de)?\.md#(games-and-fps|steamgriddb)/, "guide-steamgriddb"],
];

/** The other guides the host opens by file and heading ("doc:troubleshooting.md#…", LauncherService.DocPage): English only. */
const docPage = /^(troubleshooting|integrations|getting-started|user-guide|windows-security|faq)\.md(#[a-z0-9][a-z0-9-]{0,79})?$/;

/** The host's page name for a guide below docs/ (German pages end in "-de"), or null when there is none. */
export function guidePage(path: string | null | undefined, lang: Language): string | null {
  const file = (path ?? "").trim().replace(/\\/g, "/").replace(/^\.?\//, "").replace(/^docs\//, "");
  const page = pages.find(([pattern]) => pattern.test(file))?.[1];
  if (page) return lang === "de" ? `${page}-de` : page;
  return docPage.test(file) ? `doc:${file}` : null;
}

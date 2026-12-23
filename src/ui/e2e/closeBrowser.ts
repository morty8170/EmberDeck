import type { Browser, BrowserContext } from "@playwright/test";

/** Closes a browser or one of its contexts and waits ten seconds at most: on a busy PC Edge sometimes needs minutes to end,
 * and a test whose checks have all passed would run into its time limit. Playwright ends what is left with the worker. */
export async function closeBrowser(browser: Browser | BrowserContext | undefined): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([browser?.close(), new Promise((done) => { timer = setTimeout(done, 10_000); })]);
  clearTimeout(timer);
}

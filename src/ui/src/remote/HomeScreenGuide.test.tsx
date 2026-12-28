// The rows of the way to the Home Screen as they are drawn, on the device and in the PC's dialog (homeSteps.tsx HomeStepRows).
import { afterEach, describe, expect, it } from "vitest";
import "../locales/en-webapp";
import { setLanguage } from "../i18n";
import { cleanup, render } from "../test/dom";
import { HomeStepRows } from "./homeSteps";

afterEach(() => { cleanup(); setLanguage("de"); });

describe("the rows of the way to the Home Screen", () => {
  it("show the sign of the Share button wherever they send to it: Safari shows it without a word", async () => {
    for (const language of ["de", "en"] as const) for (const way of ["menu", "bar", "top", "other"] as const) {
      setLanguage(language);
      const page = await render(<ol><HomeStepRows browser={{ way, webApp: true }} /></ol>), first = page.querySelector("li")!;
      const word = language === "de" ? "Teilen" : "Share", signs = [...first.querySelectorAll(".lucide-share")];
      // As the row's own sign, or beside the word: in the sentence, and in the one for a bar without "…".
      expect([way, signs.length]).toEqual([way, way === "menu" ? 2 : 1]);
      if (way === "menu") for (const sign of signs) expect([sign.previousElementSibling!.textContent, sign.getAttribute("aria-hidden")]).toEqual([word, "true"]);
      expect(first.textContent).toContain(word);
      cleanup();
    }
  });
});

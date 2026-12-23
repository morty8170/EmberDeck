// The GitHub card on a phone or tablet: what a repository shows in a cell of any size (whole numbers, the build in words or
// as a sign of its own shape), "+N" with every repository, the detail view, outages. Invented repositories.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { nameWidth } from "../evenRow";
import type { GithubPart } from "../featureConfig";
import { GitHubWidget, type RepoSummary } from "../GitHubWidget";
import { setLanguage } from "../i18n";
import { defaultProfile } from "../profile";
import { cssRules } from "../test/cssRules";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, queryByRole, render, settle } from "../test/dom";
import { asRole } from "../test/roles";
import type { ControlMode, Widget } from "../types";
import { listFit } from "./direct/FitList";
import { flow } from "./direct/lines";
import { repoLayout, repoNumbers, repoSpec, sameWords } from "./GitHubDirect";

const now = Date.now();
const repo = (name: string, more: Partial<RepoSummary> = {}): RepoSummary => ({ repo: `example/${name}`, ok: true, name, stars: 1234, downloadsTotal: 56_789, openIssues: 7, openPulls: 2,
  release: { tag: "v1.4.0", date: now - 86_400_000, downloads: 3456 }, actions: { status: "completed", conclusion: "success", at: now - 3_600_000 }, ...more });

/** The widget in a card of `width` × `height` px on a phone. */
async function show(repos: RepoSummary[], { width = 340, height = 260, githubShow, rate = {}, controlMode = "auto" }:
  { width?: number; height?: number; githubShow?: GithubPart[]; rate?: Record<string, unknown>; controlMode?: ControlMode } = {}) {
  asRole("remote");
  const profile = defaultProfile();
  profile.deviceLayouts = [{ ...newDeviceLayout("phone", "Gerät"), controlMode }];
  fakeDeck.reset({ profile });
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "github.repos" ? { at: now, rate: { authenticated: false, ...rate }, repos } : null);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  const widget: Widget = { id: "w-github", kind: "github", x: 0, y: 0, w: 4, h: 3, config: { githubRepos: repos.map((r) => r.repo), githubShow } };
  await render(<div className="app"><div className="grid-stack-item-content"><div className="widget-body"><GitHubWidget widget={widget} /></div></div></div>);
  await settle();
}
const cells = (scope: ParentNode = document) => [...scope.querySelectorAll<HTMLElement>(".fit-cell")];
const sheet = () => document.querySelector<HTMLElement>(".widget-sheet");

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); asRole("panel"); });

describe("what a repository shows in its place", () => {
  const parts: GithubPart[] = ["stars", "downloads", "release", "issues", "pulls", "actions", "commits"];
  const all = { build: true, release: true, chart: true, commits: 5 };
  const one = { name: "one", numbers: repoNumbers(repo("one"), parts) };
  it("fits every size in both languages: whole numbers, and words and lines only where they have room; a larger place shows no less", () => {
    for (const lang of ["de", "en"] as const) {
      setLanguage(lang);
      const small = { name: "one", numbers: repoNumbers(repo("one"), parts) }, many = { name: "two", numbers: repoNumbers(repo("two", { stars: 999_900, downloadsTotal: 1_234_567, openIssues: 4321, openPulls: 987 }), parts) };
      for (const repos of [[small], [many], [{ name: "three", numbers: repoNumbers(repo("three"), ["issues"]) }], [small, many]]) {
        const most = Math.max(...repos.map(({ numbers }) => numbers.length)), narrower: ReturnType<typeof repoLayout>[] = [];
        for (let width = 66; width < 900; width += width < 420 ? 11 : 60) {
          let lower: ReturnType<typeof repoLayout> | undefined;
          for (let height = 28, row = 0; height < 800; height += height < 420 ? 7 : 60, row++) {
            const fit = repoLayout({ width, height }, repos, all), size = `${lang} ${repos.map(({ name }) => name)} ${width} × ${height}`;
            const high = { row: 18, columns: 42, lines: most * 22 }[fit.look];
            expect(fit.form === "flat" ? 19 : fit.form === "line" ? fit.build ? 48 : 18 + high : 37 + 8.5 + high + (fit.build ? 8.5 + 17 : 0) + (fit.release ? 22 : 0) + (fit.chart ? 8.5 + 56 : 0) + (fit.commits && 8.5 + fit.commits * 22 - 5), size).toBeLessThanOrEqual(height + .5);
            repos.forEach(({ name, numbers }, i) => {
              // Only a card too low for a third line and too narrow for a number beside the build's sign has none.
              if (fit.form !== "flat") { if (height >= 48 || width >= 80) expect(fit.numbers[i], size).toBeGreaterThan(0); }
              // On the lowest card the name comes first.
              else if (fit.numbers[i]) expect(nameWidth(name, 1) * 14 + 24 + numbers.slice(0, fit.numbers[i]).reduce((sum, { value }) => sum + 17 + nameWidth(value) * 14, 0), size).toBeLessThanOrEqual(width);
              if (fit.look === "columns" || fit.look === "lines") expect(fit.numbers[i], size).toBe(numbers.length);
              for (const { value, label } of numbers) {
                if (fit.look === "columns") expect(Math.max(nameWidth(label) * 12, nameWidth(value) * 21), size).toBeLessThanOrEqual(width / most);
                else if (fit.named) expect(nameWidth(label, 1) * 12 + nameWidth(value, 1) * 14 + 18, size).toBeLessThanOrEqual(width);
              }
              for (const other of [lower, narrower[row]]) if (other && !(other.form === "flat" && fit.form === "line")) expect(fit.numbers[i], `${size}: numbers`).toBeGreaterThanOrEqual(other.numbers[i]);
            });
            // (In a low place the build's sign stands beside the numbers, or below them where it has no room there.)
            for (const other of [lower, narrower[row]]) if (other?.form === "stack") for (const part of ["build", "release", "chart", "commits"] as const) expect(+fit[part], `${size}: ${part}`).toBeGreaterThanOrEqual(+other[part]);
            narrower[row] = lower = fit;
          }
        }
      }
    }
  });
  it("gives “+N” its place at the end of the last line: on a narrow card beside the build's sign, never on a number", () => {
    expect(repoLayout({ width: 77, height: 53 }, [one], { build: true, more: true })).toMatchObject({ form: "line", numbers: [1], look: "row", build: true });
    expect(repoLayout({ width: 77, height: 53 }, [one], { build: true })).toMatchObject({ form: "line", numbers: [1], build: false });
    expect(repoLayout({ width: 150, height: 53 }, [one], { build: true, more: true })).toMatchObject({ form: "line", numbers: [1], build: false });
    // With a line for an outage below it a phone's lowest card has room for one line: the name.
    expect(repoLayout({ width: 77, height: 34 }, [{ ...one, name: "skyline-tools" }], { build: true, more: true })).toMatchObject({ form: "flat", numbers: [0] });
    expect(repoLayout({ width: 270, height: 34 }, [one], { build: true })).toMatchObject({ form: "flat", numbers: [4] });
  });
  it("keeps the numbers, the build's sign and “+N” beside each other on every narrow card", () => {
    const large = { name: "two", numbers: repoNumbers(repo("two", { stars: 128_439 }), parts) };
    for (const own of [one, large]) for (const has of [{ build: true, more: true }, { build: true }, { more: true }]) for (let width = 66; width < 200; width += 3) for (let height = 36; height < 101; height += 4) {
      const fit = repoLayout({ width, height }, [own], has), beside = fit.build ? 0 : (has.build ? 27 : 0) + (has.more ? 28 : 0);
      if (fit.look !== "row") continue;
      const needs = own.numbers.slice(0, fit.numbers[0]).reduce((sum, { value }, i) => sum + (i ? 28 : 17) + nameWidth(value, 1) * 14, 0) + beside;
      // (In 12 px letters, the list's smallest.)
      expect(needs, `${JSON.stringify(has)} ${width} × ${height}`).toBeLessThanOrEqual((width * 14) / 12 + .5);
    }
  });
  it("says the same kind of words about every repository of a card: the longest that all have room for", () => {
    const wordings = [([name, time]: string[]) => [`Build ${name}`, time], ([name, time]: string[]) => [name, time], ([name]: string[]) => [name], ([, time]: string[]) => [time]];
    const runs = [["ok", "1 h ago"], ["failed", "1 h ago"]], say = (room: number) => runs.map(sameWords(runs, wordings, room));
    expect(say(20)).toEqual([["Build ok", "1 h ago"], ["Build failed", "1 h ago"]]);
    expect(say(8)).toEqual([["ok", "1 h ago"], ["failed", "1 h ago"]]);
    expect(say(3.6)).toEqual([["ok"], ["failed"]]);
    expect(say(1)).toEqual([[], []]);
  });
  it("shows no fewer repositories on a larger card, in one column on a phone held upright", () => {
    const shown = (count: number, width: number, height: number) => listFit({ width: width - (height <= 124 ? 20 : width < 260 ? 22 : 34), height: height - (height <= 124 ? 16 : height < 180 ? 44 : 60) }, count, repoSpec, 1, height > 124);
    expect(shown(3, 336, 270)).toMatchObject({ cols: 1, shown: 3, hidden: 0 });
    for (const [cw, ch, cols, rows] of [[58, 56, 6, 12], [61, 47, 6, 12], [53, 41, 12, 6], [73, 60, 12, 6], [129, 94, 6, 12], [104, 107, 12, 6]]) for (const count of [1, 2, 3, 6, 10]) for (let w = 2; w <= cols; w++) for (let h = 2; h <= rows; h++) {
      const here = shown(count, w * cw - 12, h * ch - 12).shown;
      expect(here).toBeGreaterThan(0);
      if (w < cols) expect(shown(count, (w + 1) * cw - 12, h * ch - 12).shown, `${count} on ${w} × ${h}`).toBeGreaterThanOrEqual(here);
      if (h < rows) expect(shown(count, w * cw - 12, (h + 1) * ch - 12).shown, `${count} on ${w} × ${h}`).toBeGreaterThanOrEqual(here);
    }
  });
  it("names the newest version where nothing is counted", () => {
    expect(repoNumbers(repo("one"), ["release", "actions"]).map(({ value, label }) => [value, label])).toEqual([["v1.4.0", "Neueste Version"]]);
    expect(repoNumbers(repo("one"), ["actions"])).toEqual([]);
    expect(repoLayout({ width: 100, height: 80 }, [{ name: "one", numbers: [] }], { build: true })).toMatchObject({ numbers: [0], build: true });
  });
});

describe("the card", () => {
  it("says the numbers and the build in words where they fit; a tap opens the detail view", async () => {
    await show([repo("one")]);
    const card = getByRole("button", "example/one: 1234 Sterne, Details öffnen. Build erfolgreich");
    expect([...card.querySelectorAll(".repo-numbers > span")].map((n) => n.textContent)).toEqual(["Sterne1.234", "Downloads56,8k", "Issues7", "PRs2"]);
    expect(card.querySelector(".repo-lines")?.textContent).toMatch(/^Build erfolgreichvor 1 Std\.v1\.4\.0.+3\.456 Downloads$/);
    await click(card);
    expect(getByRole("dialog", "one")).toBeTruthy();
  });

  it("speaks English with English numbers and times", async () => {
    setLanguage("en");
    await show([repo("one")]);
    const card = getByRole("button", "example/one: 1234 stars, open details. Build succeeded");
    expect([...card.querySelectorAll(".repo-numbers > span")].map((n) => n.textContent)).toEqual(["Stars1,234", "Downloads56.8k", "Issues7", "PRs2"]);
    expect(card.querySelector(".repo-lines")?.textContent).toMatch(/^Build succeeded1 h ago/);
  });

  it("says large numbers as each language writes them", async () => {
    for (const [lang, stars] of [["de", "1,3 Mio."], ["en", "1.3M"]] as const) {
      setLanguage(lang);
      expect(repoNumbers(repo("one", { stars: 1_284_400 }), ["stars"])[0].value).toBe(stars);
      expect(repoNumbers(repo("one", { stars: 999_960 }), ["stars"])[0].value).toBe(lang === "de" ? "1 Mio." : "1M");
    }
  });

  it("keeps the stars' course its room: beside a long name and when the letters grow", () => {
    const parts: GithubPart[] = ["stars", "downloads", "release", "issues", "pulls", "actions", "commits"];
    const long = { name: "spark-panel-for-small-screens-and-large-walls", numbers: repoNumbers(repo("one"), parts) };
    for (let width = 124; width < 460; width += 7) for (let height = 140; height < 640; height += 7) {
      const fit = repoLayout({ width, height }, [long], { build: true, release: true, chart: true, commits: 5 });
      if (!fit.chart) continue;
      const name = flow(long.name, (width - 46) / 14).lines.length * 18, numbers = { row: 18, columns: 42, lines: 88 }[fit.look];
      const others = name + 19 + 8.5 + numbers + (fit.build ? 25.5 : 0) + (fit.release ? 22 : 0) + (fit.commits && 3.5 + fit.commits * 22);
      expect(height - others, `${width} × ${height}`).toBeGreaterThanOrEqual(8.5 + 56 - 1);
    }
    // The list grows its letters while every text is whole: what has no text of its own needs a least height for that.
    expect(Number(readFileSync(join(__dirname, "gitHubDirect.css"), "utf8").match(/\.repo-chart \{[^}]*?min-height: ([\d.]+)em/)?.[1])).toBeGreaterThanOrEqual(3);
  });

  it("ends a long name after the lines its low cell holds: beside the numbers nothing else does, and a text that reaches out of the card is hidden", () => {
    expect(cssRules(readFileSync(join(__dirname, "gitHubDirect.css"), "utf8")).find(({ selector }) => selector === ".repo[data-form=\"flat\"] .fit-text > strong")?.declarations.map(({ prop, value }) => `${prop}: ${value}`)).toEqual(["max-height: var(--row)"]);
  });

  it("draws the stars' course over the whole width", () => {
    // (Every other sign of the card is as large as its letters.)
    expect(readFileSync(join(__dirname, "gitHubDirect.css"), "utf8").match(/\.gh-spark \{([^}]*)\}/)?.[1]).toContain("width: 100%");
  });

  it("leaves a word out where it has no room beside the build's sign, never the time in the middle", async () => {
    await show([repo("one", { actions: { status: "completed", conclusion: "failure", at: now - 3_600_000 } })], { width: 88, height: 300 });
    expect(document.querySelector(".repo-lines .fit-meta")?.textContent).toBe("vor 1 Std.");
    expect([...document.querySelectorAll(".repo-numbers > span")].map((n) => n.textContent)).toEqual(["1.234", "56,8k", "7", "2"]);
  });

  it("shows each state of a build with a sign of its own shape on the smallest card", async () => {
    const shapes = new Set<string>();
    for (const actions of [{ status: "completed", conclusion: "success" }, { status: "completed", conclusion: "failure" }, { status: "in_progress" }, { status: "completed", conclusion: "cancelled" }]) {
      await show([repo("one", { actions })], { width: 94, height: 70 });
      const sign = document.querySelector(".repo-numbers > svg")!;
      shapes.add(sign.innerHTML);
      cleanup();
    }
    expect(shapes.size).toBe(4);
  });

  it("puts what does not fit behind “+N”; its sheet shows every repository", async () => {
    await show([repo("one"), repo("two", { stars: 3 }), repo("three", { stars: 1, actions: null })], { width: 260, height: 116 });
    expect(cells()).toHaveLength(2);
    await click(getByRole("button", "1 weitere anzeigen"));
    expect(cells(sheet()!)).toHaveLength(3);
    await click(getByRole("button", "example/three: 1 Sterne, Details öffnen", sheet()!));
    expect(getByRole("dialog", "three")).toBeTruthy();
  });

  it("keeps the rate limit and a last known state visible", async () => {
    await show([repo("one", { stale: true, actions: null }), repo("two")], { rate: { remaining: 1, reset: Math.floor(now / 1000) + 600 } });
    expect(document.querySelector(".fit-status[data-warn]")?.textContent).toMatch(/^GitHub-Limit erreicht, neue Werte ab .+ · Zuletzt bekannter Stand$/);
    expect(cells()[0].getAttribute("aria-label")).toBe("example/one: 1234 Sterne, Details öffnen · Zuletzt bekannter Stand");
  });

  it("says why a repository has no numbers, never “0”", async () => {
    await show([{ repo: "example/one", ok: false, error: "Repository nicht gefunden." }, repo("two")]);
    expect(cells()[0].getAttribute("aria-label")).toBe("example/one: Repository nicht gefunden.");
    expect(cells()[0].querySelector(".repo-why")?.textContent).toBe("Repository nicht gefunden.");
    // The letters of a card grow only while all of it is seen (direct/FitList.tsx), else a larger card said "Not foun…".
    expect(cells()[0].querySelector(".repo-why [data-text]")?.getAttribute("data-text")).toBe("");
    expect(cells()[0].querySelector(".repo-numbers")).toBeNull();
    expect(cells()[1].querySelector(".repo-why")).toBeNull();
  });

  it("says it in a word where GitHub's sentence has no room", async () => {
    const failed = (error: string) => [{ repo: "example/one", ok: false, error }], why = () => document.querySelector(".repo-why")?.textContent;
    for (const [error, german, english] of [["Nicht gefunden (privat oder falsch geschrieben).", "Nicht gefunden", "Not found"], ["GitHub-Limit für diese Stunde erreicht.", "GitHub-Limit", "GitHub limit"],
      ["GitHub: Adresse nicht gefunden. Internetverbindung und Adresse prüfen.", "Nicht erreichbar", "Not reachable"]]) {
      await show(failed(error), { width: 130, height: 60 });
      expect(why()).toBe(german);
      cleanup();
      await show(failed(error), { width: 340, height: 160 });
      expect(why()).toBe(error);
      cleanup();
      setLanguage("en");
      await show(failed(error), { width: 130, height: 60 });
      expect(why()).toBe(english);
      cleanup();
      setLanguage("de");
    }
  });

  it("offers no setup on a device, only the way to it", async () => {
    await show([]);
    expect(document.body.textContent).toContain("Noch kein Repository");
    expect(document.body.textContent).toContain("Am PC einrichten.");
    expect(queryByRole("button")).toBeNull();
  });

  it("shows the panel's list with “Knöpfe wie am PC” where it has room", async () => {
    await show([repo("one"), repo("two")], { width: 400, height: 400, controlMode: "buttons" });
    expect(document.querySelectorAll(".gh-repo")).toHaveLength(2);
    expect(getByRole("button", "Aktualisieren")).toBeTruthy();
  });
});

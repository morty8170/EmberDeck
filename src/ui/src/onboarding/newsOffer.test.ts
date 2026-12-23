// Skipped what's-new tours (onboarding/newsTour.ts): what the card of a version offers, what Hilfe & Info lists and how
// the marker `toursOffered` is migrated. The 0.34 tour does not exist yet: the tests add an invented one (and remove it).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { compareVersions, designQuestionDue, earlierTours, maxNewsSteps, newsOffer, offeredTours, quietVersions, tours, tourTitles, withAllToursOffered, withToursOffered } from "./newsTour";
import { releases } from "./whatsNew";
import { validOnboarding } from "./validate";
import { defaultProfile, loadSavedProfile, profileSchema } from "../profile";
import type { Onboarding, Profile } from "../types";

const step = (n: number) => ({ title: `Test ${n}`, text: `Invented step ${n}` });
const fixture = (count: number) => Array.from({ length: count }, (_, i) => step(i + 1));
const known = Object.keys(tours);
const upTo = (version: string) => known.filter((v) => Number.parseInt(v.split(".")[1], 10) <= Number.parseInt(version.split(".")[1], 10));
const seen = (version: string, more: Partial<Onboarding> = {}): Onboarding => ({ setup: "done", seenVersion: version, ...more });

beforeEach(() => { tours["0.34.0"] = fixture(2); tourTitles["0.34.0"] = "Test tour"; });
afterEach(() => { delete tours["0.34.0"]; delete tourTitles["0.34.0"]; });

describe("news card: skipped tours", () => {
  it("0.30 -> 0.34: the version's own tour and the one skipped tour (0.31, the Android app), closing step last", () => {
    const offer = newsOffer(seen("0.30.0"), "0.34.0");
    expect(offer.earlier).toBe(false);
    expect(offer.offered).toEqual(["0.31.0", "0.34.0"]);
    const steps = offer.chapter!.steps;
    expect(steps.length).toBe(tours["0.31.0"].length + 2);
    expect(steps.length).toBeLessThanOrEqual(maxNewsSteps);
    expect(steps[0]).toBe(tours["0.31.0"][0]);
    expect(steps.at(-1)?.title).toBe("Später noch einmal");
    expect(offer.chapter!.name).toBe("Neu in 0.31.0–0.34.0");
    // The skipped tour's steps are dropped when their control is gone; the version's own and the closing step are not.
    const skip = offer.chapter!.skipMissing!;
    expect(tours["0.31.0"].filter((s) => s.title !== "Später noch einmal").every((s) => skip.has(s))).toBe(true);
    expect(tours["0.34.0"].some((s) => skip.has(s))).toBe(false);
    expect(steps.some((s) => s.title === "Später noch einmal" && skip.has(s))).toBe(false);
  });

  it("0.33.1 -> 0.34: only the version's own tour; the older ones neither come on the card nor get a hint line", () => {
    const offer = newsOffer(seen("0.33.1", { toursOffered: [] }), "0.34.0");
    expect(offer.chapter!.steps).toEqual(tours["0.34.0"]);
    expect(offer.chapter!.skipMissing!.size).toBe(0);
    expect(offer.offered).toEqual(["0.34.0"]);
    expect(offer.earlier).toBe(false);
    // Also without the marker (a profile not migrated yet): after a quiet version nothing before it is known.
    expect(newsOffer(seen("0.33.1"), "0.34.0").earlier).toBe(false);
    expect(newsOffer(seen("0.33.1"), "0.34.0").offered).toEqual(["0.34.0"]);
  });

  it("only patch versions: nothing to offer, nothing to record", () => {
    for (const [from, to] of [["0.33.0", "0.33.1"], ["0.34.0", "0.34.1"], ["0.31.0", "0.31.2"]] as const) {
      const offer = newsOffer(seen(from, { toursOffered: upTo(from) }), to);
      expect(offer).toEqual({ chapter: null, offered: [], earlier: false });
    }
    // A fix release of a version whose tour was answered does not repeat it.
    expect(newsOffer(seen("0.34.0", { toursOffered: [...upTo("0.34.0"), "0.34.0"] }), "0.34.1").chapter).toBeNull();
  });

  it("a long gap (0.26 -> 0.34): the card keeps the version's own tour and one calm line; no skipped tour is added", () => {
    const offer = newsOffer(seen("0.26.0"), "0.34.0");
    expect(offer.earlier).toBe(true);
    expect(offer.chapter!.steps).toEqual(tours["0.34.0"]);
    expect(offer.offered).toEqual(["0.34.0"]);
  });

  it("two skipped tours are already too many for the card, and one that would exceed the step cap stays out", () => {
    const two = newsOffer(seen("0.29.0"), "0.34.0");
    expect(two.earlier).toBe(true);
    expect(two.chapter!.steps).toEqual(tours["0.34.0"]);
    tours["0.34.0"] = fixture(maxNewsSteps - 1);
    const long = newsOffer(seen("0.30.0"), "0.34.0");
    expect(long.earlier).toBe(true);
    expect(long.chapter!.steps.length).toBe(maxNewsSteps - 1);
    // Just fits: the cap counts the shared closing step once.
    tours["0.34.0"] = fixture(maxNewsSteps - tours["0.31.0"].length);
    expect(newsOffer(seen("0.30.0"), "0.34.0").chapter!.steps.length).toBe(maxNewsSteps);
  });

  it("a version without a tour of its own still carries one skipped tour, and the card has no tour when none is left", () => {
    delete tours["0.34.0"];
    const offer = newsOffer(seen("0.30.0"), "0.34.1");
    expect(offer.chapter!.steps).toEqual(tours["0.31.0"]);
    expect(offer.offered).toEqual(["0.31.0"]);
    expect(newsOffer(seen("0.31.0"), "0.34.1")).toEqual({ chapter: null, offered: [], earlier: false });
  });

  it("without a recorded version the newest tour of the current minor version counts, as before", () => {
    expect(newsOffer(undefined, "0.34.0").chapter!.steps).toEqual(tours["0.34.0"]);
    expect(newsOffer({ setup: "done" }, "0.32.0")).toEqual({ chapter: null, offered: [], earlier: false });
  });

  it("a tour already offered (marker) is not offered again, also when seenVersion is older", () => {
    const offer = newsOffer(seen("0.30.0", { toursOffered: ["0.31.0"] }), "0.34.0");
    expect(offer.chapter!.steps).toEqual(tours["0.34.0"]);
    expect(offer.earlier).toBe(false);
  });

  it("shared steps (a fix release repeating its feature release's tour) count as one skipped tour", () => {
    // 0.26.0 and 0.26.1 are one tour: seen 0.25.2 -> 0.34 skips it once (0.26, plus 0.27 ... 0.31 = several tours here).
    const offer = newsOffer(seen("0.25.2"), "0.34.0");
    expect(offer.earlier).toBe(true);
    const near = newsOffer(seen("0.25.2"), "0.26.1");
    expect(near.offered).toEqual(["0.26.0", "0.26.1"]);
    expect(near.chapter!.steps).toEqual(tours["0.26.0"]);
  });
});

describe("the question about the design, Classic or Glass", () => {
  const due = (onboarding: Onboarding | undefined, current: string, interfaceDesign?: "classic" | "glass") => designQuestionDue({ onboarding, interfaceDesign }, current);
  it("comes once with the update that brought both designs, also over skipped versions and to later ones", () => {
    for (const from of ["0.34.0", "0.33.1", "0.26.0"]) for (const to of ["0.35.0", "0.35.1", "0.36.0", "1.0.0"]) expect(due(seen(from), to), `${from} -> ${to}`).toBe(true);
    // Profiles from before the setup and the version marker existed.
    expect(due(undefined, "0.35.0")).toBe(true);
  });
  it("never comes before it, to someone who chose, a second time, or to a new installation of 0.35", () => {
    expect(due(seen("0.33.1"), "0.34.0")).toBe(false);
    expect(due(seen("0.34.0"), "")).toBe(false);
    for (const design of ["classic", "glass"] as const) expect(due(seen("0.34.0"), "0.35.0", design)).toBe(false);
    expect(due(seen("0.35.0"), "0.35.0")).toBe(false);
    expect(due(seen("0.35.0"), "0.36.0")).toBe(false);
  });
});

describe("marker toursOffered", () => {
  it("without the marker every tour up to the seen version counts as offered, except after a quiet version", () => {
    expect([...offeredTours(seen("0.30.0"))].sort()).toEqual(known.filter((v) => v.split(".")[1] <= "30").sort());
    expect(offeredTours(seen("0.33.0")).has("0.31.0")).toBe(true);
    expect(offeredTours(seen("0.33.1")).size).toBe(0);
    expect(offeredTours(undefined).size).toBe(0);
    expect(offeredTours(seen("0.33.1", { toursOffered: ["0.31.0"] })).has("0.31.0")).toBe(true);
  });

  it("adds versions without losing the derived ones, sorted, and hides the whole list on request", () => {
    const next = withToursOffered(seen("0.30.0"), ["0.34.0"]);
    expect(next.toursOffered!.at(-1)).toBe("0.34.0");
    expect(next.toursOffered).toContain("0.23.0");
    expect(next.seenVersion).toBe("0.30.0");
    expect(earlierTours(withAllToursOffered(seen("0.33.1")), "0.34.0")).toEqual([]);
  });

  it("is quiet versions only that whatsNew.ts marks quiet", () => {
    expect([...quietVersions]).toEqual(releases.filter((r) => r.quiet).map((r) => r.version));
  });

  it("is checked by the profile's shape check", () => {
    expect(validOnboarding({ toursOffered: ["0.31.0", "0.34.0"] })).toBe(true);
    expect(validOnboarding({ toursOffered: [] })).toBe(true);
    expect(validOnboarding({ toursOffered: "0.31.0" })).toBe(false);
    expect(validOnboarding({ toursOffered: [31] })).toBe(false);
    expect(validOnboarding({ toursOffered: ["<script>"] })).toBe(false);
    expect(validOnboarding({ toursOffered: Array.from({ length: 61 }, () => "0.1.0") })).toBe(false);
  });
});

describe("Hilfe & Info: earlier tours", () => {
  it("after a quiet version: the newest five not offered, newest first, with version and short title", () => {
    const list = earlierTours(seen("0.33.1", { toursOffered: [] }), "0.34.0");
    expect(list.map((e) => e.id)).toEqual(["0.31.0", "0.30.0", "0.29.0", "0.28.0", "0.27.0"]);
    expect(list[0]).toMatchObject({ version: "0.31", title: "Android-App", keys: ["0.31.0"] });
    expect(list[0].chapter.id).toBe("news-earlier-0.31.0");
    // Every step of it may be skipped when its control is gone, except the closing step.
    expect(list[0].chapter.skipMissing!.size).toBe(tours["0.31.0"].length - 1);
  });

  it("a tour that was offered or started leaves the list; the current version's own tour is not listed", () => {
    expect(earlierTours(seen("0.33.1", { toursOffered: ["0.31.0"] }), "0.34.0")[0].id).toBe("0.30.0");
    expect(earlierTours(seen("0.30.0"), "0.34.0").map((e) => e.id)).toEqual(["0.31.0"]);
    expect(earlierTours(seen("0.31.0"), "0.34.0")).toEqual([]);
    expect(earlierTours(seen("0.33.1", { toursOffered: [] }), "0.34.0").some((e) => e.id === "0.34.0")).toBe(false);
  });

  it("a version's tours share one entry (0.26.0 and 0.26.1), listed under the older version", () => {
    const list = earlierTours(seen("0.33.1", { toursOffered: [] }), "0.34.0");
    expect(list.every((e) => e.keys.length === 1)).toBe(true);
    const old = earlierTours(seen("0.33.1", { toursOffered: ["0.31.0", "0.30.0", "0.29.0", "0.28.0", "0.27.0"] }), "0.34.0");
    expect(old.map((e) => e.id)).toEqual(["0.26.0", "0.25.0", "0.24.0", "0.23.0"]);
    expect(old[0]).toMatchObject({ version: "0.26", keys: ["0.26.0", "0.26.1"], title: "Einstellungen neu geordnet" });
  });

  it("has a short title for every tour", () => {
    for (const key of known) expect(tourTitles[key], key).toBeTruthy();
  });
});

describe("migration 9: the marker for existing profiles", () => {
  const migrate = (onboarding: Onboarding | undefined): Onboarding | undefined => {
    const profile: Profile = structuredClone(defaultProfile());
    profile.settings.schema = 8; profile.settings.savedBy = "0.33.0";
    profile.settings.onboarding = onboarding;
    return loadSavedProfile(profile).settings.onboarding;
  };

  it("runs at schema 9", () => { expect(profileSchema).toBeGreaterThanOrEqual(9); });
  it("counts every tour up to the seen version as offered", () => {
    const o = migrate(seen("0.30.0"))!;
    expect(o.toursOffered).toContain("0.30.0");
    expect(o.toursOffered).not.toContain("0.31.0");
    expect(migrate(seen("0.33.0"))!.toursOffered).toContain("0.31.0");
    // Tours of versions after the seen one (0.34's own, for example) are not counted as offered.
    expect(migrate(seen("0.33.0"))!.toursOffered).toEqual(known.filter((v) => compareVersions(v, "0.33.0") <= 0).sort(compareVersions));
  });
  it("after the quiet 0.33.1 nothing is known: the marker is empty, older tours only in Hilfe & Info", () => {
    const o = migrate(seen("0.33.1"))!;
    expect(o.toursOffered).toEqual([]);
    expect(newsOffer(o, "0.34.0").earlier).toBe(false);
    expect(earlierTours(o, "0.34.0").length).toBe(5);
  });
  it("leaves a profile without onboarding, without a seen version, in a first setup, or with a marker alone", () => {
    expect(migrate(undefined)).toBeUndefined();
    expect(migrate({ setup: "done" })!.toursOffered).toBeUndefined();
    expect(migrate({ step: "welcome", seenVersion: "0.30.0" })!.toursOffered).toBeUndefined();
    expect(migrate(seen("0.30.0", { toursOffered: ["0.31.0"] }))!.toursOffered).toEqual(["0.31.0"]);
  });
  it("is not run for a profile that already has schema 9", () => {
    const profile: Profile = structuredClone(defaultProfile());
    profile.settings.schema = 9;
    profile.settings.onboarding = seen("0.30.0");
    expect(loadSavedProfile(profile).settings.onboarding?.toursOffered).toBeUndefined();
  });
});

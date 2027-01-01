// What the dashboard's fit check looks at (panelfit.showcase.ts): every widget kind the way a person gets it, the variants
// that are drawn differently (clock designs, hardware views, the visualizer, built widgets), and the states a list or a
// player has beside the demo data: nothing there, one entry, many, long names. Invented data only.
import { clockDesigns, clockDials, withDesign, withFace } from "../src/clock/clockConfig";
import { sampleCustom, type Block, type CustomWidget, type DataSource } from "../src/custom";
import { widgetCatalog } from "../src/profile";
import type { CapturePlace, CaptureScreen, CaptureState, DeviceCaptures } from "../src/capture/captureTypes";
import { controlTiles, type Notification, type PendingRequest, type Profile, type Shortcut, type Snapshot, type WidgetConfig, type WidgetKind } from "../src/types";
import { appIcons, demoPhone, headsetSound, type DemoBundle } from "./demo-data";

/** What the page is told instead of the demo data. */
export interface State {
  /** Commands by name and their answers. */
  answers?: Record<string, unknown>;
  /** Commands that fail, as without a connection. */
  fails?: string[];
  /** Parts of the snapshot. */
  patch?: Record<string, unknown>;
  notifications?: Notification[];
  /** Open requests of Codex and Claude; the window they open by themselves is closed. */
  requests?: PendingRequest[];
  /** The demo's own switches (shim.ts, window.__showcase…), e.g. { SetMedia: false }. */
  demo?: Record<string, unknown>;
}
export interface Entry {
  /** "clock" or "clock:flip"; -Kinds takes a kind (with all its variants) or a label. */
  label: string;
  kind: WidgetKind;
  config: WidgetConfig;
  /** The state for the widgets with these ids. */
  state?: (ids: readonly string[]) => State;
  /** Number of shortcuts in the profile (usually six). */
  shortcuts?: number;
  /** Settings of the profile other than the bench's own. */
  settings?: Partial<Profile["settings"]>;
  /** A state beside the usual one: left out by -Quick. */
  extra?: true;
}

/** The card as it comes, a screenshot and the last 30 seconds, in every state of the clip key; and a card with every length. A level
 * that rises would never look the same twice, so it stands still here ("held"). */
function clipEntries(state: CaptureState, items: DemoBundle["captures"]["items"], screens: CaptureScreen[], later: number): Omit<Entry, "extra">[] {
  const clip = items[1], replay = (more: Partial<CaptureState["replay"]>): Partial<CaptureState> => ({ replay: { ...state.replay, since: undefined, ...more } as CaptureState["replay"] }), last = { ...clip, at: later };
  const one = (name: string, more: Partial<CaptureState>, captureKeys?: string[]): Omit<Entry, "extra"> => ({ label: `capture:clip-${name}`, kind: "capture", config: captureKeys ? { captureKeys } : {}, state: () => ({ patch: { capture: { ...state, screens, ...more } }, answers: { "capture.list": { items } } }) });
  return [
    one("ready", {}), one("off", replay({ mode: "off", state: "off", asked: false })), one("waiting", replay({ mode: "games", state: "waiting" })), one("filling", replay({ state: "held", held: 27 })), one("starting", replay({ state: "starting" })),
    one("battery", replay({ state: "paused", reason: "battery" })), one("no-picture", replay({ state: "failed", reason: "noPicture" })), one("busy", replay({ state: "failed", reason: "busy" })), one("crashed", replay({ mode: "off", state: "off", reason: "crashed" })),
    one("impossible", { clips: "noEncoder" }), one("saved", { result: { key: "clip:30", at: later, id: clip.id, seconds: 30 }, last }), one("unsaved", { waiting: { kind: "clip", key: "clip:30", until: later, error: "full" } }), one("empty", { last: null, count: 0 }),
    one("every", {}, ["screen:main", "clip:15", "clip:30", "clip:60", "clip:120", "clip:300"]), one("only", {}, ["clip:30"]),
    one("own", {}, ["screen:main", "clip:90"]), one("own-many", {}, ["screen:main", "area", "clip:45", "clip:90", "clip:299"]),
  ];
}

/** "Vom Handy" in every state the host has a word for (phone/phoneState.ts), from nothing set up to more than fits. */
export function phoneStates(de: boolean): { name: string; part: Required<Pick<Snapshot, "phone" | "files">>; config?: WidgetConfig }[] {
  type Notices = NonNullable<Snapshot["phone"]>; type Files = NonNullable<Snapshot["files"]>; type Item = NonNullable<Notices["items"]>[number]; type Received = Files["list"][number];
  const demo = demoPhone(de), at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const notice = (id: number, app: string, kind: string, title: string | null, text: string | null, minutes = id * 7): Item => ({ id: `phone:${id}`, app, kind, title, text, at: at(minutes), read: id > 3, alert: 0 });
  const phone = (items: Item[], more: Partial<Notices> = {}): Notices => ({ way: "ready", locked: false, count: items.length, items, ...more });
  const file = (id: string, name: string, kind: Received["kind"], picture = kind === "photo"): Received => ({ id, name, kind, size: 2_400_000, at: at(5), picture });
  const files = (list: Received[], more: Partial<Files> = {}): Files => ({ way: "ready", folder: "fine", running: [], list, count: list.length, photos: list.filter((f) => f.kind === "photo").length, videos: list.filter((f) => f.kind === "video").length, more: false, ...more });
  const covers = ["demo-lantern", "demo-tide", "demo-orchard", "demo-rally", "demo-skyline", "demo-tower"], photos = (count: number, picture = true) => Array.from({ length: count }, (_, i) => ({ ...file(`${covers[i % covers.length]}~${i}`, `IMG_${2041 - i}.jpg`, "photo"), picture }));
  const other = [file("d1", de ? "Rechnung Dezember.pdf" : "Invoice December.pdf", "document"), file("d2", "Video 2026-12-28.mp4", "video"), file("d3", de ? "Sprachnotiz.m4a" : "Voice note.m4a", "audio"), file("d4", "Backup.zip", "archive")];
  const none = files([]), quiet = phone([]);
  const many = de ? [notice(1, "Chat", "message", "Familie", "Essen um sieben?"), notice(2, "Mail", "mail", "Praxis am Park", "Ihr Termin am Montag um 9 Uhr"), notice(3, "Chat", "message", "Anna", "Bin in zehn Minuten da"), notice(4, "Telefon", "missed", "Werkstatt", "Verpasster Anruf"),
    notice(5, "Kalender", "calendar", "Zahnarzt", "Heute, 15:30"), notice(6, "Chat", "message", "Ben", "Hast du die Karten?"), notice(7, "Mail", "mail", "Bibliothek", "Zwei Bücher sind bald fällig"), notice(8, "Erinnerungen", "reminder", "Wäsche", "Jetzt aufhängen"), notice(9, "Fotokreis", "social", "Mia", "gefällt dein Bild")]
    : [notice(1, "Chat", "message", "Family", "Dinner at seven?"), notice(2, "Mail", "mail", "Park Surgery", "Your appointment on Monday at 9"), notice(3, "Chat", "message", "Anna", "There in ten minutes"), notice(4, "Phone", "missed", "Garage", "Missed call"),
    notice(5, "Calendar", "calendar", "Dentist", "Today, 15:30"), notice(6, "Chat", "message", "Ben", "Do you have the tickets?"), notice(7, "Mail", "mail", "Library", "Two books are due soon"), notice(8, "Reminders", "reminder", "Laundry", "Hang it up now"), notice(9, "Photo circle", "social", "Mia", "likes your picture")];
  const long = [notice(1, "Eine App mit einem ungewöhnlich langen Namen", "message", "Donaudampfschifffahrtsgesellschaftskapitänsverein Oberammergau e. V.", "Die Jahreshauptversammlung findet am kommenden Donnerstag im großen Saal statt; bitte bringt eure Mitgliedsausweise, die unterschriebenen Vollmachten und gute Laune mit. ".repeat(2).slice(0, 299)),
    notice(2, "Mail", "mail", "vorname.nachname-mit-sehr-langer-adresse@example.com", "https://example.com/ein/sehr/langer/pfad/ohne/jede/luecke/und/noch/viel/laenger/als/gedacht")];
  const app = (name: string, count: number) => ({ app: name, count });
  const way = (which: Notices["way"]) => ({ phone: phone([], { way: which }), files: files([], { way: which }) });
  return [
    { name: "none", part: way("none") }, { name: "off", part: way("off") }, { name: "denied", part: way("denied") }, { name: "empty", part: { phone: quiet, files: none } },
    { name: "empty-denied", part: { phone: phone([], { way: "denied" }), files: none } }, { name: "empty-app", part: { phone: phone([], { way: "app" }), files: none } }, { name: "app", part: { phone: phone([], { way: "app" }), files: none }, config: { phoneShows: "notices" } },
    { name: "one", part: { phone: phone(many.slice(0, 1)), files: none } }, { name: "one-both", part: { phone: phone(many.slice(0, 1)), files: files(photos(1)) } }, { name: "three", part: { phone: phone(many.slice(0, 3)), files: demo.files } },
    { name: "many", part: { phone: phone(many), files: files([...photos(20), ...other], { count: 214, photos: 196, videos: 9 }) } }, { name: "notices-many", part: { phone: phone(many), files: files([], { way: "denied" }) } }, { name: "notices-only", part: { phone: phone(many.slice(0, 4)), files: demo.files }, config: { phoneShows: "notices" } },
    { name: "photo", part: { phone: quiet, files: files(photos(1)) } }, { name: "photos", part: { phone: quiet, files: files(photos(5)) } }, { name: "photos-many", part: { phone: quiet, files: files(photos(24), { count: 500, photos: 500, more: true }) } },
    { name: "coming-many", part: { phone: quiet, files: files(photos(24), { count: 214, photos: 213, videos: 1, running: [{ id: "u1", name: "Film.mp4", kind: "video", size: 90_000_000, received: 43_000_000 }] }) } },
    { name: "mixed", part: { phone: phone(many.slice(0, 2)), files: files([...other.slice(0, 2), ...photos(3)]) } }, { name: "others", part: { phone: quiet, files: files(other) } }, { name: "files-only", part: { phone: phone(many), files: files([...photos(3), other[0]]) }, config: { phoneShows: "files" } },
    { name: "coming", part: { phone: phone(many.slice(0, 2)), files: files(photos(2), { running: [{ id: "u1", name: "IMG_2042.jpg", kind: "photo", size: 4_000_000, received: 1_800_000 }] }) } },
    { name: "coming-first", part: { phone: quiet, files: files([], { running: [{ id: "u1", name: "IMG_2042.jpg", kind: "photo", size: 4_000_000, received: 1_800_000 }, { id: "u2", name: other[0].name, kind: "document", size: 9_000_000, received: 0 }] }) } },
    { name: "no-picture", part: { phone: quiet, files: files(photos(4, false)) } },
    { name: "folder", part: { phone: quiet, files: files([], { folder: "missing" }) } }, { name: "folder-both", part: { phone: phone(many.slice(0, 2)), files: files(photos(3), { folder: "programs" }) } },
    { name: "locked", part: { phone: { way: "ready", locked: true, count: 6, apps: [app("Chat", 4), app("Mail", 1), app(de ? "Kalender" : "Calendar", 1)] }, files: demo.files } },
    { name: "name-only", part: { phone: phone([notice(1, "Chat", "message", null, null), notice(2, "Mail", "mail", null, null)]), files: none } },
    { name: "long", part: { phone: phone(long), files: files([file("d1", "Ein_Dateiname_der_einfach_nicht_mehr_aufhören_will_und_noch_länger_wird_als_alle_anderen.pdf", "document"), ...photos(1)]) } },
    { name: "rtl", part: { phone: phone([notice(1, "Chat", "message", "عائلة", "هل العشاء في السابعة مساءً اليوم في البيت أم في المطعم؟"), notice(2, "Mail", "mail", "משפחה", "ארוחת ערב בשבע?")]), files: files([file("d1", "فاتورة ديسمبر.pdf", "document"), ...photos(2)]) } },
    { name: "emoji", part: { phone: phone([notice(1, "Chat", "message", "👨‍👩‍👧 Familie", "🎉🎂🥳 Heute Abend! 🍕"), notice(2, "Chat", "message", "🐈", "👍🏽")]), files: files(photos(3)) } },
  ];
}
/** The capture card with one screen to six, one that EmberDeck fills among them (`deck`: its number), and in every state a key or the last picture can have. */
function captureEntries({ captures: { state, items } }: DemoBundle): Omit<Entry, "extra">[] {
  const screens = (places: CapturePlace[], deck = 0): CaptureScreen[] => places.map((place, i) => ({ monitor: `demo-${i}`, place, number: i + 1, key: `${i + 1}`.padStart(16, "0"), main: !i, ...(i ? {} : { primary: true }), ...(i + 1 === deck ? { deck: true } : {}) }));
  const numbered = (count: number) => Array.from({ length: count }, (): CapturePlace => "number");
  const keys = (count: number) => ["screen:main", ...Array.from({ length: count - 1 }, (_, i) => `screen:${`${i + 2}`.padStart(16, "0")}`)];
  const fifth = keys(5)[4], none: Partial<CaptureState> = { last: null, count: 0 }, two = screens(["left", "right"]), id = items[0].id, later = Date.now() + 3_600_000; // stays "just now" while the bench looks
  const entry = (name: string, places: CapturePlace[], count: number, more: Partial<CaptureState> = {}, list = more.count === 0 ? [] : items, deck = 0): Omit<Entry, "extra"> => ({ label: `capture:${name}`, kind: "capture", config: { captureKeys: keys(count) },
    state: () => ({ patch: { capture: { ...state, screens: screens(places, deck), ...more } }, answers: { "capture.list": { items: list } } }) });
  const on = (name: string, more: Partial<CaptureState>, list?: typeof items) => entry(name, ["left", "right"], 2, more, list);
  return [
    entry("first", ["only"], 1, none), entry("one", ["left", "right"], 1, {}, items, 2), entry("own", ["left", "right"], 2, {}, items, 2), entry("two", ["left", "right"], 2), entry("above", ["top", "bottom"], 2), entry("three", ["left", "middle", "right"], 3),
    entry("three-own", numbered(4), 4, {}, items, 4), entry("five", numbered(5), 5), entry("five-own", numbered(6), 6, none, [], 6),
    on("locked", { last: null, since: later }), on("picture", { busy: { kind: "shot", key: "screen:main", at: later, id: items[1].id } }), on("saving", { busy: { kind: "shot", key: "screen:main", at: 1, id: items[1].id }, last: null }),
    on("saved", { result: { key: "screen:main", at: later, id, copied: true } }), on("not-copied", { result: { key: "screen:main", at: later, id, copied: false } }), on("black", { result: { key: "screen:main", at: later, id, copied: true }, last: { ...items[0], black: true } }),
    on("failed", { result: { key: "screen:main", at: 1, error: "failed" } }), on("unsaved", { result: { key: "screen:main", at: 1, error: "refused" }, waiting: { kind: "shot", key: "screen:main", until: later, error: "refused" } }),
    on("missing", { screens: [two[0]], missing: [two[1].key!] }), on("unknown", { screens: [two[0]] }), on("impossible", { shots: "remoteSession", ...none }), on("away", { last: { ...items[0], away: true } }, items.map((item) => ({ ...item, away: true as const }))),
    // The last of five, which small cards show only behind "+2" or their door: that tile answers for it.
    ...([["five-saved", { result: { key: fifth, at: later, id, copied: true } }], ["five-not-copied", { result: { key: fifth, at: later, id, copied: false } }], ["five-failed", { result: { key: fifth, at: 1, error: "failed" } }]] as [string, Partial<CaptureState>][])
      .map(([name, more]) => entry(name, ["number", "number", "number", "number", "number"], 5, more)),
    ...([["area", {}], ["area-choosing", { busy: { kind: "area", key: "area", at: 1 } }], ["area-game", { game: true }]] as [string, Partial<CaptureState>][])
      .map(([name, more]): Omit<Entry, "extra"> => ({ ...entry(name, ["left", "right"], 1, more), config: { captureKeys: ["screen:main", "area", "clip:30"] } })),
    ...clipEntries(state, items, two, later), on("game", { game: true }), { label: "capture:loading", kind: "capture", config: {}, state: () => ({ patch: { capture: null } }) },
  ];
}

/** The HDR card with one screen to five, and in every state the host has a word for (HdrService); null: not read yet. */
/** What the PC tells a phone or tablet about its capture card (capture/deviceKeys.ts), one entry per wording that is as long as any. */
export function deviceCaptures(): { name: string; keys?: string[]; read: DeviceCaptures | null }[] {
  const now = Date.now(), hex = (n: number) => `screen:${String(n).padStart(16, "0")}`;
  const read = (replay: Partial<DeviceCaptures["replay"]> = {}, more: Partial<DeviceCaptures> = {}): DeviceCaptures => ({ now, screens: { "screen:main": { place: "left", number: 1 } }, shots: "ok", clips: "ok", locked: false,
    replay: { state: "running", holds: 300, since: now - 34_000, place: "left", number: 1, ...replay }, ...more });
  const three = ["screen:main", hex(2), hex(3)], placed: DeviceCaptures["screens"] = { [hex(2)]: { place: "left", number: 2 }, "screen:main": { place: "middle", number: 1 }, [hex(3)]: { place: "right", number: 3 } };
  const five = [1, 2, 3, 4, 5].map(hex), numbered: DeviceCaptures["screens"] = Object.fromEntries(five.map((key, i) => [key, { place: "number", number: i + 1 }]));
  return [
    { name: "ready", read: read() }, { name: "one", keys: ["screen:main"], read: read() }, { name: "clip", keys: ["clip:300"], read: read() },
    { name: "off", read: read({ state: "off", since: undefined, asked: true }) }, { name: "crashed", read: read({ state: "off", since: undefined, asked: true, reason: "crashed" }) }, { name: "waiting", read: read({ state: "waiting", since: undefined }) },
    { name: "battery", read: read({ state: "paused", reason: "battery", since: undefined }) }, { name: "locked", read: read({}, { locked: true }) },
    { name: "impossible", read: read({ state: "off", since: undefined }, { clips: "noEncoder" }) }, { name: "missing", keys: ["screen:main", hex(9)], read: read({}, { screens: { "screen:main": { place: "only", number: 1 }, [hex(9)]: { missing: true } } }) },
    { name: "three", keys: [...three, "clip:30"], read: read({}, { screens: placed }) }, { name: "every", keys: ["screen:main", "clip:15", "clip:30", "clip:60", "clip:120", "clip:300"], read: read() },
    { name: "five", keys: [...five, "clip:30"], read: read({}, { screens: numbered }) }, { name: "own", keys: ["screen:main", "clip:45", "clip:90", "clip:299"], read: read() }, { name: "own-one", keys: ["clip:299"], read: read() }, { name: "area", keys: ["area"], read: read() }, { name: "silent", read: null },
  ];
}

export function hdrStates(): { name: string; hdr: NonNullable<Snapshot["hdr"]> | null }[] {
  type Screen = NonNullable<Snapshot["hdr"]>[number];
  const at = (id: number, place: Screen["place"], state: Screen["state"], more: Partial<Screen> = {}): Screen => ({ id: `demo-${id}`, number: id, place, state, ...more });
  const deck = at(9, "right", "unsupported", { deck: true }), left = at(1, "left", "off"), many = (count: number, state = (i: number): Screen["state"] => i % 2 ? "off" : "on") => Array.from({ length: count }, (_, i) => at(i + 1, "number", state(i), i === 3 ? { main: true } : {}));
  return [
    { name: "one", hdr: [at(1, "only", "off", { main: true })] }, { name: "one-on", hdr: [at(1, "only", "on", { main: true })] }, { name: "one-deck", hdr: [at(1, "only", "on", { main: true }), deck] },
    { name: "one-busy", hdr: [at(1, "only", "off", { main: true, busy: true })] }, { name: "one-policy", hdr: [at(1, "only", "blocked", { main: true, reason: "policy" })] },
    { name: "three", hdr: [left, at(2, "middle", "on", { main: true }), at(3, "right", "off"), deck] }, { name: "five", hdr: [...many(5), deck] }, { name: "five-off", hdr: many(5, () => "off") },
    { name: "busy", hdr: [at(1, "left", "on", { busy: true }), at(2, "right", "off", { main: true }), deck] }, { name: "paused", hdr: [at(1, "left", "blocked", { reason: "windows" }), at(2, "right", "on", { main: true }), deck] },
    { name: "policy", hdr: [at(1, "left", "blocked", { reason: "policy" }), at(2, "right", "blocked", { main: true, reason: "policy" })] }, { name: "mirrored", hdr: [at(1, "top", "mirrored", { main: true }), at(2, "bottom", "on")] },
    { name: "unknown", hdr: [left, at(2, "right", "unknown", { main: true }), deck] },
    { name: "none", hdr: [at(1, "only", "unsupported", { main: true }), deck] }, { name: "none-three", hdr: [at(1, "left", "unsupported"), at(2, "middle", "unsupported", { main: true }), at(3, "right", "unsupported"), deck] },
    { name: "loading", hdr: null }, { name: "no-screen", hdr: [] },
  ];
}

export function panelEntries(bundle: DemoBundle, lang: "de" | "en"): Entry[] {
  const de = lang === "de";
  const texts = de ? ["Paket abholen", "Unterlagen für die Steuer zusammensuchen und einscannen", "Zahnarzt anrufen", "Geburtstagsgeschenk für Alex besorgen", "Wäsche", "Fahrradreifen wechseln, bevor es am Wochenende losgeht", "Pflanzen gießen"]
    : ["Pick up the parcel", "Find and scan the papers for the tax return", "Call the dentist", "Buy a birthday present for Alex", "Laundry", "Change the bicycle tyres before the weekend trip", "Water the plants"];
  const story = de ? "Am Samstag zuerst zum Markt, danach das Paket abholen und die Lampe zurückbringen. Abends kommen Alex und Sam zum Essen, bis dahin Tisch aufbauen und Getränke kalt stellen."
    : "On Saturday first to the market, then pick up the parcel and return the lamp. Alex and Sam come for dinner in the evening; set up the table and chill the drinks before.";
  const times = <T>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i));

  // ---- The usual widget ----
  /** A picture for a built widget: a plain gradient. */
  const gradient = "iVBORw0KGgoAAAANSUhEUgAAABAAAAAKCAIAAAAy3EnLAAABhklEQVR42nXPZ07CYACA4e9cJiYaR4wLUUT2hjILVoZlWaCUJRZEcaG4997iXrhwxxVHovGHxzA9QC/w5H3BXzzvl8z/jhZ+hovfgmVPRMUDzrjx1l5i7KyLe+wQ7KOSbZt8wwKtItpFEwx+2gq+IkXvodKXQPmjv+rWx8xhrHM358TJP7CLdptlWxblWpNmqVE/bzRNG5rAR7jklYIr732Ma0/dRQs76+IdOYR7qDRjVWyYoRVEt2CCZ2BkUmcZ1aDgOVDxgFffeplXWP2Zm3PsFByg4h2bfNOiWqVgwxxsmtKbx7S2YbVjQOUGd76aHAU3nDp5h1SDNGNVrpvVy4h+3micMSATOuuIBk1DrpQC65bhgG5uFm6cpODmIcjRr2zpkXuTUqJdHAJ0c+M627Danla5+hSeLhmekARjwkgrnwR0c4OQM0XBvk4JEReFo4JomBcnOB2Abq5X4U1K/QlxkBS2RvhkgJvA2UmM1Qvo5jokgRgFt4W4cX9Dp6e+212XsjPT/+Nv+QeNi5gUAAAAAElFTkSuQmCC";
  const photos: WidgetConfig = { photoSource: { id: "0123456789abcdef", name: "Demo", kind: "folder" } };
  const news: WidgetConfig = { newsFeeds: [{ id: "feed-city", url: "https://example.com/city.xml", title: "Sampletown Daily", category: "City" }, { id: "feed-tech", url: "https://example.com/tech.xml", title: "Demo Tech Notes", category: "Tech" }] };
  const usual: Partial<Record<WidgetKind, WidgetConfig>> = {
    homecontrols: { haEntities: ["light.desk", "light.ceiling", "switch.fan", "scene.evening"] },
    notes: { notes: [{ id: "note-1", title: de ? "Einkauf" : "Shopping", text: de ? "# Wochenende\n- [x] Kaffee\n- [ ] Brot\n- **Frisches** Basilikum\n1. Zurückrufen" : "# Weekend\n- [x] Coffee\n- [ ] Bread\n- **Fresh** basil\n1. Call back" },
      { id: "note-2", title: de ? "Ideen" : "Ideas", text: de ? "Regal im Flur, Lampe fürs Lesen" : "Shelf for the hall, a reading lamp" }] },
    checklist: { lists: [{ id: "list-1", title: de ? "Heute" : "Today", items: [[0, true], [2, false], [6, false], [3, false]].map(([i, done]) => ({ id: `item-${i}`, text: texts[i as number], done: done as boolean })) }] },
    photos, news,
    markets: { marketSymbols: [{ id: "m1", kind: "crypto", symbol: "ember-coin" }, { id: "m2", kind: "crypto", symbol: "spark-token" }, { id: "m3", kind: "stock", symbol: "SMPL" }, { id: "m4", kind: "stock", symbol: "DMX" }] },
    github: { githubRepos: ["demo-org/ember-tools"] },
    agents: { agent: "codex" },
    custom: { custom: sampleCustom() },
  };
  const kinds: Entry[] = (Object.keys(widgetCatalog) as WidgetKind[]).map((kind) => ({ label: kind, kind, config: usual[kind] ?? {} }));

  // ---- Variants that are drawn differently ----
  const sensor = (id: string): DataSource => ({ kind: "sensor", id });
  const cpu = sensor("windows/cpu/load"), gpu = sensor("/gpu-demo/0/load/0"), ram = sensor("windows/ram/load"), heat = sensor("/gpu-demo/0/temperature/0");
  const built = (name: string, custom: Omit<CustomWidget, "blocks">, blocks: Omit<Block, "id">[]): Entry =>
    ({ label: `custom:${name}`, kind: "custom", config: { custom: { ...custom, blocks: blocks.map((b, i) => ({ id: `block-${i}`, ...b })) } } });
  const variants: Entry[] = [
    ...(["numbers", "bars", "graph"] as const).map((display): Entry => ({ label: `sensors:${display}`, kind: "sensors", config: { display } })),
    { label: "sensors:range", kind: "sensors", config: { display: "graph", showRange: true } },
    { label: "sensors:plain", kind: "sensors", config: { display: "bars", hardwareNames: false } },
    ...clockDesigns.filter(({ id }) => id !== "digital").map(({ id }): Entry => ({ label: `clock:${id}`, kind: "clock",
      config: withDesign(id === "world" ? { clockZones: [{ zone: "Asia/Tokyo" }, { zone: "America/New_York" }] } : {}, id) })),
    ...clockDials.map((dial): Entry => ({ label: `clock:${dial}`, kind: "clock", config: withFace(withDesign({}, "analog"), dial) })),
    { label: "media:visualizer", kind: "media", config: { visualizer: "bars" } }, { label: "media:line", kind: "media", config: { visualizer: "line" } }, { label: "media:blocks", kind: "media", config: { visualizer: "blocks" } },
    { label: "media:no-visualizer", kind: "media", config: { visualizerOff: true } },
    { label: "controls:all", kind: "controls", config: { controlTiles: [...controlTiles] } },
    { label: "power:lock", kind: "power", config: { powerAction: "lock" } },
    { label: "news:cards", kind: "news", config: { ...news, newsLayout: "cards" } }, { label: "news:ticker", kind: "news", config: { ...news, newsLayout: "ticker" } },
    { label: "timer:sleep", kind: "timer", config: { timerMode: "sleep" } },
    { label: "agents:claude", kind: "agents", config: { agent: "claude" } },
    { label: "limits:one", kind: "limits", config: { limitsAgent: "codex" } },
    { label: "github:all", kind: "github", config: { ...usual.github, githubShow: ["stars", "downloads", "release", "issues", "pulls", "actions", "commits"] } },
    { label: "storage:all", kind: "storage", config: { storageDetails: ["type", "speed", "temp", "health"], storageWarn: 90 } },
    { label: "photos:info", kind: "photos", config: { ...photos, photoInfo: true } },
    built("value", { layout: "row" }, [{ type: "value", label: "GPU", source: heat, unit: "°C", size: "l" }]),
    built("column", { layout: "column" }, [{ type: "text", text: de ? "Mein PC" : "My PC", size: "l" }, { type: "value", label: "CPU", source: cpu, unit: "%" },
      { type: "bar", label: "RAM", source: ram, unit: "%", min: 0, max: 100 }, { type: "graph", label: "GPU", source: gpu, unit: "%" }]),
    built("grid", { layout: "grid", columns: 3 }, [{ type: "ring", label: "CPU", source: cpu, unit: "%", min: 0, max: 100 }, { type: "ring", label: "GPU", source: gpu, unit: "%", min: 0, max: 100 },
      { type: "ring", label: "RAM", source: ram, unit: "%", min: 0, max: 100 }, { type: "value", label: de ? "Herunter" : "Down", source: { kind: "network", field: "down" }, unit: "Mbit/s", decimals: 1 },
      { type: "value", label: de ? "Hoch" : "Up", source: { kind: "network", field: "up" }, unit: "Mbit/s", decimals: 1 }, { type: "value", label: "Ping", source: { kind: "network", field: "ping" }, unit: "ms" }]),
    built("buttons", { layout: "grid", columns: 2 }, [{ type: "button", label: de ? "Mikrofon stumm" : "Mute microphone", action: { kind: "deck", action: "micMute" } },
      { type: "toggle", label: de ? "Stehlampe" : "Floor lamp", source: { kind: "ha", entity: "light.desk" }, action: { kind: "ha", entity: "light.desk" } },
      { type: "toggle", label: de ? "Ventilator" : "Fan", source: { kind: "ha", entity: "switch.fan" }, action: { kind: "ha", entity: "switch.fan" } },
      { type: "button", label: de ? "Zur Start-Ansicht" : "To the start view", sign: "dashboard", action: { kind: "deck", action: "viewStandard" } }]),
    // What the editor's shelf gives with one tap each (src/editor/custom/things.ts), and one of its ready-made widgets.
    built("shelf", { layout: "row" }, [{ type: "ring", label: de ? "Prozessor" : "Processor", source: cpu, unit: "%", min: 0, max: 100 }, { type: "ring", label: de ? "Grafik" : "Graphics", source: gpu, unit: "%", min: 0, max: 100 }, { type: "ring", label: de ? "Arbeitsspeicher" : "Memory", source: ram, unit: "%", min: 0, max: 100 },
      { type: "graph", label: "Download", source: { kind: "network", field: "down" }, unit: "Mbit/s", decimals: 1 }, { type: "button", label: de ? "Mikro stumm" : "Mute mic", sign: "micOff", action: { kind: "deck", action: "micMute" } }]),
    built("game", { layout: "row" }, [{ type: "value", label: "FPS", source: { kind: "game", field: "fps" } }, { type: "ring", label: de ? "Grafik" : "Graphics", source: gpu, unit: "%", min: 0, max: 100 }, { type: "ring", label: de ? "Wärme" : "Heat", source: heat, unit: "°C", min: 0, max: 100 },
      { type: "toggle", label: de ? "Mikro stumm" : "Mute mic", source: { kind: "audio", field: "micMuted" }, action: { kind: "deck", action: "micMute" } }, { type: "toggle", label: de ? "Nicht stören" : "Do not disturb", source: { kind: "deck", field: "dnd" }, action: { kind: "deck", action: "dnd" } }]),
    // Blocks and tiles only a later version knows (src/newer.ts).
    built("newer", { layout: "row" }, [{ type: "button", label: "HDR", action: { kind: "later" } as never }, { type: "value", label: "CPU", source: cpu, unit: "%" }]),
    built("newer-one", { layout: "row" }, [{ type: "later" as never, label: de ? "Bildschirm im Arbeitszimmer" : "Screen in the study" }]),
    { label: "controls:newer", kind: "controls", config: { controlTiles: ["later" as never] } },
    // Every kind of block with long words, and as many as a card in daily use may have.
    built("mixed", { layout: "grid", columns: 2 }, [{ type: "image", label: de ? "Farbverlauf" : "Gradient", image: `data:image/png;base64,${gradient}` },
      { type: "text", text: de ? "Heute Abend Sicherung starten und Lüfter reinigen" : "Start the backup tonight and clean the fans" },
      { type: "bar", label: de ? "Arbeitsspeicher belegt" : "Memory in use", source: ram, unit: "%", min: 0, max: 100 }, { type: "graph", label: de ? "Grafikkarte" : "Graphics card", source: gpu, unit: "%" },
      { type: "toggle", label: de ? "Wohnzimmerbeleuchtung" : "Living room lights", source: { kind: "ha", entity: "light.desk" }, action: { kind: "ha", entity: "light.desk" } },
      { type: "button", label: de ? "Kaffeemaschine" : "Coffee machine", source: { kind: "time", field: "time" }, action: { kind: "deck", action: "micMute" } }]),
    built("many", { layout: "grid", columns: 4 }, Array.from({ length: 12 }, (_, i): Omit<Block, "id"> => ({ type: i % 4 === 3 ? "bar" : "value", label: ["CPU", "GPU", "RAM", de ? "Speicher" : "Memory"][i % 4], source: [cpu, gpu, ram, ram][i % 4], unit: "%", min: 0, max: 100 }))),
  ];

  // ---- States beside the usual one ----
  const { snapshot, features, spotify } = bundle;
  const whole: WidgetConfig = { showSeconds: true, clockHours: "12", clockWeek: true, timeZone: "Asia/Tokyo" };
  const answer = (method: string, result: unknown) => () => ({ answers: { [method]: result } });
  const patch = (part: Record<string, unknown>) => () => ({ patch: part });
  const kitchen = ({ left, ringing, ...timer }: { left?: number; ringing?: boolean; remaining?: number; duration?: number }) => (ids: readonly string[]): State => {
    const now = Date.now();
    const all = { duration: 1500, remaining: 1500, dndSet: false, ...timer, end: left ? now + left * 1000 : null, ringing: ringing ? now : null };
    return { answers: { "timer.read": { now, timers: Object.fromEntries(ids.map((id) => [id, all])) } } };
  };
  const appointments = (count: number) => times(count, (i) => {
    const start = Math.ceil((Date.now() + (40 + i * 460) * 60_000) / 900_000) * 900_000;
    return { calendar: de ? "Familie" : "Family", title: texts[(i * 3 + 1) % texts.length], start: new Date(start).toISOString(), end: new Date(start + 3_600_000).toISOString(), allDay: i % 4 === 3 };
  });
  const messages = (count: number): Notification[] => times(count, (i) => ({ id: `message-${i}`, source: ["Hardware", "Home Assistant", "Claude Code"][i % 3], title: texts[(i * 3 + 1) % texts.length],
    message: i % 4 === 3 ? "" : story, priority: i % 3 === 0 ? "high" : "normal", time: new Date(Date.now() - (i * 47 + 6) * 60_000).toISOString(), read: i > 2 }));
  const devices = snapshot.audio!.devices, sessions = snapshot.audio!.sessions;
  /** Sound with names as long as Windows' and programs' own: the first output plays, one channel per program. */
  const sound = (outputs: string[], apps: string[]) => patch({ audio: {
    devices: [...outputs.map((name, i) => ({ ...devices[0], id: i ? `long-${i}` : devices[0].id, name, active: !i })), { ...devices[2], name: de ? "Mikrofon (Demo Headset Pro Wireless)" : "Microphone (Demo Headset Pro Wireless)" }],
    levels: true, sessions: apps.map((name, i) => ({ ...sessions[0], id: `long-app-${i}`, name, title: name, icon: i % 2 ? null : sessions[0].icon, pid: 300 + i, volume: [.8, .65, .4, 1, .05, .3][i % 6], mute: i === 2 })) } });
  /** Programs of one output, all heard; names of one and two words, one without an icon. */
  const programs = ([["Skyline Drift", appIcons.game], ["Demo Chat", appIcons.chat], ["Musik", appIcons.player], ["Browser", appIcons.browser], [de ? "Aufnahmestudio" : "Recording Studio", null], ["Podcast", null]] as const)
    .map(([title, icon], i) => ({ ...sessions[0], id: `app-${i}`, name: title, title: de || title !== "Musik" ? title : "Music", icon, pid: 400 + i, volume: [.65, .8, .5, 1, .35, .05][i], game: i === 0, mic: i === 1 }));
  const longOutputs = de ? ["Digitalausgang mit Raumklang (Demo High Definition Audio)", "Kopfhörer im Wohnzimmer (Demo Headset Pro Wireless)", "Lautsprecher (Demo Audio)"]
    : ["Digital Output with Virtual Surround (Demo High Definition Audio)", "Living Room Headphones (Demo Headset Pro Wireless)", "Speakers (Demo Audio)"];
  const longApps = de ? ["Demo-Aufnahmestudio Professional", "The Long Road Beyond the Northern Mountains", "Bildschirmübertragung", "Musik"] : ["Demo Recording Studio Professional", "The Long Road Beyond the Northern Mountains", "Videoconferencing", "Music"];
  const longGame = "The Long Road Beyond the Northern Mountains";
  const musicApps = ["Demo Music", "Sample Radio", "Podcast Box", "Harbour Player", "Long Name Audio Library", "Tape", "Vinyl", "Night Radio", "Studio"].map((name, i) => ({ id: `demo-app-${i}`, name, icon: i % 3 === 2 ? null : Object.values(appIcons)[i % Object.values(appIcons).length], running: i === 0 }));
  const resting = (apps: number, more: Record<string, unknown> = {}) => () => ({ patch: { media: { available: false }, mediaLast: { title: snapshot.media!.title, artist: snapshot.media!.artist, cover: snapshot.media!.cover, app: "demo-app-0", appName: "Demo Music" }, ...more }, answers: { "media.apps": musicApps.slice(0, apps) } });
  const extras: Omit<Entry, "extra">[] = [
    ...clockDesigns.map(({ id }) => ({ label: `clock:${id}-whole`, kind: "clock" as const,
      config: withDesign({ ...whole, ...(id === "world" ? { clockZones: [{ zone: "Europe/London" }, { zone: "America/New_York" }, { zone: "Australia/Sydney" }] } : {}) }, id) })),
    { label: "media:idle", kind: "media", config: {}, state: () => ({ demo: { SetMedia: false } }) },
    // Nothing plays: a last title and three music apps, apps alone, more than a card has places for, a player's error, and nothing at all.
    { label: "media:apps", kind: "media", config: {}, state: resting(3) }, { label: "media:apps-first", kind: "media", config: {}, state: resting(2, { mediaLast: null }) }, { label: "media:apps-many", kind: "media", config: {}, state: resting(9) },
    { label: "media:apps-error", kind: "media", config: {}, state: resting(3, { mediaError: "Die Windows-Mediensteuerung antwortet gerade nicht." }) }, { label: "media:nothing", kind: "media", config: {}, state: resting(0, { mediaLast: null }) },
    // The buttons for 5 seconds, alone and beside Spotify's.
    { label: "media:skip", kind: "media", config: { mediaSkip: true } },
    { label: "media:skip-spotify", kind: "media", config: { mediaSkip: true }, state: () => ({ patch: { media: { ...snapshot.media, source: "Spotify", appName: "Spotify" } }, answers: { "integrations.status": { spotify: { connected: true, premium: true } },
      "spotify.read": { connected: true, active: true, playing: true, liked: true, premium: true, track: { ...spotify.current, name: snapshot.media!.title }, items: spotify.next } } }) },
    // A video: its wide picture stays square, the music stands beside it.
    { label: "media:film", kind: "media", config: {}, state: patch({ media: { ...snapshot.media, title: "Harbour at dusk", artist: "Demo Channel", album: "", cover: Object.values(bundle.heroes)[0], controls: { ...snapshot.media!.controls!, shuffle: false, repeat: false } } }) },
    { label: "media:long", kind: "media", config: {}, state: patch({ media: { ...snapshot.media, title: "The Long Way Home Through the Harbour Lights (Extended Night Version)", artist: "Demo Ensemble feat. The Sample Keys & North Harbor", playing: false } }) },
    // With a connected account: the heart, the library and, where there is room, the next titles.
    { label: "media:spotify", kind: "media", config: {}, state: () => ({ patch: { media: { ...snapshot.media, source: "Spotify", appName: "Spotify" } }, answers: { "integrations.status": { spotify: { connected: true, premium: true } },
      "spotify.read": { connected: true, active: true, playing: true, liked: true, premium: true, track: { ...spotify.current, name: snapshot.media!.title }, items: spotify.next } } }) },
    { label: "game:running", kind: "game", config: {}, state: () => ({ demo: { SetGaming: true } }) },
    { label: "game:plain", kind: "game", config: {}, state: patch({ game: { ...bundle.gamingSnapshot.game, title: longGame, artwork: null } }) },
    { label: "network:fast", kind: "network", config: {}, state: patch({ network: { ...snapshot.network, downBytes: 140_000_000, upBytes: 42_000_000, pingInternet: 142, lossPercent: 12 } }) },
    { label: "github:error", kind: "github", config: usual.github!, state: answer("github.repos", { ...features.github, repos: [{ repo: "demo-org/ember-tools", ok: false, error: "Repository nicht gefunden." }] }) },
    { label: "github:many", kind: "github", config: { githubRepos: times(5, (i) => `demo-org/tools-${i}`) }, state: answer("github.repos", { ...features.github, repos: times(5, (i) => ({ ...features.github.repos[0], repo: `demo-org/tools-${i}`,
      name: ["ember-tools", "spark-panel-for-small-screens", "lantern", "tide", "orchard-cli"][i], stars: [1284, 58, 20_431, 7, 912][i], downloadsTotal: [15_890, 912, 1_284_390, 0, 44][i] })) }) },
    { label: "discord:idle", kind: "discord", config: {}, state: patch({ discord: { ...snapshot.discord, voice: null }, discordSpeaking: [] }) },
    { label: "discord:crowd", kind: "discord", config: {}, state: () => ({ demo: { SetCrowd: true } }) },
    // No call: favourite channels to join, from one to more than a card has room for; and before the connection is set up.
    ...[1, 2, 4, 8].map((count) => ({ label: `discord:favorites-${count}`, kind: "discord" as const, config: {}, state: patch({ discord: { ...snapshot.discord, voice: null }, discordSpeaking: [] }),
      settings: { discordFavorites: times(count, (i) => ({ id: `22${i}`, name: (de ? ["Allgemein", "Spieleabend", "Musik", "Besprechung Projektgruppe", "Lernen", "Kino", "Ruheraum", "Werkstatt am Samstag"] : ["General", "Game night", "Music", "Project group meeting", "Study", "Cinema", "Quiet room", "Saturday workshop"])[i], guildId: "3001", guildName: "Demo server" })) } })),
    { label: "discord:setup", kind: "discord", config: {}, state: patch({ discord: { ready: false }, discordSpeaking: [] }) },
    // The mixer: a headset program with a game, a call and music; the same silent; one, two and six programs; muted; without a
    // microphone, a title line, any output; every program with "all apps", the system sounds among them.
    { label: "mixer:headset", kind: "mixer", config: {}, state: patch({ audio: headsetSound(true, de) }) }, { label: "mixer:quiet", kind: "mixer", config: {}, state: patch({ audio: headsetSound(false, de) }) },
    { label: "mixer:headset-all", kind: "mixer", config: { mixerMode: "all" }, state: patch({ audio: headsetSound(true, de) }) }, { label: "mixer:untitled", kind: "mixer", config: { hideTitle: true }, state: patch({ audio: headsetSound(true, de) }) },
    ...[1, 2, 6].map((n) => ({ label: `mixer:${n}`, kind: "mixer" as const, config: {}, state: patch({ audio: { levels: true, devices, sessions: programs.slice(0, n) } }) })),
    { label: "mixer:muted", kind: "mixer", config: {}, state: patch({ audio: { levels: true, devices: devices.map((d) => ({ ...d, mute: true })), sessions: programs.slice(0, 3).map((s, i) => ({ ...s, mute: i !== 1 })) } }) },
    { label: "mixer:quiet-alone", kind: "mixer", config: {}, state: patch({ audio: { levels: true, devices: devices.filter((d) => d.flow === "Render").slice(0, 1), sessions: [] } }) },
    { label: "mixer:none", kind: "mixer", config: {}, state: patch({ audio: { levels: true, devices: [], sessions: [] } }) },
    { label: "mixer:many", kind: "mixer", config: { mixerMode: "all" }, state: patch({ audio: { levels: true, devices, sessions: [...sessions, ...["Videokonferenz", "Mail", "Music production suite"].map((name, i) => ({ ...sessions[0], id: `more-${i}`, name, title: name, icon: null, pid: 200 + i, volume: .2 + i * .2 }))] } }) },
    { label: "mixer:long", kind: "mixer", config: { mixerMode: "all" }, state: sound(longOutputs, longApps) }, { label: "audiodevices:long", kind: "audiodevices", config: {}, state: sound(longOutputs, []) },
    { label: "audiodevices:many", kind: "audiodevices", config: {}, state: patch({ audio: { sessions, devices: [...devices, ...[de ? "Lautsprecher (USB-Audio, 7.1)" : "Speakers (USB audio, 7.1)", "HDMI (Display 1)", "Studio monitor", "Bluetooth headset"]
      .map((name, i) => ({ ...devices[1], id: `more-${i}`, name }))] } }) },
    { label: "homecontrols:many", kind: "homecontrols", config: { haEntities: times(9, (i) => `light.demo${i}`) }, state: patch({ haControls: times(9, (i) => ({ id: `light.demo${i}`, domain: i % 3 === 2 ? "switch" : "light", state: i % 2 ? "off" : "on",
      name: (de ? ["Stehlampe", "Deckenlicht Wohnzimmer", "Ventilator", "Küche", "Kinderzimmer Nachtlicht", "Kaffeemaschine", "Flur", "Schreibtisch", "Steckdose Balkon"] : ["Floor lamp", "Living room ceiling light", "Fan", "Kitchen", "Night light nursery", "Coffee machine", "Hall", "Desk", "Balcony socket"])[i], attributes: {} })) }) },
    { label: "shortcuts:two", kind: "shortcuts", config: {}, shortcuts: 2 }, { label: "shortcuts:many", kind: "shortcuts", config: {}, shortcuts: 16 },
    { label: "windows:many", kind: "windows", config: {}, state: answer("windows.list", times(11, (i) => ({ id: `w${i}`, title: [`${texts[i % texts.length]} – Editor`, "Posteingang – Mail", "Explorer"][i % 3], process: ["editor", "mail", "explorer"][i % 3], minimized: i % 4 === 3, icon: null }))) },
    { label: "windows:none", kind: "windows", config: {}, state: answer("windows.list", []) },
    { label: "calendar:none", kind: "calendar", config: {}, state: answer("ha.events", []) }, { label: "calendar:one", kind: "calendar", config: {}, state: answer("ha.events", appointments(1)) },
    { label: "calendar:many", kind: "calendar", config: {}, state: answer("ha.events", appointments(14)) },
    { label: "timer:running", kind: "timer", config: {}, state: kitchen({ left: 754 }) }, { label: "timer:ringing", kind: "timer", config: {}, state: kitchen({ remaining: 0, ringing: true }) },
    { label: "timer:sleep-running", kind: "timer", config: { timerMode: "sleep" }, state: () => ({ patch: { sleepTimer: { active: true, mode: "time", paused: false, endsAt: Date.now() + 1_500_000, left: 1500, total: 2700, fade: 60, fading: false } } }) },
    { label: "notes:none", kind: "notes", config: {} },
    { label: "notes:many", kind: "notes", config: { notes: times(9, (i) => ({ id: `note-${i}`, title: i % 3 === 1 ? texts[1] : `${de ? "Notiz" : "Note"} ${i + 1}`, text: `# ${texts[0]}\n${story}\n- ${texts[2]}\n- [x] ${texts[4]}\n- [ ] ${texts[3]}\n${story}` })) } },
    { label: "checklist:none", kind: "checklist", config: {} },
    { label: "checklist:many", kind: "checklist", config: { lists: [{ id: "list-1", title: de ? "Heute" : "Today", items: times(19, (i) => ({ id: `item-${i}`, text: texts[i % texts.length], done: i < 5 })) }, { id: "list-2", title: de ? "Einkaufsliste" : "Groceries", items: [] }] } },
    { label: "notifications:none", kind: "notifications", config: {}, state: () => ({ notifications: [] }) }, { label: "notifications:many", kind: "notifications", config: {}, state: () => ({ notifications: messages(20) }) },
    { label: "news:none", kind: "news", config: news, state: answer("feeds.read", { feeds: features.feeds.feeds, items: [] }) },
    { label: "markets:none", kind: "markets", config: {} }, { label: "markets:one", kind: "markets", config: { marketSymbols: usual.markets!.marketSymbols!.slice(0, 1) } },
    { label: "markets:many", kind: "markets", config: { marketSymbols: times(14, (i) => ({ id: `s${i}`, kind: i % 4 < 2 ? "crypto" as const : "stock" as const, symbol: `s${i}` })) },
      state: answer("markets.quotes", { ...features.quotes, quotes: times(14, (i) => ({ ...features.quotes.quotes[i % 4], symbol: `s${i}`, price: [98_765, 1.0842, 187.26, .000_012_34, 123_456][i % 5] })) }) },
    { label: "friends:many", kind: "friends", config: {}, state: answer("steam.friends", { ...features.friends, friends: times(15, (i) => ({ ...features.friends.friends[i % 5], id: `765611900000001${i + 10}`, name: ["Nova", "Kestrel the Quiet One", "Pixel Fox", "Juniper", "Marlow"][i % 5] })) }) },
    { label: "friends:none", kind: "friends", config: {}, state: answer("steam.friends", { ...features.friends, friends: [] }) },
    { label: "storage:one", kind: "storage", config: {}, state: patch({ storage: { ...features.storage, drives: features.storage.drives.slice(0, 1) } }) },
    { label: "storage:many", kind: "storage", config: {}, state: patch({ storage: { ...features.storage, drives: times(6, (i) => ({ ...features.storage.drives[i % 3], letter: `${"CDEFGH"[i]}:` })) } }) },
    // Two drives without names of their own, as most have them; and drives without a temperature, with the reason.
    { label: "storage:two", kind: "storage", config: {}, state: patch({ storage: { ...features.storage, drives: features.storage.drives.slice(0, 2).map((d) => ({ ...d, label: "" })) } }) },
    { label: "storage:cold", kind: "storage", config: {}, state: patch({ storage: { ...features.storage, drives: features.storage.drives.map((d) => ({ ...d, temperature: null, temperatureIssue: "windows10" })) } }) },
    { label: "batteries:one", kind: "batteries", config: {}, state: patch({ batteries: { ...features.batteries, unsupported: [], devices: features.batteries.devices.slice(0, 1) } }) },
    // Windows names its power plans in its own language; a person adds more of them.
    ...[3, 7].map((count) => ({ label: `powerplan:${count}`, kind: "powerplan" as const, config: {}, state: patch({ powerPlan: { active: `plan-${count - 1}`, error: null, plans: (de ? ["Ausbalanciert", "Energiesparmodus", "Höchstleistung", "Ultimative Leistung", "Leise am Abend", "Spielen", "Videoschnitt und Rendern"]
      : ["Balanced", "Power saver", "High performance", "Ultimate Performance", "Quiet evenings", "Gaming", "Video editing and rendering"]).slice(0, count).map((name, i) => ({ id: `plan-${i}`, name, builtIn: i < 4 })) } }) })),
    ...phoneStates(de).map(({ name, part, config = {} }) => ({ label: `phone:${name}`, kind: "phone" as const, config, state: patch(part) })),
    ...hdrStates().map(({ name, hdr }) => ({ label: `hdr:${name}`, kind: "hdr" as const, config: {}, state: patch({ hdr }) })),
    { label: "limits:manual", kind: "limits", config: {}, settings: { claudeLimitsAuto: false } },
    { label: "agents:idle", kind: "agents", config: { agent: "codex" }, state: patch({ codex: { ...snapshot.codex, sessions: [] } }) },
    // What Claude does elsewhere is not shown: the card says so and leads to the switch.
    { label: "agents:elsewhere", kind: "agents", config: { agent: "claude" }, state: patch({ claude: { ...snapshot.claude, sessions: [], observationEnabled: false, status: "CLI angemeldet" } }) },
    { label: "agents:long", kind: "agents", config: { agent: "codex" }, state: patch({ codex: { ...snapshot.codex, sessions: [{ ...snapshot.codex.sessions[0], step: "commandExecution", output: `${snapshot.codex.sessions[0].output}\n\n${story}\n\n${story}`,
      title: de ? "Einstellungen der neuen Version in Gruppen ordnen und alle Verweise der Anleitung prüfen" : "Sort the settings of the new version into groups and check every link of the documentation" }] } }) },
    { label: "agents:none", kind: "agents", config: { agent: "claude" }, state: patch({ claude: { ...snapshot.claude, sessions: [], limits: null, status: "Nicht verbunden", installed: false } }) },
    ...(["agents", "notifications"] as const).map((kind) => ({ label: `${kind}:asking`, kind, config: kind === "agents" ? { agent: "codex" as const } : {}, state: () => ({ requests: [{ key: "request-1", agent: "Codex", connectionId: "demo",
      sessionId: snapshot.codex.sessions[0].id, project: "Demo", method: "item/commandExecution/requestApproval", payload: { command: "npm test" }, choices: ["accept", "decline"], createdAt: new Date().toISOString(), stale: false }] }) })),
    ...captureEntries(bundle),
    { label: "photos:screenshots", kind: "photos", config: photos, state: answer("photos.list", { found: false, exists: true, unsupported: 0, missing: 0, items: [], kept: true }) },
    { label: "photos:none", kind: "photos", config: {} }, { label: "github:none", kind: "github", config: {} },
    { label: "weather:none", kind: "weather", config: {}, settings: { weather: { enabled: false, name: "", latitude: 0, longitude: 0, unit: "celsius" } } },
    { label: "weather:offline", kind: "weather", config: {}, state: () => ({ fails: ["weather.read"] }) },
    { label: "weather:old", kind: "weather", config: {}, state: answer("weather.read", { ...bundle.weather, updatedAt: new Date(Date.now() - 95 * 60_000).toISOString(), stale: "Wetter nicht erreichbar" }) },
  ];
  return [...kinds, ...variants, ...extras.map((entry): Entry => ({ ...entry, extra: true }))];
}

/** Shortcuts without pictures (letters and symbols stand in); nothing here is ever started. */
export function demoShortcuts(count: number, lang: "de" | "en"): Shortcut[] {
  const de = lang === "de";
  const names = ["Browser", de ? "Projekte" : "Projects", de ? "Musik" : "Music", de ? "Spiele" : "Games", "Notepad", de ? "Rechner" : "Calculator", de ? "Bildbearbeitung" : "Photo editor", "Terminal",
    de ? "Einkaufsliste öffnen" : "Open shopping list", "Mail", de ? "Kalender" : "Calendar", "Downloads", de ? "Videoschnitt" : "Video editing", "Chat", de ? "Wetterkarte" : "Weather map", de ? "Aufnahme starten" : "Start recording"];
  return names.slice(0, count).map((label, i) => ({ id: `shortcut-${i}`, label, type: i % 3 === 0 ? "url" : i % 3 === 1 ? "folder" : "app", target: i % 3 === 0 ? "https://example.com" : i % 3 === 1 ? "C:\\Demo" : "C:\\Demo\\app.exe" }));
}

/** Runs in the page after the shim: its own saves go nowhere (the test's profile stays), and the state of the entry
 * (session storage, so it is there from the first answer on) replaces parts of the demo data. */
export function installState() {
  const w = window as any, web = w.chrome?.webview;
  if (!w.__showcase || !web || w.__panelState) return;
  const state = w.__panelState = JSON.parse(sessionStorage.getItem("panelfit-state") ?? "{}") as State;
  const { addEventListener: listen, removeEventListener: forget, postMessage: post } = web;
  type Listener = (event: { data: any }) => void;
  const own = new Map<Listener, Listener>();
  const told = (data: any) => {
    const messages = state.notifications;
    if (data?.event === "snapshot" && state.patch) return { ...data, data: { ...data.data, ...state.patch } };
    if (data?.event === "notifications" && messages) return { ...data, data: messages };
    if (data?.result?.snapshot) return { ...data, result: { ...data.result, snapshot: { ...data.result.snapshot, ...state.patch }, ...(messages ? { notifications: messages } : {}), ...(state.requests ? { requests: state.requests } : {}) } };
    return data;
  };
  web.addEventListener = (type: string, fn: Listener) => { const mine: Listener = (e) => fn({ data: told(e.data) }); own.set(fn, mine); listen(type, mine); };
  web.removeEventListener = (type: string, fn: Listener) => { forget(type, own.get(fn) ?? fn); own.delete(fn); };
  web.postMessage = ({ bench, ...request }: any) => {
    const known = request.method === "profile.save" && !bench ? true : state.answers?.[request.method], fails = state.fails?.includes(request.method);
    if (known === undefined && !fails) return post(request);
    setTimeout(() => { for (const listener of [...own.values()]) listener({ data: { id: request.id, ...(fails ? { error: "No connection" } : { result: structuredClone(known) }) } }); }, 15);
  };
}

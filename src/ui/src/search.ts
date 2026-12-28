// Forgiving search for the widget library and the settings: ignores case, accents and umlaut spellings ("lautstarke",
// "lautstaerke"), accepts small typos ("discrod", "helligkiet") and knows a few words people use for the same thing in
// German and English ("ton" finds the volume, "theme" the colours). Pure functions, tested in search.test.ts.

/** Lower case, umlauts and accents folded, punctuation as spaces. */
export function fold(text: string): string {
  return text.toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
}
// Both umlaut spellings meet: "lautstarke" and "lautstaerke" become the same.
const loose = (word: string) => word.replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u");

/** Words that mean the same for searching (each group: every word finds the others). */
const synonymGroups: string[][] = [
  ["lautstaerke", "volume", "ton", "sound", "audio", "laut", "leise", "mixer", "lautsprecher", "speaker"],
  ["mikrofon", "mikro", "mic", "microphone", "stumm", "mute"],
  ["farbe", "farben", "color", "colour", "colours", "akzent", "accent", "theme", "design", "aussehen", "darstellung", "appearance"],
  ["hintergrund", "background", "wallpaper", "bild"],
  ["helligkeit", "brightness", "hell", "dunkel", "bildschirm", "monitor", "display", "screen"],
  ["schrift", "text", "font", "groesse", "size", "zoom", "skalierung", "scale"],
  ["netzwerk", "network", "internet", "ping", "wlan", "wifi", "lan"],
  ["hardware", "sensor", "sensoren", "cpu", "gpu", "ram", "temperatur", "temperature", "leistung", "performance"],
  ["spiel", "spiele", "game", "games", "gaming", "fps", "steam"],
  ["musik", "music", "medien", "media", "spotify", "song", "player"],
  ["uhr", "clock", "zeit", "time", "datum", "date"],
  ["wetter", "weather"],
  ["discord", "sprachchat", "voice", "chat"],
  ["smarthome", "smart", "home", "assistant", "licht", "light", "schalter", "switch"],
  ["update", "updates", "aktualisieren", "version"],
  ["herunterfahren", "shutdown", "neustart", "restart", "sperren", "lock", "energiesparen", "sleep", "power", "aus"],
  ["shortcut", "shortcuts", "verknuepfung", "programm", "app", "starten", "launcher"],
  ["benachrichtigung", "mitteilung", "mitteilungen", "notification", "notifications", "meldung", "meldungen"],
  ["oled", "schutz", "burn", "einbrennen", "schwarz"],
  ["seite", "seiten", "page", "pages", "layout", "raster", "grid", "hochformat", "portrait", "querformat", "landscape", "ausrichtung", "orientation"],
  ["ki", "ai", "claude", "codex", "agent", "agents"],
  ["sprache", "language", "deutsch", "english", "englisch"],
  ["automatisch", "automatic", "auto", "modus", "modes", "ansicht", "view"],
  ["tastenkuerzel", "hotkey", "hotkeys", "shortcut", "tastatur", "keyboard"],
  ["partikel", "particles", "animation", "animationen", "bewegung", "motion"],
  ["notiz", "notizen", "note", "notes", "zettel", "memo"],
  ["checkliste", "checklist", "todo", "aufgabe", "aufgaben", "tasks", "erledigen"],
  ["bilderrahmen", "foto", "fotos", "photo", "photos", "picture", "frame", "diashow", "slideshow", "galerie"],
  ["screenshot", "screenshots", "bildschirmfoto", "aufnahme", "capture", "clip", "replay"],
  ["handy", "smartphone", "phone", "iphone", "android"],
  ["laufwerk", "laufwerke", "drive", "drives", "ssd", "hdd", "nvme", "festplatte", "speicherplatz", "disk", "storage"],
  ["akku", "akkus", "battery", "batteries", "maus", "mouse", "controller", "headset", "kabellos", "wireless"],
  ["energieplan", "energiesparplan", "powerplan", "hoechstleistung", "ausbalanciert"],
  ["nachrichten", "news", "rss", "atom", "feed", "feeds", "schlagzeilen", "ticker"],
  ["kurse", "boerse", "aktie", "aktien", "etf", "krypto", "crypto", "bitcoin", "stocks", "markets", "finanzen", "watchlist"],
  ["github", "repository", "repo", "issues", "release", "releases", "sterne", "stars", "actions", "feedback"],
  ["freunde", "friends", "steam"],
  ["sleep", "schlaf", "einschlafen", "sleeptimer"],
  ["analog", "zeiger", "zifferblatt", "zeitzone", "timezone", "weltzeit"],
];
const synonyms = new Map<string, Set<string>>();
for (const group of synonymGroups) for (const word of group) synonyms.set(word, new Set([...(synonyms.get(word) ?? []), ...group]));

/** Edit distance with an early exit above `max`. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + cost);
      best = Math.min(best, next[j]);
    }
    if (best > max) return max + 1;
    row = next;
  }
  return row[b.length];
}

/** How well one query word matches one text word (0 = not at all). */
function wordScore(query: string, word: string): number {
  if (word === query) return 10;
  if (word.startsWith(query)) return 8;
  if (query.length >= 3 && word.includes(query)) return 6;
  const max = query.length >= 7 ? 2 : query.length >= 4 ? 1 : 0;
  if (max && distance(query, word.slice(0, Math.max(query.length, Math.min(word.length, query.length + 1))), max) <= max) return 4;
  if (max && distance(query, word, max) <= max) return 4;
  return 0;
}

/** Score of a text for a query; 0 when a query word finds nothing (all words must match). */
export function searchScore(query: string, text: string): number {
  const words = fold(text).split(" ").filter(Boolean).map(loose);
  const terms = fold(query).split(" ").filter(Boolean).map(loose);
  if (!terms.length) return 1;
  let total = 0;
  for (const term of terms) {
    let best = 0;
    for (const word of words) best = Math.max(best, wordScore(term, word));
    // Synonyms count a little less than the word itself.
    if (best < 8) for (const alt of synonyms.get(term) ?? []) for (const word of words) if (word === loose(alt) || word.startsWith(loose(alt))) best = Math.max(best, 5);
    if (!best) {
      // A typo of a known word still finds its synonyms ("lautstarke" → volume).
      for (const [key, group] of synonyms) if (term.length >= 4 && distance(term, loose(key), term.length >= 7 ? 2 : 1) <= (term.length >= 7 ? 2 : 1))
        for (const alt of group) for (const word of words) if (word === loose(alt)) best = Math.max(best, 3);
    }
    if (!best) return 0;
    total += best;
  }
  return total;
}

/** Items matching the query, best first; ties keep their order. */
export function searchItems<T>(items: T[], query: string, text: (item: T) => string): T[] {
  if (!fold(query)) return items;
  return items.map((item, index) => ({ item, index, score: searchScore(query, text(item)) }))
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.index - b.index).map((x) => x.item);
}

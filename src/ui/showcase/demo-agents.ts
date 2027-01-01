// Invented tasks of Codex and Claude Code for the pictures and checks of the KI-Center (centerRig.ts): projects, words, models
// and numbers are made up. `worst`: the same window with data nobody hopes for.
import type { AgentState, AgentTurn, PendingRequest } from "../src/types";
import type { TaskSession } from "../src/agents/tasks";

export interface DemoAgents { codex: AgentState; claude: AgentState; requests: PendingRequest[]; /** What "agents.session" answers, by "codex:<id>". */ talks: Record<string, { turns: AgentTurn[]; more: boolean }> }
type Both = [de: string, en: string];

export function demoAgents(lang: "de" | "en" = "de", now = Date.now()): DemoAgents {
  const say = ([de, en]: Both) => (lang === "de" ? de : en), minute = 60_000, day = 86_400_000, root = say(["C:\\Projekte\\", "C:\\Projects\\"]);
  const at = (ago: number) => new Date(now - ago).toISOString();
  const weather = root + say(["Wetterstation", "Weather-station"]), recipes = root + say(["Rezeptbuch", "Recipe-book"]), photos = root + say(["Fotoarchiv", "Photo-archive"]);
  const task = (id: string, title: Both, cwd: string, ago: number, more: Partial<TaskSession> = {}): TaskSession => ({ id, title: say(title), cwd, status: "completed", owned: true, model: "demo-large", startedAt: at(ago + 9 * minute), updatedAt: at(ago), turnCount: 1, ...more });
  const limits = (short: number, week: number) => ({ rateLimits: { primary: { usedPercent: short, windowDurationMins: 300, resetsAt: Math.floor(now / 1000) + 2 * 3600 }, secondary: { usedPercent: week, windowDurationMins: 10_080, resetsAt: Math.floor(now / 1000) + 3 * 86_400 } } });
  const levels = (...names: string[]) => names.map((reasoningEffort) => ({ reasoningEffort }));
  const answer = say([
    "Die Übersicht zeigt jetzt für jeden Monat einen Balken. Das ist neu:\n\n- Alle Messungen eines Monats werden zusammengezählt.\n- Monate ohne Messung bleiben leer und stehen nicht als 0 da.\n- Die Skala richtet sich nach dem nassesten Monat.\n\n```ts\nfor (const { zeit, mm } of messungen) {\n  const monat = zeit.slice(0, 7); // \"2026-11\"\n  summe.set(monat, (summe.get(monat) ?? 0) + mm);\n}\n```\n\nJetzt prüfe ich noch den Wechsel von Dezember zu Januar.",
    "The overview now shows a bar for every month. This is new:\n\n- All readings of a month are added up.\n- Months without a reading stay empty instead of showing 0.\n- The scale follows the wettest month.\n\n```ts\nfor (const { time, mm } of readings) {\n  const month = time.slice(0, 7); // \"2026-11\"\n  sum.set(month, (sum.get(month) ?? 0) + mm);\n}\n```\n\nNow I am checking the change from December to January."]);
  const codex: AgentState = {
    status: "Verbunden", connectionId: "demo", installed: true, connection: { setup: "ready", version: "0.177.4", canInstall: true, problem: null, login: null }, account: { type: "chatgpt", planType: "plus" }, limits: limits(34, 12), limitsAt: at(minute),
    models: [
      { id: "demo-large", model: "demo-large", displayName: "Demo Large", isDefault: true, description: "For demanding work", supportedReasoningEfforts: levels("low", "medium", "high"), defaultReasoningEffort: "medium" },
      { id: "demo-mini", model: "demo-mini", displayName: "Demo mini", isDefault: false, description: "Quick and light", supportedReasoningEfforts: levels("low", "medium"), defaultReasoningEffort: "medium" },
    ],
    sessions: [
      task("rain", ["Regenmenge pro Monat anzeigen", "Show rainfall per month"], weather, 0, { status: "running", step: "fileChange", turnCount: 0, startedAt: at(4 * minute), turnStartedAt: at(4 * minute + 5000), output: answer,
        tokenUsage: { last: { totalTokens: 41_200 }, total: { totalTokens: 188_400 }, modelContextWindow: 272_000 },
        plan: ([["Messwerte nach Monat zusammenzählen", "Add up readings by month"], ["Balken in die Übersicht einbauen", "Add bars to the overview"], ["Test für den Jahreswechsel schreiben", "Write a test for the turn of the year"], ["Alles einmal laufen lassen", "Run everything once"]] as Both[]).map((step, i) => ({ step: say(step), status: i < 2 ? "completed" : i === 2 ? "inProgress" : "pending" })) }),
      task("photos", ["Doppelte Fotos finden", "Find duplicate photos"], photos, 95 * minute, { turnCount: 2 }),
      task("start", ["Startseite schneller laden", "Load the start page faster"], recipes, day + 20 * minute, { status: "interrupted" }),
      task("wind", ["Windrichtung als Pfeil zeichnen", "Draw the wind direction as an arrow"], weather, 4 * day, { status: "saved", owned: false, startedAt: undefined }),
      task("year", ["Fotos nach Jahr in Ordner legen", "Sort photos into folders by year"], photos, 19 * day, { status: "saved", owned: false, startedAt: undefined }),
    ],
  };
  const claude: AgentState = {
    status: "Lokale Hooks eingerichtet", installed: true, observationEnabled: true, statusLineEnabled: true, connection: { setup: "ready", version: "2.1.38", canInstall: true, problem: null, login: null },
    auth: { loggedIn: true, authMethod: "claude.ai" }, account: { type: "subscription", planType: "max" }, limits: limits(21, 8), limitsAt: at(9 * minute),
    sessions: [
      task("list", ["Einkaufsliste nach Regal sortieren", "Sort the shopping list by shelf"], recipes, 40 * minute, { headless: true, model: "demo-claude" }),
      task("power", ["Messwerte nach Stromausfall behalten", "Keep readings after a power cut"], weather, day + 3 * 60 * minute, { headless: true, status: "error", error: "Claude wurde ohne Ergebnis beendet.", model: "demo-claude" }),
      task("thumbs", ["Vorschaubilder kleiner machen", "Make the previews smaller"], photos, 3 * day, { owned: false, model: "demo-claude", output: say(["Die Vorschaubilder sind jetzt höchstens 400 Pixel breit. Alle Tests laufen.", "The previews are now at most 400 pixels wide. All tests pass."]), context: { usedPercent: 38, size: 200_000, updatedAt: at(3 * day) } }),
    ],
  };
  const you = (text: Both, ago: number): AgentTurn => ({ who: "you", text: say(text), at: at(ago) }), agent = (text: Both, ago: number): AgentTurn => ({ who: "agent", text: say(text), at: at(ago) });
  return { codex, claude, requests: [], talks: {
    "codex:rain": { more: false, turns: [you(["Zeig in der Übersicht die Regenmenge pro Monat als Balken. Schreib auch einen kurzen Test dazu.", "Show the rainfall per month as bars in the overview. Also write a short test for it."], 4 * minute)] },
    "codex:photos": { more: false, turns: [
      you(["Such im Fotoarchiv nach doppelten Bildern. Bitte noch nichts löschen.", "Look for duplicate pictures in the photo archive. Please do not delete anything yet."], 110 * minute),
      agent(["Ich habe 4.812 Bilder verglichen und 137 doppelte gefunden, zusammen 1,9 GB.\n\n- 112 sind völlig gleich, nur der Dateiname ist anders.\n- 25 sind dieselbe Aufnahme in kleinerer Größe.\n\nDie Liste liegt in `doppelte.csv`. Gelöscht habe ich nichts.", "I compared 4,812 pictures and found 137 duplicates, 1.9 GB in total.\n\n- 112 are exactly the same, only the file name differs.\n- 25 are the same shot in a smaller size.\n\nThe list is in `duplicates.csv`. I deleted nothing."], 104 * minute),
      you(["Leg die kleineren Versionen in einen eigenen Ordner.", "Put the smaller versions into a folder of their own."], 99 * minute),
      agent(["Erledigt. Die 25 kleineren Bilder liegen jetzt in `Fotoarchiv\\klein`, die großen sind unverändert an ihrem Platz.", "Done. The 25 smaller pictures are now in `Photo-archive\\small`, the large ones are unchanged in their place."], 95 * minute)] },
    "codex:start": { more: false, turns: [you(["Mach die Startseite schneller.", "Make the start page faster."], day + 25 * minute)] },
    "codex:wind": { more: true, turns: [you(["Zeichne die Windrichtung als Pfeil.", "Draw the wind direction as an arrow."], 4 * day), agent(["Der Pfeil zeigt jetzt in die Richtung, aus der der Wind kommt. Bei Windstille ist ein Punkt zu sehen.", "The arrow now points to where the wind comes from. When there is no wind you see a dot."], 4 * day)] },
    "claude:list": { more: false, turns: [you(["Sortier die Einkaufsliste nach den Regalen im Laden.", "Sort the shopping list by the shelves in the shop."], 50 * minute), agent(["Die Liste folgt jetzt dem Weg durch den Laden.\n\n| Regal | Beispiele |\n|---|---|\n| Obst | Äpfel, Zitronen |\n| Kühlung | Milch, Quark |\n| Vorrat | Reis, Linsen |\n\nNeue Zutaten ohne Regal stehen am Ende unter **Sonstiges**.", "The list now follows the way through the shop.\n\n| Shelf | Examples |\n|---|---|\n| Fruit | Apples, lemons |\n| Chilled | Milk, curd |\n| Pantry | Rice, lentils |\n\nNew ingredients without a shelf are at the end under **Other**."], 40 * minute)] },
    "claude:power": { more: false, turns: [you(["Nach einem Stromausfall fehlen Messwerte. Behebe das.", "Readings are missing after a power cut. Fix that."], day)] },
    "claude:thumbs": { more: false, turns: [agent(["Die Vorschaubilder sind jetzt höchstens 400 Pixel breit. Alle Tests laufen.", "The previews are now at most 400 pixels wide. All tests pass."], 3 * day)] },
  } };
}

/** Codex wants to install a package: the request as the host passes it on. */
export function demoRequest(lang: "de" | "en" = "de"): PendingRequest {
  return { key: "demo-request", agent: "Codex", connectionId: "demo", sessionId: "rain", project: lang === "de" ? "C:\\Projekte\\Wetterstation" : "C:\\Projects\\Weather-station", method: "item/commandExecution/requestApproval", stale: false, createdAt: new Date().toISOString(),
    payload: { command: "npm install chart.js", cwd: lang === "de" ? "C:\\Projekte\\Wetterstation" : "C:\\Projects\\Weather-station", reason: lang === "de" ? "Installiert ein Paket für die Balken." : "Installs a package for the bars." }, choices: ["accept", "acceptForSession", "decline"] };
}

/** Everything too long, too many, too much: 200 tasks, titles without a space, an answer of 60,000 characters, 25 steps. */
export function worstAgents(lang: "de" | "en" = "de", now = Date.now()): DemoAgents {
  const data = demoAgents(lang, now), long = "Donaudampfschifffahrtsgesellschaftskapitän".repeat(5).slice(0, 200), at = (ago: number) => new Date(now - ago).toISOString();
  const [rain, ...rest] = data.codex.sessions as TaskSession[];
  const paths = ["C:\\Users\\<user>\\Documents\\Arbeit\\Kunden\\2026\\Ein sehr langer Projektname mit vielen Wörtern\\Anwendung", "\\\\server\\freigabe\\Projekte\\EinOrdnerOhneJedesLeerzeichenDerNichtEndenWill", "D:\\", "C:\\a", "C:\\Projekte\\日本語のプロジェクト"];
  data.codex.sessions = [
    { ...rain, title: long, cwd: paths[0], step: "commandExecution", plan: Array.from({ length: 25 }, (_, i) => ({ step: i % 4 ? `Schritt ${i + 1} mit einer Beschreibung, die über mehr als eine Zeile geht, damit man sieht, was dann passiert` : long.slice(0, 90), status: i < 13 ? "completed" : i === 13 ? "inProgress" : "pending" })),
      output: `# ${long}\n\n${"Ein Absatz mit `code`, **fettem Text** und einer Adresse https://example.com/a/very/long/path/that/does/not/end?with=query&and=more wird immer weiter geschrieben. ".repeat(60)}\n\n| ${Array.from({ length: 9 }, (_, i) => `Spalte ${i + 1}`).join(" | ")} |\n|${"---|".repeat(9)}\n| ${Array.from({ length: 9 }, () => "Wert mit Text").join(" | ")} |\n\n\`\`\`\n${"x".repeat(400)}\n\`\`\`\n`.slice(0, 12_000) },
    ...rest,
    ...Array.from({ length: 190 }, (_, i): TaskSession => ({ id: `more-${i}`, title: i % 7 === 0 ? long : i % 5 === 0 ? "Ja" : i % 11 === 0 ? "" : `Aufgabe ${i}: ${"und noch etwas ".repeat(i % 9)}`, cwd: paths[i % paths.length], status: ["completed", "interrupted", "failed", "saved", "completed"][i % 5], owned: i % 5 !== 3, updatedAt: at(i * i * 90_000), turnCount: i % 6 })),
  ];
  data.codex.models = Array.from({ length: 9 }, (_, i) => ({ id: `m${i}`, model: `demo-model-number-${i}`, displayName: i % 2 ? `Demo Model Number ${i} Extra High Capacity Preview` : `D${i}`, isDefault: i === 0, description: "A model with a description that goes on for quite a while so that it needs two lines.", supportedReasoningEfforts: ["none", "minimal", "low", "medium", "high", "xhigh", "max", "beyond"].map((reasoningEffort) => ({ reasoningEffort })), defaultReasoningEffort: "medium" }));
  data.codex.limits = { rateLimits: { primary: { usedPercent: 100, windowDurationMins: 300, resetsAt: Math.floor(now / 1000) + 600 }, secondary: { usedPercent: 92.4, windowDurationMins: 10_080, resetsAt: Math.floor(now / 1000) + 6 * 86_400 } } };
  data.claude.efforts = ["low", "medium", "high", "xhigh", "max"];
  data.talks["codex:rain"].turns = [{ who: "you", text: `${long}\n\n${"Noch ein Satz dazu. ".repeat(80)}`, at: at(0) }];
  data.talks["codex:photos"] = { more: true, turns: Array.from({ length: 40 }, (_, i): AgentTurn => ({ who: i % 2 ? "agent" : "you", at: at(0), text: i % 2 ? `Antwort ${i}: ${"Ein längerer Satz mit **Betonung** und `code` darin. ".repeat(55)}\n\n- Punkt\n  - tiefer\n    - noch tiefer mit ${long.slice(0, 80)}` : "Und jetzt?" })) };
  return data;
}

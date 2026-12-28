// Update check for the rights of phones and tablets (RemoteController.Defaults.cs GrantsSteps), in two runs: 0.30.0 → this
// version (the one-time raise F2 and every later step) and 0.35.x → this version (step 2 → 3: "Dateien an den PC senden" only
// for who may do everything). Real hosts only, each in a fresh temporary data folder (--data-dir), never the normal one,
// never the installed EmberDeck.
//
// Run 30
// 1. The 0.30.0 Debug host writes the data files itself, three cases:
//    (a) a paired "Nur ansehen" device: Debug-only --remote-loopback-test (127.0.0.1 only, no LAN, no adb), the phone
//        page in Microsoft Edge (Pixel 7) pairs by itself with the one-time secret, the host confirms "Nur ansehen";
//        then 0.30 switches its USB mode off (remote.usb) so the candidate's start below runs no adb;
//    (b) usage "Zweiter Bildschirm" ("panel") without devices: remote.configure (lane port) + remote.usage panel;
//    (c) no remote.json: a plain first start (a remote.json 0.30 may have written is removed and reported).
// 2. The candidate host starts on each folder (without the loopback switch: in Debug it rewrites remote.json on every
//    start, which would hide what an update does): everything allowed afterwards, the notice (grantsNotice, the card in
//    "Handy & Tablet", the one Windows notification) only for (a).
// 3. A second start of the candidate changes nothing: remote.json, remote-grants.json and remote-devices.bin keep their
//    bytes and times, no second notification.
//
// Run 35, two cases:
//    (d) the 0.35 Debug host pairs two devices the same way (an iPhone's page: Android pairs in the app only since 0.35),
//        one is allowed everything, the other everything but the PC actions and one data area; new devices: everything;
//    (e) no devices, new devices: everything but the AI approvals.
//    The candidate gives files to the first device and to the defaults of (d) only; the others stay as they are to the last
//    flag. "Mitteilungen dieses Handys zeigen" is off everywhere, no notification, no card. A second start changes nothing,
//    and files switched off for the first device stay off on the third. A fourth start without remote.json and
//    remote-grants.json gives no device anything back: the device list says itself which steps it passed.
//
// Usage (after `npm ci --ignore-scripts --prefix src/ui` and a Debug build of both trees):
//   node scripts/Test-RightsUpdate.mjs [--run 30|35] [--old <0.30 EmberDeck.exe>] [--old35 <0.35 EmberDeck.exe>] [--new <candidate EmberDeck.exe>]
//        [--cdp 9435] [--phone 49435] [--keep] [--json <result file>]
// Exit code 0 only when every check passed.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "src", "ui", "package.json"));
const { chromium, devices } = require("@playwright/test");

const args = process.argv.slice(2);
const option = (name, fallback) => { const at = args.indexOf(name); return at >= 0 && args[at + 1] ? args[at + 1] : fallback; };
const debugExe = (tree) => path.join(tree, "src", "EmberDeck", "bin", "Debug", "net10.0-windows10.0.19041.0", "EmberDeck.exe");
const oldExe = path.resolve(option("--old", debugExe(path.join(root, "..", "EmberDeck-030"))));
const old35Exe = path.resolve(option("--old35", debugExe(path.join(root, "..", "EmberDeck-035"))));
const newExe = path.resolve(option("--new", debugExe(root)));
// Without --run both; one alone says so at the end, so a half check never looks like a whole one.
const run = option("--run", "");
if (!["", "30", "35"].includes(run)) throw new Error("--run is 30 or 35");
const cdpPort = Number(option("--cdp", "9435"));
const phonePort = Number(option("--phone", "49435"));
const keep = args.includes("--keep");
const jsonOut = option("--json", "");

const results = [];
function check(name, ok, detail = "") {
  const line = `${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` (${detail})` : ""}`;
  results.push(line);
  console.log(line);
}

// Never anything installed: both hosts must be builds in a source tree.
for (const exe of [...(run === "35" ? [] : [oldExe]), ...(run === "30" ? [] : [old35Exe]), newExe]) {
  if (!fs.existsSync(exe)) throw new Error(`Host fehlt: ${exe}`);
  const programFiles = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs")]
    .filter(Boolean).map((p) => path.resolve(p).toLowerCase());
  if (programFiles.some((p) => exe.toLowerCase().startsWith(p + path.sep))) throw new Error(`Refusing an installed EmberDeck: ${exe}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const portFree = (port) => new Promise((resolve) => {
  const server = net.createServer().once("error", () => resolve(false)).once("listening", () => server.close(() => resolve(true)));
  server.listen(port, "127.0.0.1");
});
async function poll(what, fn, timeout = 30_000, every = 300) {
  const until = Date.now() + timeout;
  let last;
  while (Date.now() < until) {
    try { last = await fn(); if (last) return last; } catch (e) { last = e; }
    await sleep(every);
  }
  throw new Error(`Timed out: ${what}${last instanceof Error ? ` (${last.message})` : ""}`);
}

/** A host of ours on a temporary data folder, driven over DevTools like scripts/Test-UI.ps1 does. */
async function startHost(exe, dataDir, extra = []) {
  if (!(await portFree(cdpPort))) throw new Error(`DevTools port ${cdpPort} is in use`);
  const child = spawn(exe, [`--inspect-ui=${cdpPort}`, `--data-dir=${dataDir}`, "--no-agents", ...extra], { stdio: "ignore", windowsHide: true });
  const browser = await poll("DevTools of the host", () => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 60_000, 500);
  const panel = await poll("panel page", () => browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith("https://emberdeck.local/")), 30_000);
  const native = (method, payload = {}) => panel.evaluate(({ method, payload }) => new Promise((resolve, reject) => {
    const bridge = window.chrome.webview;
    const id = crypto.randomUUID();
    const timer = setTimeout(() => reject(new Error("Native request timed out")), 30_000);
    const listener = (e) => { if (e.data.id !== id) return; clearTimeout(timer); bridge.removeEventListener("message", listener); if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.result); };
    bridge.addEventListener("message", listener);
    bridge.postMessage({ id, method, args: payload });
  }), { method, payload });
  const info = await poll("init", () => native("init"), 30_000);
  if (!info?.app?.isolated) {
    await stopHost({ child, browser });
    throw new Error("Refusing to run against a data folder that is not isolated");
  }
  await poll("profile", async () => Boolean((await native("init")).profile), 30_000);
  return { child, browser, native, version: info.version };
}

async function stopHost(host) {
  try { await host.browser.close(); } catch { /* already gone */ }
  // Only this run's own host (and its WebView2 children).
  spawnSync("taskkill", ["/PID", String(host.child.pid), "/T", "/F"], { stdio: "ignore" });
  await poll("host exit", () => host.child.exitCode !== null || host.child.signalCode !== null, 20_000).catch(() => undefined);
  await poll("DevTools port free", () => portFree(cdpPort), 20_000).catch(() => undefined);
  await sleep(500);
}

const file = (dir, name) => path.join(dir, name);
const readJson = (p) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : null);
function fingerprint(dir) {
  const out = {};
  for (const name of ["remote.json", "remote-grants.json", "remote-devices.bin"]) {
    const p = file(dir, name);
    out[name] = fs.existsSync(p) ? { sha256: createHash("sha256").update(fs.readFileSync(p)).digest("hex"), mtime: fs.statSync(p).mtimeMs } : null;
  }
  return out;
}
function logLines(dir, pattern) {
  const lines = [];
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (/\.log$/i.test(entry.name)) lines.push(...fs.readFileSync(p, "utf8").split(/\r?\n/).filter((l) => pattern.test(l)));
    }
  };
  walk(dir);
  return lines;
}
const allScopes = 13;
/** The rights of version 2 (0.31 to 0.35), and the one step 3 brings. */
const flags2 = ["haScripts", "pcActions", "pcControl", "discordControl", "agentApprovals"], flags = [...flags2, "files"];
const isEverything = (r) => Boolean(r) && r.tier === "launch" && Array.isArray(r.scopes) && r.scopes.length === allScopes && flags.every((flag) => r[flag] === true);
const rightsText = (r) => r ? `${r.tier}, ${r.scopes?.length} Bereiche, ${flags.map((flag) => `${flag} ${r[flag]}`).join(", ")}` : "keine";
/** Everything a device may do, to compare two starts. */
const rightsOf = (d) => [d.id, d.tier, d.scopes, ...flags.map((flag) => d[flag] === true), d.phoneNotices === true];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const noNotices = (devices) => devices.every((d) => d.phoneNotices === false);

/** Pairs one page of <profile> with a host started with --remote-loopback-test and gives the device it became. */
async function pairPage(host, profile, what) {
  const before = new Set((await host.native("remote.status")).devices.map((d) => d.id));
  const offer = (await host.native("remote.pair.start")).pairing;
  const edge = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await (await edge.newContext({ ...profile })).newPage();
    await page.goto(offer.url);
    return await poll(what, async () => (await host.native("remote.status")).devices.find((d) => !before.has(d.id)), 30_000);
  } finally { await edge.close(); }
}

// ---------------------------------------------------------------------------------------------------------------------
const cases = [
  { id: "a", title: "gekoppeltes Nur-ansehen-Gerät", devices: 1 },
  { id: "b", title: "Nutzung Zweiter Bildschirm ohne Geräte", devices: 0 },
  { id: "c", title: "ohne remote.json", devices: 0 },
];
const summary = { run: run || "30 and 35", old: oldExe, old35: old35Exe, new: newExe, cases: {} };
const folders = [];
let exitCode = 0;
try {
  for (const c of run === "35" ? [] : cases) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `emberdeck-rights-update-${c.id}-`));
    folders.push(dir);
    const record = { dir: keep ? dir : "(entfernt)" };
    summary.cases[c.id] = record;
    console.log(`\n== (${c.id}) ${c.title}`);

    // 1. 0.30.0 writes its own data files.
    if (c.id === "a") {
      const old = await startHost(oldExe, dir, [`--remote-loopback-test=${phonePort}`]);
      record.oldVersion = old.version;
      await poll("0.30 loopback listener", async () => (await old.native("remote.status")).usb?.listening, 30_000);
      const paired = await pairPage(old, devices["Pixel 7"], "pairing in 0.30");
      check("(a) 0.30: Gerät gekoppelt mit Nur ansehen", paired.tier === "view", `tier ${paired.tier}`);
      await old.native("remote.usb", { enabled: false });
      await stopHost(old);
    } else if (c.id === "b") {
      const old = await startHost(oldExe, dir);
      record.oldVersion = old.version;
      await old.native("remote.configure", { port: phonePort });
      await old.native("remote.usage", { usage: "panel" });
      await stopHost(old);
    } else {
      const old = await startHost(oldExe, dir);
      record.oldVersion = old.version;
      await stopHost(old);
      if (fs.existsSync(file(dir, "remote.json"))) { record.removedOldRemoteJson = true; fs.rmSync(file(dir, "remote.json")); }
    }
    const oldConfig = readJson(file(dir, "remote.json"));
    record.oldRemoteJson = oldConfig;
    check(`(${c.id}) 0.30 ist die Vorversion`, /^0\.30\.0/.test(record.oldVersion ?? ""), record.oldVersion);
    check(`(${c.id}) 0.30-Dateien ohne Rechte-Stand`, !fs.existsSync(file(dir, "remote-grants.json")) && !(oldConfig && "grantsVersion" in oldConfig));
    if (c.id === "a") check("(a) 0.30: Geräteliste vorhanden", fs.existsSync(file(dir, "remote-devices.bin")));
    if (c.id === "b") check("(b) 0.30: remote.json mit Nutzung panel", oldConfig?.usage === "panel", JSON.stringify(oldConfig));
    if (c.id === "c") check("(c) kein remote.json vor dem Update", !fs.existsSync(file(dir, "remote.json")), record.removedOldRemoteJson ? "0.30 hatte eins geschrieben, entfernt" : "0.30 schrieb keins");

    // 2. First start of the candidate.
    const first = await startHost(newExe, dir);
    record.newVersion = first.version;
    const status1 = await poll("remote.status", () => first.native("remote.status"), 30_000);
    await sleep(2500); // Start() raises any pending rest and tells once
    const status1b = await first.native("remote.status");
    const defaults1 = await first.native("remote.defaults", {});
    await stopHost(first);
    const config1 = readJson(file(dir, "remote.json"));
    const grants1 = readJson(file(dir, "remote-grants.json"));
    const print1 = fingerprint(dir);
    const notices1 = logLines(dir, /rights raised notice:/);
    const raised1 = logLines(dir, /rights raised: \d+/);
    record.first = { status: { devices: status1b.devices, grantsRaised: status1b.grantsRaised ?? null, usage: status1b.usage }, defaults: defaults1, remoteJson: config1, grantsJson: grants1, notices: notices1.length, raised: raised1.map((l) => l.replace(/^.*(rights raised: \d+).*$/, "$1")) };

    check(`(${c.id}) Kandidat startet`, Boolean(status1), first.version);
    check(`(${c.id}) Standardrechte neuer Geräte: alles`, isEverything(defaults1), rightsText(defaults1));
    check(`(${c.id}) remote.json grantsVersion 3, ohne defaultsChosen`, config1?.grantsVersion === 3 && !config1?.defaultsChosen, `grantsVersion ${config1?.grantsVersion}`);
    check(`(${c.id}) remote-grants.json mit Version 3 und allem`, grants1?.grantsVersion === 3 && isEverything(grants1?.deviceDefaults), rightsText(grants1?.deviceDefaults));
    check(`(${c.id}) Geräteanzahl unverändert`, status1b.devices.length === c.devices, `${status1b.devices.length}`);
    if (c.devices) check(`(${c.id}) gekoppeltes Gerät darf alles, Mitteilungen des Handys aus`, status1b.devices.every(isEverything) && noNotices(status1b.devices), status1b.devices.map(rightsText).join("; "));
    if (c.id === "a") {
      check("(a) Hinweis: grantsNotice 1 und Karte in „Handy & Tablet“", config1?.grantsNotice === 1 && status1b.grantsRaised === 1, `grantsNotice ${config1?.grantsNotice}, grantsRaised ${status1b.grantsRaised}`);
      check("(a) eine Windows-Mitteilung", notices1.length === 1, `${notices1.length}`);
    } else {
      check(`(${c.id}) kein Hinweis (keine Karte, keine Mitteilung)`, (config1?.grantsNotice ?? null) === null && (status1b.grantsRaised ?? null) === null && notices1.length === 0,
        `grantsNotice ${config1?.grantsNotice}, grantsRaised ${status1b.grantsRaised}, Mitteilungen ${notices1.length}`);
    }
    if (c.id === "b") check("(b) Nutzung bleibt Zweiter Bildschirm", config1?.usage === "panel" && status1b.usage === "panel", `${config1?.usage}/${status1b.usage}`);
    check(`(${c.id}) Anhebung genau einmal protokolliert`, raised1.length === 1, raised1.length ? record.first.raised.join(", ") : "keine");

    // 3. Second start: nothing changes.
    await sleep(1100); // a write on the second start would show in the time as well
    const second = await startHost(newExe, dir);
    await poll("remote.status", () => second.native("remote.status"), 30_000);
    await sleep(2500);
    const status2 = await second.native("remote.status");
    const defaults2 = await second.native("remote.defaults", {});
    await stopHost(second);
    const print2 = fingerprint(dir);
    const notices2 = logLines(dir, /rights raised notice:/);
    const raised2 = logLines(dir, /rights raised: \d+/);
    record.second = { status: { devices: status2.devices, grantsRaised: status2.grantsRaised ?? null }, defaults: defaults2, notices: notices2.length, raised: raised2.length, fingerprints: { before: print1, after: print2 } };
    const changed = Object.keys(print1).filter((k) => JSON.stringify(print1[k]) !== JSON.stringify(print2[k]));
    check(`(${c.id}) zweiter Start: Dateien unverändert`, changed.length === 0, changed.length ? `geändert: ${changed.join(", ")}` : "remote.json, remote-grants.json, remote-devices.bin");
    check(`(${c.id}) zweiter Start: Rechte und Hinweis wie vorher`, same(defaults2, defaults1) && same(status2.devices.map(rightsOf), status1b.devices.map(rightsOf))
      && (status2.grantsRaised ?? null) === (status1b.grantsRaised ?? null), `grantsRaised ${status2.grantsRaised ?? null}`);
    check(`(${c.id}) zweiter Start: keine zweite Mitteilung, keine zweite Anhebung`, notices2.length === notices1.length && raised2.length === raised1.length, `Mitteilungen ${notices2.length}, Anhebungen ${raised2.length}`);
  }

  for (const c of run === "30" ? [] : [{ id: "d", title: "0.35 mit einem uneingeschränkten und einem eingeschränkten Gerät" }, { id: "e", title: "0.35 mit eingeschränktem Standard, ohne Geräte" }]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `emberdeck-rights-update-${c.id}-`));
    folders.push(dir);
    const record = { dir: keep ? dir : "(entfernt)" };
    summary.cases[c.id] = record;
    console.log(`\n== (${c.id}) ${c.title}`);

    // 1. 0.35 writes its own data files.
    const old = await startHost(old35Exe, dir, c.id === "d" ? [`--remote-loopback-test=${phonePort}`] : []);
    record.oldVersion = old.version;
    const everything35 = await old.native("remote.defaults", {});
    let free = "", held = "";
    if (c.id === "d") {
      await poll("0.35 loopback listener", async () => (await old.native("remote.status")).usb?.listening, 30_000);
      free = (await pairPage(old, devices["iPhone 15"], "first pairing in 0.35")).id;
      held = (await pairPage(old, devices["iPhone 15"], "second pairing in 0.35")).id;
      const all = { tier: "launch", scopes: everything35.scopes, ...Object.fromEntries(flags2.map((flag) => [flag, true])) };
      await old.native("remote.device.set", { id: free, ...all });
      await old.native("remote.device.set", { id: held, ...all, pcActions: false, scopes: all.scopes.filter((scope) => scope !== "calendar") });
      await old.native("remote.usb", { enabled: false });
    } else await old.native("remote.defaults", { set: { ...everything35, agentApprovals: false } });
    const before = (await old.native("remote.status")).devices, defaults0 = await old.native("remote.defaults", {});
    await stopHost(old);
    const config0 = readJson(file(dir, "remote.json")), grants0 = readJson(file(dir, "remote-grants.json"));
    const of = (list, id) => list.find((d) => d.id === id);
    check(`(${c.id}) 0.35 ist die Vorversion`, /^0\.35\./.test(record.oldVersion ?? ""), record.oldVersion);
    check(`(${c.id}) 0.35-Dateien: Stand 2, kein Wort von Dateien`, config0?.grantsVersion === 2 && grants0?.grantsVersion === 2 && !JSON.stringify([config0, grants0, before]).includes('"files"'), `grantsVersion ${config0?.grantsVersion}/${grants0?.grantsVersion}`);
    if (c.id === "d") check("(d) 0.35: zwei Geräte, eins darf alles, eins fast alles", before.length === 2 && flags2.every((flag) => of(before, free)[flag] === true) && of(before, held).pcActions === false && of(before, held).scopes.length === allScopes - 1, before.map(rightsText).join("; "));

    // 2. First start of the candidate.
    const first = await startHost(newExe, dir);
    record.newVersion = first.version;
    await poll("remote.status", () => first.native("remote.status"), 30_000);
    await sleep(2500);
    const status1 = await first.native("remote.status"), defaults1 = await first.native("remote.defaults", {});
    await stopHost(first);
    const print1 = fingerprint(dir), config1 = readJson(file(dir, "remote.json")), grants1 = readJson(file(dir, "remote-grants.json"));
    record.first = { devices: status1.devices, defaults: defaults1, grantsRaised: status1.grantsRaised ?? null };
    check(`(${c.id}) Stand 3 in beiden Dateien`, config1?.grantsVersion === 3 && grants1?.grantsVersion === 3 && !config1?.defaultsChosen, `${config1?.grantsVersion}/${grants1?.grantsVersion}`);
    if (c.id === "d") {
      check("(d) uneingeschränktes Gerät: alles und Dateien", isEverything(of(status1.devices, free)), rightsText(of(status1.devices, free)));
      check("(d) eingeschränktes Gerät: genau wie vorher, keine Dateien", same(rightsOf(of(status1.devices, held)), rightsOf(of(before, held))) && of(status1.devices, held).files === false, rightsText(of(status1.devices, held)));
      check("(d) Mitteilungen des Handys: bei keinem Gerät an", status1.devices.length === 2 && noNotices(status1.devices));
      check("(d) Standard für neue Geräte: alles und Dateien, ohne Mitteilungen des Handys", isEverything(defaults1) && !("phoneNotices" in defaults1), rightsText(defaults1));
    } else check("(e) eingeschränkter Standard: genau wie vorher, keine Dateien", same(rightsOf(defaults1), rightsOf(defaults0)) && defaults1.files === false, rightsText(defaults1));
    check(`(${c.id}) niemand wird benachrichtigt`, (status1.grantsRaised ?? null) === null && (config1?.grantsNotice ?? null) === null && logLines(dir, /rights raised notice:/).length === 0);

    // 3. Second start: nothing changes. Then files are switched off for the first device; the third start leaves it so.
    await sleep(1100);
    const second = await startHost(newExe, dir);
    await poll("remote.status", () => second.native("remote.status"), 30_000);
    await sleep(2500);
    const status2 = await second.native("remote.status"), print2 = fingerprint(dir);
    const changed = Object.keys(print1).filter((k) => !same(print1[k], print2[k]));
    check(`(${c.id}) zweiter Start: Dateien und Rechte unverändert`, changed.length === 0 && same(status2.devices.map(rightsOf), status1.devices.map(rightsOf)), changed.length ? `geändert: ${changed.join(", ")}` : "");
    if (c.id === "d") await second.native("remote.device.set", { id: free, files: false });
    await stopHost(second);
    if (c.id === "d") {
      const third = await startHost(newExe, dir);
      await poll("remote.status", () => third.native("remote.status"), 30_000);
      await sleep(2500);
      const last = of((await third.native("remote.status")).devices, free);
      await stopHost(third);
      check("(d) dritter Start: abgewählte Dateien bleiben aus, alles andere an", last.files === false && flags2.every((flag) => last[flag] === true), rightsText(last));

      for (const name of ["remote.json", "remote-grants.json"]) fs.rmSync(file(dir, name));
      const fourth = await startHost(newExe, dir);
      await poll("remote.status", () => fourth.native("remote.status"), 30_000);
      await sleep(2500);
      const status4 = await fourth.native("remote.status");
      await stopHost(fourth);
      check("(d) vierter Start ohne beide Rechte-Dateien: kein Gerät bekommt etwas zurück", same(rightsOf(of(status4.devices, free)), rightsOf(last)) && same(rightsOf(of(status4.devices, held)), rightsOf(of(status1.devices, held))), status4.devices.map(rightsText).join("; "));
      check("(d) vierter Start: keine Karte, keine Mitteilung, Stand wieder 3", (status4.grantsRaised ?? null) === null && logLines(dir, /rights raised notice:/).length === 0 && readJson(file(dir, "remote-grants.json"))?.grantsVersion === 3);
    }
  }
} catch (e) {
  check("Ablauf", false, e instanceof Error ? e.message : String(e));
} finally {
  if (!keep) for (const dir of folders) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* reported below */ } }
  const failed = results.filter((l) => l.startsWith("FAIL")).length;
  console.log(`\n${results.length - failed} bestanden, ${failed} fehlgeschlagen${run ? ` (nur Lauf ${run})` : ""}`);
  summary.results = results;
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(summary, null, 2));
  exitCode = failed ? 1 : 0;
}
process.exit(exitCode);

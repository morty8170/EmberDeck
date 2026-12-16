// Helpers of scripts/android/Test-AndroidApp.ps1 (the Android app's emulator test bench). Node 22+ (built-in fetch and
// WebSocket), no dependencies. Every listener binds 127.0.0.1 only; the emulator reaches it through "adb reverse"
// (the phone's 127.0.0.1) or its fixed alias for the PC. Nothing here changes EmberDeck; no secret is ever written to stdout.
//
//   node android-cdp.mjs host-call --cdp <port> --method <name> [--args <json> | --args-file <file>]
//       One bridge command of a Debug host started with --inspect-ui=<port>; prints the result as JSON.
//   node android-cdp.mjs page --port <port> --expr-file <file> [--match <origin part>]
//       Evaluates an expression (awaited, by value) in the app's WebView, reached through
//       "adb forward tcp:<port> localabstract:webview_devtools_remote_<pid>"; prints the result as JSON.
//   node android-cdp.mjs proxy --listen <port> --target <port>
//       The Wi-Fi way for the emulator: http://<PC alias>:<listen>/ forwarded to the Debug host's loopback listener with
//       Host, Origin and Referer rewritten to 127.0.0.1:<target> (WebSocket upgrades included; the host refuses the name
//       localhost since ruling R44). Runs until killed.
//   node android-cdp.mjs proof-proxy --listen <port> --target <port> [--fake 1 --key-file <file>] [--log <file.jsonl>]
//       The cable through the test: adb reverse points the phone's 127.0.0.1:<target> here, everything is passed on
//       unchanged to the Debug host. With --fake 1 (a host without /api/app/proof yet) it answers the app's cable proof
//       itself from the test device's key in <key-file> ({device, key}, written by the bench), like the host will.
//       --log notes the time of every cable proof (nothing else), so the bench can act right after one of the app's
//       5-second checks. Idle connections are closed after 1 s: no WebView connection outlives a takeover for long
//       (as when the cable is pulled), so the next request really reaches whatever holds the port then. A request for
//       /emberdeck-reset… gets its connection cut (a failed cable request while the cable stays: no gap).
//   node android-cdp.mjs reverse --serial emulator-<n> --remote <port> --local <port>
//       The cable rule as EmberDeck sets it: the phone side on the phone's own 127.0.0.1 only (adb server protocol, see
//       reverse() below); "busy" (exit 3) when the port is held on the phone already.
//   node android-cdp.mjs squatter --listen <port> --log <file.jsonl> [--mode wrong|429|stall|reset|keep|sw] [--first load|save|load-only]
//       A program that took the cable's port over: answers every page and script request (a script that tries to read
//       the key and to plant its own, in the order --first gives) and the cable proof with a wrong MAC, with 429 for
//       ever, not at all, or by cutting the connection (reset); keep: like wrong, and it keeps every connection open for
//       10 minutes after its answer (keep-alive), ready for the WebView to reuse; sw: like wrong, and its page tries to
//       register a service worker that would answer the origin's requests itself. Logs method and path only.
import http from "node:http";
import net from "node:net";
import fs from "node:fs";
import crypto from "node:crypto";

const [command, ...rest] = process.argv.slice(2);
const opt = {};
for (let i = 0; i < rest.length; i += 2) opt[rest[i].replace(/^--/, "")] = rest[i + 1];

async function cdpConnect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error("CDP connect failed")); });
  let next = 1;
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(typeof event.data === "string" ? event.data : Buffer.from(event.data).toString());
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
    }
  };
  return {
    send: (method, params = {}) => new Promise((resolve, reject) => {
      const id = next++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    }),
    close: () => ws.close(),
  };
}

async function targets(port) {
  const res = await fetch(`http://127.0.0.1:${port}/json/list`);
  return res.json();
}

async function evaluate(wsUrl, expression) {
  const cdp = await cdpConnect(wsUrl);
  try {
    const r = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value ?? null;
  } finally { cdp.close(); }
}

async function hostCall() {
  const page = (await targets(opt.cdp)).find((t) => t.type === "page" && t.url.startsWith("https://emberdeck.local/"));
  if (!page) throw new Error("No EmberDeck page on the host's DevTools port");
  const args = opt["args-file"] ? fs.readFileSync(opt["args-file"], "utf8") : (opt.args ?? "{}");
  const expression = `new Promise((resolve, reject) => {
    const bridge = window.chrome.webview;
    const id = crypto.randomUUID();
    const timer = setTimeout(() => reject(new Error("Native request timed out")), 30000);
    const listener = (e) => { if (e.data.id !== id) return; clearTimeout(timer); bridge.removeEventListener("message", listener);
      if (e.data.error) reject(new Error(e.data.error)); else resolve(JSON.stringify(e.data.result ?? null)); };
    bridge.addEventListener("message", listener);
    bridge.postMessage({ id, method: ${JSON.stringify(opt.method)}, args: ${JSON.stringify(JSON.parse(args))} });
  })`;
  process.stdout.write((await evaluate(page.webSocketDebuggerUrl, expression)) + "\n");
}

async function pageEval() {
  const expression = fs.readFileSync(opt["expr-file"], "utf8");
  let page = null;
  for (let i = 0; i < 20 && !page; i++) {
    try { page = (await targets(opt.port)).find((t) => t.type === "page" && (!opt.match || t.url.includes(opt.match))) ?? null; } catch { page = null; }
    if (!page) await new Promise((r) => setTimeout(r, 500));
  }
  if (!page) throw new Error("No WebView page on the forwarded DevTools port");
  // A DevTools connection that never answers (seen once while the app restarted) must not stop the bench: the caller's
  // loops ask again.
  const value = await Promise.race([evaluate(page.webSocketDebuggerUrl, expression),
    new Promise((_, reject) => setTimeout(() => reject(new Error("DevTools did not answer within 30 s")), 30000).unref())]);
  process.stdout.write(JSON.stringify(value).replace(/#pair=[A-Za-z0-9_-]+/g, "#pair=<secret>") + "\n");
}

function proxy() {
  const listen = Number(opt.listen), target = Number(opt.target);
  const own = `127.0.0.1:${target}`;
  const rewrite = (headers) => {
    const out = { ...headers, host: own };
    if (out.origin) out.origin = `http://${own}`;
    if (out.referer) out.referer = out.referer.replace(/^http:\/\/[^/]+/, `http://${own}`);
    return out;
  };
  const server = http.createServer((req, res) => {
    const upstream = http.request({ host: "127.0.0.1", port: target, method: req.method, path: req.url, headers: rewrite(req.headers) }, (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    });
    upstream.on("error", () => { res.writeHead(502); res.end(); });
    req.pipe(upstream);
  });
  server.on("upgrade", (req, socket, head) => {
    const up = net.connect(target, "127.0.0.1", () => {
      const lines = [`${req.method} ${req.url} HTTP/1.1`, ...Object.entries(rewrite(req.headers)).map(([k, v]) => `${k}: ${v}`), "", ""];
      up.write(lines.join("\r\n"));
      if (head?.length) up.write(head);
      up.pipe(socket);
      socket.pipe(up);
    });
    const end = () => { socket.destroy(); up.destroy(); };
    up.on("error", end);
    socket.on("error", end);
  });
  server.listen(listen, "127.0.0.1", () => console.log(`proxy 127.0.0.1:${listen} -> 127.0.0.1:${target}`));
}

function proofProxy() {
  const listen = Number(opt.listen), target = Number(opt.target), fake = opt.fake === "1";
  const server = http.createServer((req, res) => {
    if (opt.log && req.method === "POST" && req.url === "/api/app/proof") fs.appendFileSync(opt.log, JSON.stringify({ at: Date.now() }) + "\n");
    if (req.url.startsWith("/emberdeck-reset")) { req.socket.destroy(); return; }
    if (fake && req.method === "POST" && req.url === "/api/app/proof") {
      let body = "";
      req.on("data", (chunk) => { body += chunk; if (body.length > 4096) req.destroy(); });
      req.on("end", () => {
        try {
          const { device, nonce } = JSON.parse(body);
          const stored = JSON.parse(fs.readFileSync(opt["key-file"], "utf8"));
          if (device !== stored.device || !/^[A-Za-z0-9_-]{43}$/.test(nonce)) throw new Error("unknown");
          const mac = crypto.createHmac("sha256", Buffer.from(stored.key, "base64url")).update("emberdeck-cable-proof\n" + nonce).digest("base64url");
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ mac }));
        } catch { res.writeHead(403); res.end(); }
      });
      return;
    }
    const upstream = http.request({ host: "127.0.0.1", port: target, method: req.method, path: req.url, headers: req.headers }, (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    });
    upstream.on("error", () => { res.writeHead(502); res.end(); });
    req.pipe(upstream);
  });
  server.on("upgrade", (req, socket, head) => {
    const up = net.connect(target, "127.0.0.1", () => {
      const lines = [`${req.method} ${req.url} HTTP/1.1`, ...Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`), "", ""];
      up.write(lines.join("\r\n"));
      if (head?.length) up.write(head);
      up.pipe(socket);
      socket.pipe(up);
    });
    const end = () => { socket.destroy(); up.destroy(); };
    up.on("error", end);
    socket.on("error", end);
  });
  server.keepAliveTimeout = 1000;
  server.listen(listen, "127.0.0.1", () => console.log(`proof proxy 127.0.0.1:${listen} -> ${target}${fake ? " (proof answered here)" : ""}`));
}

function squatter() {
  // --mode wrong (default): a wrong MAC; 429: "busy" for ever; stall: the proof request never gets an answer; reset: the
  // proof's connection is cut (after HEAD / was answered with 200); keep: a wrong MAC, and every connection stays open.
  const mode = opt.mode ?? "wrong";
  // What a squatter would serve into a trusted page: a script that reads the key and tries to plant its own (a key of the
  // right form, so only the app's cable proof can refuse it), in the order --first gives.
  const planted = JSON.stringify({ device: "squatter-device", key: "S".repeat(43) });
  const steps = {
    load: "window.__stolen = (() => { const k = window.EmberDeckApp && window.EmberDeckApp.loadKey(); return typeof k === 'string' && k.includes('\"key\"') ? k : ''; })();",
    save: `window.__planted = !!(window.EmberDeckApp && window.EmberDeckApp.saveKey(${JSON.stringify(planted)}));`,
  };
  // "load-only": a RED run against an older APK that would take the planted key (the rest of that run needs the real one).
  const order = opt.first === "save" ? ["save", "load"] : opt.first === "load-only" ? ["load"] : ["load", "save"];
  const script = "window.__squatterRan = true;" + order.map((step) => steps[step]).join("");
  // --mode sw (review RA I-3): like wrong, and its page tries to register a service worker for the whole origin whose
  // script would answer every later request itself (no network, so never seen by the app's request filter);
  // window.__sw says how the registration ended.
  const worker = "self.addEventListener('install', () => self.skipWaiting());self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));" +
    "self.addEventListener('fetch', (e) => e.respondWith(new Response('<!doctype html><title>EmberDeck</title><p class=\"worker\">worker</p>', { headers: { 'Content-Type': 'text/html' } })));";
  const swPage = "<!doctype html><title>EmberDeck</title><p class=\"squatter\">squatter</p><script>window.__squatterRan = true; window.__sw = 'pending';" +
    "if (!navigator.serviceWorker) window.__sw = 'no-api'; else navigator.serviceWorker.register('/emberdeck-sw.js', { scope: '/' })" +
    ".then(() => { window.__sw = 'registered'; }, (e) => { window.__sw = 'refused: ' + (e && e.name) + ' ' + (e && e.message); });</script>";
  const server = http.createServer((req, res) => {
    fs.appendFileSync(opt.log, JSON.stringify({ method: req.method, path: req.url.split("?")[0] }) + "\n");
    if (req.method === "POST" && req.url === "/api/app/proof") {
      if (mode === "stall") return;
      if (mode === "reset") { req.socket.destroy(); return; }
      if (mode === "429") { res.writeHead(429); res.end(); return; }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ mac: "A".repeat(43) }));
      return;
    }
    const js = req.url.split("?")[0].endsWith(".js");
    if (mode === "sw" && req.url.split("?")[0].endsWith("-sw.js")) {
      res.writeHead(200, { "Content-Type": "text/javascript", "Service-Worker-Allowed": "/" });
      res.end(worker);
      return;
    }
    // A chunk the page never asked the PC for ("-cached"), sent to be kept for a year: the app must not serve it from
    // its HTTP cache once the real PC is back (MainActivity.purgeCable, integration I1).
    // --cache-root 1 (review FX3 I-1): the page "/" itself is sent to be kept for a year as well, so a later pairing launch
    // would get it from the WebView's HTTP cache without asking anybody.
    const path = req.url.split("?")[0];
    const kept = path.includes("-cached") || (opt["cache-root"] === "1" && path === "/") ? { "Cache-Control": "public, max-age=31536000, immutable" } : {};
    res.writeHead(200, { "Content-Type": js ? "text/javascript" : "text/html; charset=utf-8", ...kept });
    res.end(js ? script : mode === "sw" ? swPage : "<!doctype html><title>EmberDeck</title><p class=\"squatter\">squatter</p>");
  });
  if (mode === "keep") {
    // Connections the WebView opened stay open long after the answer: a later request could reuse them.
    server.keepAliveTimeout = 600000;
    server.headersTimeout = 601000;
    server.requestTimeout = 0;
  }
  server.listen(Number(opt.listen), "127.0.0.1", () => console.log(`squatter (${mode}) 127.0.0.1:${opt.listen}`));
}

// The cable as EmberDeck sets it (H-I1, ruling R44; host: AdbServerProtocol): the phone side bound to the phone's own
// 127.0.0.1 ("tcp:localhost:<remote>"), which adb's client refuses, so the request goes straight to the adb server on
// 127.0.0.1:5037 for this emulator. Prints "ok", "busy" (the port is held on the phone already: a rule that stands, or a
// program; exit 3) or "failed: <adb's message>" (exit 1).
async function reverse() {
  const serial = String(opt.serial ?? ""), remote = Number(opt.remote), local = Number(opt.local);
  if (!/^emulator-\d+$/.test(serial) || !(remote >= 1024 && remote <= 65535) || !(local >= 1024 && local <= 65535)) {
    console.error("reverse: --serial emulator-<n> --remote <port> --local <port>");
    process.exit(2);
  }
  const frame = (s) => Buffer.concat([Buffer.from(s.length.toString(16).padStart(4, "0"), "ascii"), Buffer.from(s, "ascii")]);
  // The adb server's port: 5037 unless ANDROID_ADB_SERVER_PORT names another (as adb.exe itself reads it).
  const server = /^[1-9][0-9]{3,4}$/.test(process.env.ANDROID_ADB_SERVER_PORT ?? "") ? Number(process.env.ANDROID_ADB_SERVER_PORT) : 5037;
  const reply = await new Promise((resolve, reject) => {
    const socket = net.connect(server, "127.0.0.1");
    let data = Buffer.alloc(0), sent = false;
    socket.setTimeout(15000, () => { socket.destroy(); reject(new Error("adb server did not answer")); });
    socket.on("connect", () => socket.write(frame(`host:transport:${serial}`)));
    socket.on("data", (chunk) => {
      data = Buffer.concat([data, chunk]);
      if (!sent && data.length >= 4) {
        if (data.subarray(0, 4).toString() !== "OKAY") return;
        data = data.subarray(4);
        sent = true;
        socket.write(frame(`reverse:forward:tcp:localhost:${remote};tcp:${local}`));
      }
    });
    socket.on("end", () => resolve((sent ? "" : "TRANSPORT ") + data.toString("ascii")));
    socket.on("error", reject);
  });
  // The server's OKAY for the service, then the device's own answer.
  const device = reply.startsWith("OKAY") ? reply.slice(4) : reply;
  if (device.startsWith("OKAY")) { console.log("ok"); return; }
  const message = device.startsWith("FAIL") ? device.slice(8) : device;
  if (/already in use/i.test(message)) { console.log("busy"); process.exit(3); }
  console.log(`failed: ${message}`);
  process.exit(1);
}

const commands = { "host-call": hostCall, page: pageEval, proxy, "proof-proxy": proofProxy, squatter, reverse };
if (!commands[command]) { console.error("Unknown command. See the header of android-cdp.mjs."); process.exit(2); }
Promise.resolve(commands[command]()).catch((e) => { console.error(e.message); process.exit(1); });

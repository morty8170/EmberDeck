// Helpers of scripts/android/Test-AndroidApp.ps1 (the Android app's emulator test bench). Node 22+ (built-in fetch and
// WebSocket), no dependencies. Every listener binds 127.0.0.1 only; the emulator reaches it through "adb reverse"
// (localhost) or its fixed alias for the PC. Nothing here changes EmberDeck; no secret is ever written to stdout.
//
//   node android-cdp.mjs host-call --cdp <port> --method <name> [--args <json> | --args-file <file>]
//       One bridge command of a Debug host started with --inspect-ui=<port>; prints the result as JSON.
//   node android-cdp.mjs page --port <port> --expr-file <file> [--match <origin part>]
//       Evaluates an expression (awaited, by value) in the app's WebView, reached through
//       "adb forward tcp:<port> localabstract:webview_devtools_remote_<pid>"; prints the result as JSON.
//   node android-cdp.mjs proxy --listen <port> --target <port>
//       The Wi-Fi way for the emulator: http://<PC alias>:<listen>/ forwarded to the Debug host's loopback listener with
//       Host, Origin and Referer rewritten to localhost:<target> (WebSocket upgrades included). Runs until killed.
import http from "node:http";
import net from "node:net";
import fs from "node:fs";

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
  const value = await evaluate(page.webSocketDebuggerUrl, expression);
  process.stdout.write(JSON.stringify(value).replace(/#pair=[A-Za-z0-9_-]+/g, "#pair=<secret>") + "\n");
}

function proxy() {
  const listen = Number(opt.listen), target = Number(opt.target);
  const own = `localhost:${target}`;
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

const commands = { "host-call": hostCall, page: pageEval, proxy };
if (!commands[command]) { console.error("Unknown command. See the header of android-cdp.mjs."); process.exit(2); }
Promise.resolve(commands[command]()).catch((e) => { console.error(e.message); process.exit(1); });

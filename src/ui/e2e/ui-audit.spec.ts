import { test, chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs/promises";
import { defaultProfile } from "../src/profile";

// UI audit: screenshots of every view, pop-up and settings area at 800x480, 1024x600 and 1280x800 plus
// measurements (touch targets < 44 px, text < 12 px, content outside its card). Opt-in, takes about 2 minutes:
//   $env:EMBERDECK_AUDIT=1; npx playwright test e2e/ui-audit.spec.ts
test("full ui audit", async () => {
  test.skip(!process.env.EMBERDECK_AUDIT, "Opt-in: set EMBERDECK_AUDIT=1");
  test.setTimeout(900_000); const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const dist = path.resolve("dist");
    await page.route("https://emberdeck.local/**", route => {
      const requestPath = new URL(route.request().url()).pathname;
      const file = path.resolve(dist, "." + (requestPath === "/" ? "/index.html" : requestPath));
      if (!file.startsWith(dist + path.sep)) return route.abort();
      return route.fulfill({ path: file });
    });
    const profile = defaultProfile();
    profile.settings.autoMode = false;
    const reviewCover = await fs.readFile(path.resolve("../../artifacts/review-album.jpg")).then(b => "data:image/jpeg;base64,"+b.toString("base64")).catch(() => undefined);
    const reviewGame = await fs.readFile(path.resolve("../../artifacts/review-game.webp")).then(b => "data:image/webp;base64,"+b.toString("base64")).catch(() => undefined);
    const snapshot = {
      game:{id:"test-game",title:"Skyline Drift · Testdaten",source:"Epic Games",process:"fixture-game",artwork:reviewGame},
      discord:{ready:true,user:{id:"100",username:"Testkonto"},voice:{id:"200",name:"Gaming Lounge · Testdaten",voice_states:[{user:{id:"100",username:"Du"},nick:"Du"},{user:{id:"101",username:"Mitspieler"},nick:"Mitspieler"}]},audio:{mute:false,deaf:false}},      sensors: [
        {id:"windows/cpu/load", name:"CPU gesamt", group:"CPU", kind:"Load", unit:"%", value:34},
        {id:"/gpu-amd/0/load/0", name:"GPU Core", group:"AMD Radeon · Testdaten", kind:"Load", unit:"%", value:41},
        {id:"windows/ram/load", name:"RAM belegt", group:"RAM", kind:"Load", unit:"%", value:56},
        {id:"/intelcpu/0/temperature/16", name:"CPU Package", group:"CPU", kind:"Temperature", unit:"°C", value:52},
      ],
      audio: {devices:[{id:"fixture-output", name:"Testausgabe", flow:"Render", volume:.72, mute:false, active:true},{id:"fixture-mic",name:"Testmikrofon",flow:"Capture",volume:.8,mute:false,active:true}],sessions:[]},
      media: {available:true,source:"Testdaten",title:"Midnight City · Testdaten",artist:"M83",cover:reviewCover,playing:true,position:154,duration:243,controls:{play:true,previous:true,next:true,shuffle:true,repeat:true,seek:true}},
      monitors:[{id:"fixture-monitor",deviceName:"Testmonitor",primary:true,x:0,y:0,width:1280,height:720}],
      oledActive:false,haStatus:"Nicht eingerichtet",
      codex:{status:"Verbunden · Testdaten",limits:{rateLimits:{primary:{usedPercent:72,windowDurationMins:300,resetsAt:Math.floor(Date.now()/1000)+3600},secondary:{usedPercent:16,windowDurationMins:10080,resetsAt:Math.floor(Date.now()/1000)+400000}}},sessions:[{id:"fixture-task",owned:true,status:"running",title:"Medienansicht überarbeiten",cwd:"C:/Projekte/EmberDeck",step:"fileChange",output:"Die neue Medienansicht zeigt das Albumcover groß.\n\nTouchbedienung und Regler werden geprüft."}]},
      claude:{status:"Verbunden · Testdaten",limits:{rateLimits:{primary:{usedPercent:93,windowDurationMins:300,resetsAt:Math.floor(Date.now()/1000)+7200},secondary:{usedPercent:41,windowDurationMins:10080,resetsAt:Math.floor(Date.now()/1000)+200000}}},sessions:[{id:"fixture-claude",owned:false,status:"completed",title:"Ansichten prüfen",cwd:"C:/Projekte/EmberDeck",output:"Alle Ansichten sind vorbereitet.\n\nDie nächste Aufgabe kann beginnen."}]},
    };
    await page.addInitScript(({profile,snapshot}) => {
      const saved=localStorage.getItem("fixture-profile");if(saved)Object.assign(profile,JSON.parse(saved));
      let notifications=[{id:"n1",source:"Hardware",title:"Testmeldung eins",message:"Eintrag löschen",priority:"normal",time:new Date().toISOString(),read:false},
        {id:"n2",source:"Claude Code",title:"Testmeldung zwei",message:"Verlauf prüfen",priority:"normal",time:new Date().toISOString(),read:false}];
      const listeners: ((event: {data: unknown}) => void)[] = [];
      const calls: {method:string;args:Record<string,unknown>}[] = [];
      Object.assign(window, {fixtureCalls:calls,fixtureSnapshot:snapshot});
      const webview = {
        addEventListener: (_:string,fn:(event:{data:unknown})=>void) => listeners.push(fn),
        removeEventListener: (_:string,fn:(event:{data:unknown})=>void) => {const i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1);},
        postMessage: (request:{id:string;method:string;args:Record<string,unknown>}) => {
          calls.push(request);
          if(request.method==="profile.save"){Object.assign(profile,structuredClone(request.args));localStorage.setItem("fixture-profile",JSON.stringify(profile));}
          if(request.method==="oled.toggle")snapshot.oledActive=!snapshot.oledActive;
          if(request.method==="audio.set"&&typeof request.args.volume==="number")snapshot.audio.devices[0].volume=request.args.volume;
          if(request.method==="notifications.delete"){
            notifications = request.args.id ? notifications.filter(n=>n.id!==request.args.id) : [];
            queueMicrotask(()=>listeners.slice().forEach(fn=>fn({data:{event:"notifications",data:notifications}})));
          }
          const places=[{id:2950159,name:"Berlin",admin1:"Berlin",country:"Deutschland",latitude:52.52,longitude:13.405}];
          const discordResult=request.args.action==="servers"?{guilds:[{id:"300",name:"Testserver"}]}:request.args.action==="channels"?{channels:[{id:"201",name:"Zweiter Sprachkanal",type:2}]}:true;
          const result = request.method === "init" ? {profile,snapshot,requests:[],notifications,version:"test-fixture"}
            : request.method === "weather.search" ? places : request.method === "discord.action" ? discordResult
            : request.method === "discord.windows" ? [] : request.method === "settings.read" ? {autostartEnabled:false} : true;
          queueMicrotask(() => listeners.slice().forEach(fn=>fn({data:{id:request.id,result}})));
        },
      };
      Object.assign(window, {chrome:{webview},fixtureProfile:profile});
      setInterval(()=>listeners.slice().forEach(fn=>fn({data:{event:"snapshot",data:structuredClone(snapshot)}})),2100);
    }, {profile,snapshot});
    await page.goto("https://emberdeck.local/");
    const dir = path.resolve("../../artifacts/audit"); await fs.mkdir(dir, { recursive: true });
    const report: Record<string, unknown> = {};
    const audit = async (name: string) => {
      await page.waitForTimeout(350);
      await page.screenshot({ path: `${dir}/${name}.png` });
      report[name] = await page.evaluate(() => {
        const visible = (el: Element) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
        const label = (el: Element) => (el.getAttribute("aria-label") || (el as HTMLElement).innerText || (el as HTMLInputElement).placeholder || el.className.toString()).trim().replace(/\s+/g, " ").slice(0, 40);
        const scope = document.querySelector(".dialog-backdrop .dialog") ?? document;
        const small = [...scope.querySelectorAll("button, a, input, select, textarea, [role=button], [role=switch], [role=option], summary")]
          .filter(visible).filter(el => { const r = el.getBoundingClientRect(); const t = (el as HTMLInputElement).type;
            return t === "range" ? r.height < 30 : Math.min(r.width, r.height) < 44; })
          .map(el => { const r = el.getBoundingClientRect(); return `${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}`; });
        const tiny = new Set<string>();
        for (const el of scope.querySelectorAll("*")) {
          if (!visible(el) || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim())) continue;
          const size = parseFloat(getComputedStyle(el).fontSize); if (size < 12) tiny.add(`${Math.round(size * 10) / 10}px "${(el as HTMLElement).innerText.trim().slice(0, 30)}"`);
        }
        const clipped: string[] = [];
        for (const card of document.querySelectorAll(".grid-stack-item .widget")) {
          const r = card.getBoundingClientRect();
          for (const el of card.querySelectorAll("strong, span, small, button, p, h2, h3, h4, img, svg")) {
            if (!visible(el)) continue; const q = el.getBoundingClientRect();
            if (q.bottom > r.bottom + 1 || q.right > r.right + 1) { clipped.push(`${card.closest(".grid-stack-item")?.getAttribute("data-widget-kind")}: ${label(el)}`); }
          }
        }
        const textCut = [...scope.querySelectorAll("strong, span, small, p, h2, h3, h4, label")].filter(visible).filter(el => { const h = el as HTMLElement; return h.scrollWidth > h.clientWidth + 2 && getComputedStyle(h).overflow !== "visible" && getComputedStyle(h).textOverflow === "ellipsis"; }).map(el => label(el)).slice(0, 12);
        return { small: [...new Set(small)].slice(0, 40), smallCount: small.length, tiny: [...tiny].slice(0, 25), tinyCount: tiny.size, clipped: [...new Set(clipped)].slice(0, 25), ellipsized: textCut, hScroll: document.documentElement.scrollWidth > innerWidth + 1 };
      });
    };
    const click = async (name: string | RegExp, scope = page) => { await scope.getByRole("button", { name, exact: typeof name === "string" }).first().click(); await page.waitForTimeout(300); };
    const close = async () => { const c = page.getByRole("button", { name: "Schließen", exact: true }); if (await c.count()) { await c.last().click(); } else await page.keyboard.press("Escape"); await page.waitForTimeout(300); };
    for (const [vw, vh] of [[800, 480], [1024, 600], [1280, 800]]) {
      const v = `${vw}x${vh}`;
      await page.setViewportSize({ width: vw, height: vh }); await page.reload(); await page.waitForSelector(".widget"); await page.waitForTimeout(600);
      for (const view of ["Start", "Gaming", "Development", "Medien", "Discord Stream", "Standby"]) {
        await click("Ansichten"); if (view === "Start") await audit(`${v}-00-ansichten-dialog`);
        await page.getByRole("dialog").getByRole("button", { name: view, exact: true }).click(); await page.waitForTimeout(500);
        await audit(`${v}-view-${view.replace(/\s/g, "")}`);
      }
      await click("Ansichten"); await page.getByRole("dialog").getByRole("button", { name: "Start", exact: true }).click(); await page.waitForTimeout(300);
      for (const [dock, name] of [["Mixer", "mixer"], ["KI-Center", "ki-codex"], ["Meldungen", "meldungen"]]) {
        await click(dock); await audit(`${v}-dlg-${name}`);
        if (name === "ki-codex") { await page.getByRole("dialog").getByRole("button", { name: "Claude", exact: true }).click(); await audit(`${v}-dlg-ki-claude`); }
        await close();
      }
      for (const [opener, name] of [["Medien öffnen", "medien"], ["Discord-Fenster öffnen", "discord"]]) {
        const b = page.getByRole("button", { name: opener }); if (await b.count()) { await b.first().click(); await audit(`${v}-dlg-${name}`); await close(); }
      }
      const alle = page.locator(".shortcut-all"); if (await alle.count()) { await alle.first().click(); await audit(`${v}-dlg-alle-shortcuts`); await close(); }
      await click("Einstellungen");
      const compact = await page.locator(".settings-tiles").count() > 0;
      if (compact) await audit(`${v}-set-00-uebersicht`);
      for (const tab of ["Darstellung", "Hintergründe", "Menüleiste", "Anzeige & Geräte", "Handy & Tablet", "Seiten & Profile", "Shortcuts", "Wetter", "Automatische Modi", "Integrationen", "Home Assistant", "Mitteilungen", "Hilfe & Info"]) {
        if (compact) await page.locator(".settings-tile", { hasText: tab }).first().click(); else await page.locator(".settings-tabs button", { hasText: tab }).first().click();
        await page.waitForTimeout(250);
        const key = tab.replace(/[^A-Za-zÄÖÜäöü]/g, "");
        const scroller = page.locator(".dialog-content");
        await scroller.evaluate(e => e.scrollTo(0, 0)); await audit(`${v}-set-${key}`);
        const more = await scroller.evaluate(e => e.scrollHeight > e.clientHeight + 40);
        if (more) { await scroller.evaluate(e => e.scrollTo(0, e.scrollHeight)); await audit(`${v}-set-${key}-unten`); }
        if (compact) { await page.getByRole("button", { name: "Zurück", exact: true }).click(); await page.waitForTimeout(150); }
      }
      await click("Layout anpassen"); await audit(`${v}-edit`);
      await click("Widget"); await audit(`${v}-edit-bibliothek`); await close();
      const gear = page.getByRole("button", { name: /konfigurieren$/ }); if (await gear.count()) { await gear.first().click(); await audit(`${v}-edit-widgeteinstellung`); await close(); }
      await click("Fertig");
    }
    await fs.writeFile(`${dir}/report.json`, JSON.stringify(report, null, 1));
  } finally { await browser.close(); }
});
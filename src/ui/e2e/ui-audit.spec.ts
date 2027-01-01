import { test, chromium, expect } from "@playwright/test";
import path from "node:path";
import fs from "node:fs/promises";
import { availablePacks } from "../src/themePacks";
import { defaultProfile } from "../src/profile";
import { shellIssues } from "../showcase/shellChecks";
import { demoBundle } from "../showcase/demo-data";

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
    const design = process.env.EMBERDECK_AUDIT_STYLE === "glass" ? "glass" : "classic";
    profile.settings.interfaceDesign = design;
    profile.settings.autoMode = false;
    const reviewCover = await fs.readFile(path.resolve("../../artifacts/review-album.jpg")).then(b => "data:image/jpeg;base64,"+b.toString("base64")).catch(() => undefined);
    const reviewGame = await fs.readFile(path.resolve("../../artifacts/review-game.webp")).then(b => "data:image/webp;base64,"+b.toString("base64")).catch(() => undefined);
    const demo = demoBundle();
    const snapshot = {
      game:{id:"test-game",title:"Skyline Drift · Testdaten",source:"Epic Games",process:"fixture-game",artwork:reviewGame ?? demo.gamingSnapshot.game?.artwork},
      discord:{ready:true,user:{id:"100",username:"Testkonto"},voice:{id:"200",name:"Gaming Lounge · Testdaten",voice_states:[{user:{id:"100",username:"Du"},nick:"Du"},{user:{id:"101",username:"Mitspieler"},nick:"Mitspieler"}]},audio:{mute:false,deaf:false}},      sensors: [
        {id:"windows/cpu/load", name:"CPU gesamt", group:"CPU", kind:"Load", unit:"%", value:34},
        {id:"/gpu-amd/0/load/0", name:"GPU Core", group:"AMD Radeon · Testdaten", kind:"Load", unit:"%", value:41},
        {id:"windows/ram/load", name:"RAM belegt", group:"RAM", kind:"Load", unit:"%", value:56},
        {id:"/intelcpu/0/temperature/16", name:"CPU Package", group:"CPU", kind:"Temperature", unit:"°C", value:52},
      ],
      audio: {devices:[{id:"fixture-output", name:"Testausgabe", flow:"Render", volume:.72, mute:false, active:true},{id:"fixture-mic",name:"Testmikrofon",flow:"Capture",volume:.8,mute:false,active:true}],sessions:[]},
      media: {available:true,source:"Testdaten",title:"Midnight City · Testdaten",artist:"M83",cover:reviewCover ?? demo.snapshot.media?.cover,playing:true,position:154,duration:243,controls:{play:true,previous:true,next:true,shuffle:true,repeat:true,seek:true}},
      monitors:[{id:"fixture-monitor",deviceName:"Testmonitor",primary:true,x:0,y:0,width:1280,height:720}],
      oledActive:false,haStatus:"Nicht eingerichtet",
      codex:{status:"Verbunden · Testdaten",limits:{rateLimits:{primary:{usedPercent:72,windowDurationMins:300,resetsAt:Math.floor(Date.now()/1000)+3600},secondary:{usedPercent:16,windowDurationMins:10080,resetsAt:Math.floor(Date.now()/1000)+400000}}},sessions:[{id:"fixture-task",owned:true,status:"running",title:"Medienansicht überarbeiten",cwd:"C:/Projekte/EmberDeck",step:"fileChange",output:"Die neue Medienansicht zeigt das Albumcover groß.\n\nTouchbedienung und Regler werden geprüft."}]},
      claude:{status:"Verbunden · Testdaten",limits:{rateLimits:{primary:{usedPercent:93,windowDurationMins:300,resetsAt:Math.floor(Date.now()/1000)+7200},secondary:{usedPercent:41,windowDurationMins:10080,resetsAt:Math.floor(Date.now()/1000)+200000}}},sessions:[{id:"fixture-claude",owned:false,status:"completed",title:"Ansichten prüfen",cwd:"C:/Projekte/EmberDeck",output:"Alle Ansichten sind vorbereitet.\n\nDie nächste Aufgabe kann beginnen."}]},
    };
    await page.addInitScript(({profile,snapshot,remote,library,covers}) => {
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
          if(request.method==="media.control" && request.args.action==="toggle") {
            snapshot.media.playing=!snapshot.media.playing;
            queueMicrotask(()=>listeners.slice().forEach(fn=>fn({data:{event:"snapshot",data:structuredClone(snapshot)}})));
          }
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
            : request.method === "profiles.list" ? { active:"test", items:[{id:"test",name:"Testprofil"}] }
            : request.method === "games.library" ? library
            : request.method === "games.cover" ? covers[String(request.args.id)] ?? null
            : request.method === "remote.status" ? remote
            : request.method === "integrations.status" ? {github:{authenticated:false},markets:{},steam:{key:false},spotify:{connected:false,redirectUri:"http://127.0.0.1:43819/callback"},discordText:{enabled:false}}
            : request.method === "discord.windows" || request.method.endsWith(".list") ? []
            : request.method === "settings.read" ? {autostartEnabled:false} : request.method === "profile.save" ? true : null;
          queueMicrotask(() => listeners.slice().forEach(fn=>fn({data:{id:request.id,result}})));
        },
      };
      Object.assign(window, {chrome:{webview},fixtureProfile:profile});
      setInterval(()=>listeners.slice().forEach(fn=>fn({data:{event:"snapshot",data:structuredClone(snapshot)}})),2100);
    }, {profile,snapshot,remote:demo.remote,library:demo.library,covers:demo.covers});
    await page.goto("https://emberdeck.local/");
    const dir = path.resolve("../../artifacts", design === "classic" ? "audit" : "audit-glass"); await fs.mkdir(dir, { recursive: true });
    page.setDefaultTimeout(12_000);
    const report: Record<string, unknown> = {};
    const audit = async (name: string) => {
      await page.waitForTimeout(350);
      if (await page.getByText("Dieser Bereich konnte nicht angezeigt werden.", {exact:true}).isVisible()) throw new Error("Render error at " + name);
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
          const size = parseFloat(getComputedStyle(el).fontSize); if (size < 12) tiny.add(`${Math.round(size * 10) / 10}px "${((el as HTMLElement).innerText ?? el.textContent).trim().slice(0, 30)}"`);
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
      for (const view of ["Start", "Gaming", "Development", "Medien", "Discord", "Standby"]) {
        await click("Ansichten"); if (view === "Start") await audit(`${v}-00-ansichten-dialog`);
        await page.getByRole("dialog").getByRole("button", { name: view, exact: true }).click(); await page.waitForTimeout(500);
        await audit(`${v}-view-${view.replace(/\s/g, "")}`);
        if (view === "Discord") {
          // Without the chat the mixer stands beside the call; on a low screen its most important programs lie below it.
          await expect(page.locator(vw > 800 ? ".dp-mix .mixer-board" : ".dc-levels")).toBeVisible();
          await expect(page.locator(".discord-page .discord-text")).toHaveCount(0);
        }
        if (view === "Gaming") {
          // The game's picture, its line, the three parts of the PC and four keys; the number stands on the picture, above the line.
          await expect(page.locator(".gm-picture")).toBeVisible();
          await expect(page.locator(".gm-part")).toHaveCount(3);
          await expect(page.locator(".gm-key")).toHaveCount(4);
          const [number, land] = await Promise.all([page.locator(".gm-mega").boundingBox(), page.locator(".gm-land").boundingBox()]);
          expect(number!.y + number!.height).toBeLessThanOrEqual(land!.y + land!.height * .5);
        }
        if (view === "Medien") {
          const cover = page.locator(".disc-cover img");
          await expect(cover).toBeVisible();
          const size = () => cover.evaluate(e => [e.clientWidth, e.clientHeight]);
          const playing = await size();
          expect(playing[0]).toBeGreaterThan(0);
          await page.locator(".mp-play").click();
          await expect(page.locator(".mp-play")).toHaveAccessibleName("Abspielen");
          await page.waitForTimeout(500);
          expect(await size()).toEqual(playing);
          await audit(`${v}-view-Medien-Pause`);
          await page.locator(".mp-play").click();
          await expect(page.locator(".mp-play")).toHaveAccessibleName("Pause");
        }
      }
      await click("Ansichten"); await page.getByRole("dialog").getByRole("button", { name: "Start", exact: true }).click(); await page.waitForTimeout(300);
      for (const [dock, name] of [["Mixer", "mixer"], ["KI-Center", "ki-codex"], ["Meldungen", "meldungen"]]) {
        await click(dock); await audit(`${v}-dlg-${name}`);
        if (name === "ki-codex") {
          // Claude Code's own page; on a narrow window the list with both agents is a page of its own.
          const list = page.locator(".ki-to-list");
          if (await list.isVisible()) { await list.click(); await audit(`${v}-dlg-ki-liste`); }
          await page.locator(".ki-agent").nth(1).click(); await audit(`${v}-dlg-ki-claude`);
        }
        await close();
      }
      for (const [opener, name] of [["Medien öffnen", "medien"], ["Discord-Fenster öffnen", "discord"]]) {
        const b = page.getByRole("button", { name: opener }); if (await b.count()) { await b.first().click(); await audit(`${v}-dlg-${name}`); await close(); }
      }
      const alle = page.locator(".shortcut-all"); if (await alle.count()) { await alle.first().click(); await audit(`${v}-dlg-alle-shortcuts`); await close(); }
      await click("Einstellungen");
      const compact = await page.locator(".settings-tiles").count() > 0;
      if (compact) await audit(`${v}-set-00-uebersicht`);
      const groups = {
        "Aussehen": ["Themes", "Darstellung", "Hintergründe"],
        "Dashboard": ["Seiten & Profile", "Feste Seiten", "Menüleiste", "Shortcuts"],
        "System": ["Anzeige & Geräte", "Handy & Tablet", "Tastenkürzel", "Automatische Modi"],
        "Verbindungen": ["Integrationen", "KI-Agenten", "Home Assistant", "Wetter", "Meldungen"],
        "Hilfe & Sicherheit": ["Sicherheit & Kompatibilität", "Problem melden", "Hilfe & Info"],
      };
      for (const [group, tabs] of Object.entries(groups)) for (const tab of tabs) {
        if (!compact && tab === tabs[0]) await page.locator(".u-groups").getByRole("button",{name:group,exact:true}).click();
        await page.locator(compact ? ".settings-overview" : ".u-sections").getByRole("button",{name:tab,exact:true}).click();
        await page.waitForTimeout(250);
        const key = tab.replace(/[^A-Za-zÄÖÜäöü]/g, "");
        const scroller = page.locator(compact ? ".dialog-content" : ".settings-pane");
        await scroller.evaluate(e => e.scrollTo(0, 0)); await audit(`${v}-set-${key}`);
        const collisions = await scroller.evaluate(root => {
          const rows = [...root.querySelectorAll(".toggle-row")].filter(el => el.getClientRects().length);
          const overlaps = (a: Element, b: Element) => {
            const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
            return Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1 &&
              Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1;
          };
          return rows.filter((row, i) => {
            const title = row.querySelector("strong"), help = row.querySelector("small");
            return (title && help && !title.contains(help) && overlaps(title, help)) ||
              rows.slice(i + 1).some(next => next.parentElement === row.parentElement && overlaps(row, next));
          }).map(row => row.textContent?.slice(0, 60));
        });
        expect(collisions, v + " / " + tab).toEqual([]);
        const more = await scroller.evaluate(e => e.scrollHeight > e.clientHeight + 40);
        if (more) { await scroller.evaluate(e => e.scrollTo(0, e.scrollHeight)); await audit(`${v}-set-${key}-unten`); }
        if (compact) { await page.getByRole("button", { name: "Zurück", exact: true }).click(); await page.waitForTimeout(150); }
      }
      await click("Layout anpassen"); await audit(`${v}-edit`);
      await page.locator(".catalog-remove").first().click();
      await audit(`${v}-edit-confirm`);
      await page.getByRole("button", { name: "Abbrechen", exact: true }).click();
      await click("Widget hinzufügen"); await page.locator(".catalog-card").first().waitFor(); await audit(`${v}-edit-bibliothek`); await close();
      const gear = page.getByRole("button", { name: /einstellen$/ }); if (await gear.count()) { await gear.first().click(); await audit(`${v}-edit-widgeteinstellung`); await close(); }
      await click("Fertig");
    }
    await page.setViewportSize({width:1280, height:760});
    // (The ones the gallery shows today: "Weihnachtsabend" from 1 December to 6 January only.)
    const packs = availablePacks();
    for (const [place, { id }] of packs.entries()) for (const [index, scheme] of ["light", "dark"].entries()) {
      await click("Einstellungen");
      await page.locator(".u-groups").getByRole("button", {name:"Aussehen",exact:true}).click();
      await page.locator(".u-sections").getByRole("button", {name:"Themes",exact:true}).click();
      const card = page.locator(".style-card").nth(place);
      const choice = card.locator(".style-schemes button").nth(index);
      await choice.click();
      await expect(choice).toHaveAttribute("aria-pressed", "true");
      const app = page.locator(".app").first();
      await expect(app).toHaveAttribute("data-style", id);
      await expect(app).toHaveAttribute("data-scheme", scheme);
      await expect(page.locator(".style-badge")).toHaveCount(1);
      const badge = card.locator(".style-preview .style-badge");
      const offsets = () => badge.evaluate(node => {
        const r = node.getBoundingClientRect(), box = node.parentElement!.getBoundingClientRect();
        return [r.top - box.top, box.right - r.right].map(x => Math.round(x));
      });
      expect(await offsets()).toEqual([8, 8]);
      await card.locator(".style-main").hover();
      await card.locator(".style-main").focus();
      expect(await offsets()).toEqual([8, 8]);
      expect(await page.evaluate(shellIssues, ".style-card.selected .style-preview"), id + "/" + scheme).toEqual([]);
      await close();
      await expect(page.locator(".widget").first()).toBeVisible();
      const problems = await page.locator(".widget,.deck-dock").evaluateAll((nodes, noBlur) =>
        nodes.flatMap(node => {
          const problems: string[] = [];
          const decor = node.querySelector(":scope > .surface-decor");
          if (decor && decor.getClientRects().length && getComputedStyle(decor).borderStyle.includes("dashed")) problems.push("dashed");
          if (noBlur && getComputedStyle(node).backdropFilter !== "none") problems.push("unexpected blur");
          return problems;
        }), design === "classic" || id === "flat");
      expect(problems, design + "/" + id + "/" + scheme).toEqual([]);
      await audit("theme-" + id + "-" + scheme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), id + "/" + scheme).toBeLessThanOrEqual(1);
    }
    await fs.writeFile(`${dir}/report.json`, JSON.stringify(report, null, 1));
  } finally { await browser.close(); }
});

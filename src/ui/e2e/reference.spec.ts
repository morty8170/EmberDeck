import { test, expect, chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs/promises";
import { defaultProfile } from "../src/profile";
import { inSeason, packById } from "../src/themePacks";

test("Dashboard layout and controls work with explicitly isolated provider fixtures", async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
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
    // The refraction assertions below exercise Glass explicitly. Classic is the default.
    profile.settings.interfaceDesign = "glass";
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
      codex:{status:"Verbunden · Testdaten",sessions:[{id:"fixture-task",owned:true,status:"running",title:"Medienansicht überarbeiten",cwd:"C:/Projekte/EmberDeck",step:"fileChange",output:"Die neue Medienansicht zeigt das Albumcover groß.\n\nTouchbedienung und Regler werden geprüft."}]},
      claude:{status:"Verbunden · Testdaten",sessions:[{id:"fixture-claude",owned:false,status:"completed",title:"Ansichten prüfen",cwd:"C:/Projekte/EmberDeck",output:"Alle Ansichten sind vorbereitet.\n\nDie nächste Aufgabe kann beginnen."}]},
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
    await expect(page.locator(".widget")).toHaveCount(5);
    // PC controls are tiles; the volume card has its own fader and a button that opens the mixer (master fader there).
    await expect(page.getByRole("button", {name:"Mixer öffnen",exact:true})).toBeVisible();
    await expect(page.getByRole("slider", {name:"Monitorhelligkeit",exact:true})).toHaveCount(0);
    await expect(page.getByRole("button", {name:/OLED-Schutz/})).toBeDisabled();
    await expect(page.getByRole("button", {name:/OLED-Schutz/})).toContainText("2. Monitor fehlt");
    await page.getByRole("button",{name:/Nicht stören/}).click();
    await expect(page.getByRole("button",{name:/Nicht stören/})).toHaveAttribute("aria-pressed","true");
    await page.getByRole("button",{name:/^Mikrofon, /}).click();
    expect(await page.evaluate(() => (window as any).fixtureCalls.filter((c:any)=>c.method==="audio.set").at(-1).args)).toEqual({deviceId:"fixture-mic",mute:true});
    await page.getByRole("button", {name:"Mixer öffnen",exact:true}).click();
    const master = page.getByRole("dialog", {name:"Audiomixer"}).getByRole("slider", {name:"Master-Lautstärke",exact:true});
    await expect(master).toHaveAttribute("aria-valuenow","72");
    await master.press("ArrowLeft");
    const writes = await page.evaluate(() => (window as unknown as {fixtureCalls:{method:string;args:Record<string,unknown>}[]}).fixtureCalls.filter(c=>c.method==="audio.set"));
    expect(writes.at(-1)?.args).toEqual({deviceId:"fixture-output",volume:.71});
    await page.getByRole("button",{name:"Schließen",exact:true}).click();
    await expect(page.locator(".sparkline")).toHaveCount(3);

    await expect(page.locator(".rail")).toHaveCount(0);
    await expect(page.locator(".page-navigation")).toHaveCount(0);
    await expect(page.locator('.glass-surface[data-material="refractive-glass"]')).toHaveCount(6);
    await fs.mkdir(path.resolve("../../artifacts"), {recursive:true});
    for (const [width,height] of [[1280,720],[1024,600],[800,480]]) {
      await page.setViewportSize({width,height});
      await expect.poll(()=>page.locator(".dashboard").evaluate(root=>{
        const bounds=root.getBoundingClientRect();return [...root.querySelectorAll(".grid-stack-item")].every(item=>{const r=item.getBoundingClientRect();return r.left>=bounds.left-1&&r.right<=bounds.right+1&&r.top>=bounds.top-1&&r.bottom<=bounds.bottom+1;});
      })).toBe(true);
      await expect(page.getByRole("button",{name:"Mixer öffnen",exact:true})).toBeVisible();
      await expect(page.getByRole("button",{name:"Pause",exact:true})).toBeVisible();
      for(const button of await page.locator(".top-actions button,.slider-step,.shortcut-button").all()) expect(await button.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(55);
      await page.screenshot({path:path.resolve(`../../artifacts/concept5-fixture-${width}x${height}.png`)});
    }
    const cases = [
      { name: "Start", id: "standard", primary: "Medien öffnen", dialog: "Mediensteuerung" },
      { name: "Gaming", id: "gaming", primary: "^Mikro an, ", dialog: null },
      // A tap on what runs opens the KI-Center at exactly that task.
      { name: "Development", id: "development", primary: "Medienansicht überarbeiten", dialog: "KI-Center" },
      { name: "Medien", id: "media", primary: "Nächster Titel", dialog: null },
      // The fixed Discord view has no widget heading; its way to the Discord dialog is "Alle Server".
      { name: "Discord", id: "discord", primary: "Alle Server", dialog: "Discord" },
      // One huge thing on black (standby/OneThing.tsx), no cards; it leads back to the view before it.
      { name: "Standby", id: "standby", primary: "Zurück zu Discord", dialog: null },
    ];
    for (const [width, height] of [[1280,720],[1024,600],[800,480]]) {
      await page.setViewportSize({width,height});
      for (const view of cases) {
        await page.getByRole("button",{name:"Ansichten",exact:true}).click();
        await page.getByRole("dialog").getByRole("button",{name:view.name,exact:true}).click();
        const workspace = page.locator(".workspace");
        await expect(workspace).toHaveAttribute("data-view",view.id);
        const dock = page.getByRole("navigation",{name:"Hauptaktionen"});
        await expect(dock.getByRole("button")).toHaveCount(5);
        const cards = page.locator(".widget");
        await expect.poll(() => cards.evaluateAll(items => items.every(item => {
          const rect = item.getBoundingClientRect();
          const dockRect = document.querySelector(".deck-dock")!.getBoundingClientRect();
          return rect.top >= 0 && rect.bottom <= dockRect.top+1 && rect.right <= innerWidth && rect.left >= 0
            && item.getAttribute("data-material") === "refractive-glass";
        }))).toBe(true);
        await page.screenshot({path:path.resolve("../../artifacts/deck-"+view.id+"-"+width+"x"+height+".png")});
        if (view.id === "standard" && width === 800) {
          const filterOff = await page.addStyleTag({content: ".workspace .glass-surface {backdrop-filter:none !important}"});
          await page.screenshot({path:path.resolve("../../artifacts/deck-horizon-filter-off.png")});
          await filterOff.evaluate(node => (node as Element).remove());
        }
        if (view.id === "standard" || view.id === "media") {
          // Start shows the media widget; the media view shows the song large (media/Stage.tsx).
          const label = view.id === "media" ? page.locator(".mp-words h2") : cards.locator(".media-title strong");
          await expect(label).toBeVisible();
          expect(await label.evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(70);
        }
        if (view.dialog) {
          await cards.getByRole("button",{name:view.primary,exact:true}).first().click();
          await expect(page.getByRole("dialog",{name:view.dialog,exact:true})).toBeVisible();
          await page.getByRole("button",{name:"Schließen",exact:true}).click();
        } else if (view.id === "standby") {
          await expect(page.locator(".one-thing .ot-big")).toBeVisible();
          // With one monitor there is nothing to protect.
          await expect(page.locator(".one-thing").getByRole("button",{name:/OLED-Schutz/})).toHaveCount(0);
          await page.getByRole("button",{name:view.primary,exact:true}).click();
          await expect(workspace).toHaveAttribute("data-view","discord");
        } else {
          // Neither the media view's player nor the keys of the Gaming view are widget cards.
          await (view.id === "media" ? page.locator(".mp-keys") : page.getByRole("group",{name:"Tasten",exact:true})).getByRole("button",{name:new RegExp(view.primary)}).click();
          const method = view.id === "media" ? "media.control" : "audio.set";
          expect(await page.evaluate(method => (window as any).fixtureCalls.filter((call:any) => call.method===method).at(-1)?.args,method))
            .toEqual(view.id === "media" ? { action:"next", source:"Testdaten" } : { deviceId:"fixture-mic", mute:true });
        }
      }
    }
    // Discord: everybody in the voice channel as a round face; whoever speaks gets the ring, and it says so below the name.
    await page.getByRole("button",{name:"Ansichten",exact:true}).click();
    await page.getByRole("dialog").getByRole("button",{name:"Discord",exact:true}).click();
    await expect(page.locator(".dc-stage .dc-person")).toHaveCount(2);
    await page.evaluate(() => { (window as any).fixtureSnapshot.discordSpeaking = ["101"]; });
    await expect(page.locator(".dc-stage .dc-person").filter({ hasText: "Mitspieler" }).locator("small")).toHaveText("spricht");
    await expect(page.locator(".dc-stage .dc-face[data-speaking]")).toHaveCount(1);
    await page.evaluate(() => { (window as any).fixtureSnapshot.discordSpeaking = []; });
    await expect(page.locator(".dc-face[data-speaking]")).toHaveCount(0);
    await page.getByRole("button",{name:"Ansichten",exact:true}).click();
    await page.getByRole("dialog").getByRole("button",{name:"Start",exact:true}).click();
    await page.evaluate(() => {
      const fixture = (window as any).fixtureSnapshot;
      fixture.dashboardDeviceName = "Testmonitor";
      fixture.monitors.push({...fixture.monitors[0], id:"second-monitor", deviceName:"OLED", primary:false});
    });
    const protect = page.getByRole("button",{name:/OLED-Schutz/});
    await expect(protect).toBeEnabled();
    await protect.click();
    expect(await page.evaluate(() => (window as any).fixtureCalls.filter((c:any)=>c.method==="oled.toggle").at(-1).args.id)).toBe("second-monitor");
    const restore = page.getByRole("button",{name:/Wiederherstellen/});
    await expect(restore).toBeEnabled();
    await restore.click();
    await expect(protect).toBeEnabled();
    await page.getByRole("button",{name:"Mixer",exact:true}).click();
    // Mixer desk: one vertical fader per channel (output and microphone in this fixture).
    await expect(page.getByRole("dialog").locator(".mix-strip")).toHaveCount(2);
    await expect(page.getByRole("dialog").getByRole("slider",{name:"Mikrofon-Lautstärke",exact:true})).toHaveAttribute("aria-valuenow","80");
    await expect(page.getByRole("dialog").locator(".slider-step")).toHaveCount(0);
    await page.getByRole("button",{name:"Schließen",exact:true}).click();
    await page.getByRole("button",{name:"Meldungen",exact:true}).click();
    await expect(page.getByRole("dialog")).toContainText("Testmeldung eins");
    await page.getByRole("button",{name:"Testmeldung eins löschen",exact:true}).click();
    await expect(page.getByRole("dialog")).not.toContainText("Testmeldung eins");
    // Deleting all cannot be taken back: a confirmation window asks first and nothing is deleted before the yes.
    const deleteAll = () => (window as any).fixtureCalls.filter((c:any)=>c.method==="notifications.delete"&&!c.args.id).length;
    await page.getByRole("button",{name:"Alle löschen",exact:true}).click();
    const confirmAll = page.getByRole("dialog",{name:"Alle Meldungen löschen?",exact:true});
    await expect(confirmAll).toBeVisible();
    expect(await page.evaluate(deleteAll)).toBe(0);
    await expect(page.getByRole("dialog",{name:"Meldungen",exact:true})).toContainText("Testmeldung zwei");
    await confirmAll.getByRole("button",{name:"Alle löschen",exact:true}).click();
    await expect(confirmAll).toHaveCount(0);
    expect(await page.evaluate(deleteAll)).toBe(1);
    await expect(page.getByText("Noch keine Meldungen",{exact:true})).toBeVisible();
    await page.getByRole("button",{name:"Schließen",exact:true}).click();
    await page.getByRole("button",{name:"Einstellungen",exact:true}).click();
    await page.getByRole("button",{name:"Wetter",exact:true}).click();
    // Ruling R45: the place search appears once "Wetter anzeigen" is on; a place alone never switches the weather on.
    await expect(page.getByRole("combobox",{name:"Ortsname",exact:true})).toHaveCount(0);
    await page.getByRole("switch",{name:"Wetter anzeigen",exact:true}).check();
    await page.getByRole("combobox",{name:"Ortsname",exact:true}).fill("Berl");
    await page.getByRole("option",{name:/Berlin.*Deutschland/}).click();
    await expect.poll(()=>page.evaluate(()=>(window as any).fixtureProfile.settings.weather.latitude)).toBe(52.52);
    expect(await page.evaluate(()=>(window as any).fixtureProfile.settings.weather.enabled)).toBe(true);
    const navigationSettings = async () => {
      const back = page.locator(".dialog-back");
      if (await back.isVisible()) await back.click();
      const group = page.locator(".u-groups").getByRole("button", { name: "Dashboard" });
      if (await group.isVisible()) await group.click();
      await page.getByRole("button",{name:"Menüleiste",exact:true}).click();
    };
    await navigationSettings();
    await page.getByRole("button",{name:"Hinzufügen · Medien",exact:true}).click();
    await page.getByRole("button",{name:"Medien mit Pfeiltasten verschieben",exact:true}).press("ArrowUp");
    await expect(page.locator(".dock-handle").nth(-2)).toHaveAccessibleName("Medien mit Pfeiltasten verschieben");
    await page.getByRole("button",{name:"Schließen",exact:true}).click();
    await expect(page.getByRole("navigation",{name:"Hauptaktionen"}).getByRole("button",{name:"Medien",exact:true})).toBeVisible();
    await page.reload();
    await expect(page.getByRole("navigation",{name:"Hauptaktionen"}).getByRole("button",{name:"Medien",exact:true})).toBeVisible();
    await page.getByRole("button",{name:"Einstellungen",exact:true}).click();
    await navigationSettings();
    await page.getByRole("button",{name:"Entfernen · Medien",exact:true}).click();
    await page.getByRole("button",{name:"Schließen",exact:true}).click();
    await page.evaluate(() => { (window as unknown as {fixtureSnapshot:{sensors:{value:number|null}[]}}).fixtureSnapshot.sensors[0].value=null; });
    await expect(page.locator(".sensor-caption .unavailable")).toBeVisible();
    expect(await page.locator(".sensor-caption .unavailable small").evaluate(label => label.getBoundingClientRect().right <= label.closest(".sensor-row")!.getBoundingClientRect().right)).toBe(true);
    await page.setViewportSize({width:1280,height:720});
    await page.getByRole("button",{name:"Einstellungen",exact:true}).click();
    await page.locator(".u-groups").getByRole("button",{name:"Aussehen",exact:true}).click();
    const design = page.locator(".design-choice");
    const selectDesign = async (label: string) => {
      await design.getByRole("button",{name:label,exact:true}).click();
      await expect(page.locator("html")).toHaveAttribute("data-ultra",label.toLowerCase());
    };
    await expect(design.getByRole("button",{name:"Glass",exact:true})).toHaveAttribute("aria-pressed","true");
    await page.screenshot({path:path.resolve("../../artifacts/design-choice.png")});
    await selectDesign("Classic");
    await expect(design.getByRole("button")).toHaveCount(2);
    await expect.poll(()=>page.evaluate(()=>(window as any).fixtureProfile.settings.interfaceDesign)).toBe("classic");
    await page.reload();
    await expect(page.locator(".widget")).toHaveCount(5);
    await expect(page.locator("html")).toHaveAttribute("data-ultra","classic");
    await expect(page.locator(".glass-filter")).toHaveCount(0);
    await page.screenshot({path:path.resolve("../../artifacts/design-classic.png")});
    await page.getByRole("button",{name:"Einstellungen",exact:true}).click();
    await selectDesign("Glass");
    await expect.poll(()=>page.evaluate(()=>(window as any).fixtureProfile.settings.interfaceDesign)).toBe("glass");
    await page.getByRole("button",{name:"Schließen",exact:true}).click();
    await expect(page.locator('.glass-surface[data-material="refractive-glass"]')).toHaveCount(6);
    const motifs=new Set<string>();
    for(const [id,name] of [["dusk","Dämmerung"],["peaks","Berge"],["dunes","Dünen"],["mist","Nebel"],["silk","Seide"],["arcs","Lichtbögen"],["facets","Geometrie"],["graphite","Graphit"]]) {
      
      await page.getByRole("button",{name:"Einstellungen",exact:true}).click();
      await page.getByRole("button",{name:"Hintergründe",exact:true}).click();
      // 9 motifs plus the 8 theme scenes, and the Christmas room in its season.
      await expect(page.locator(".background-choice")).toHaveCount(inSeason(packById("xmas")) ? 18 : 17);
      await page.locator(".background-choice").filter({has:page.getByText(name,{exact:true})}).click();
      await expect(page.locator('.background-choice[aria-pressed="true"]')).toContainText(name);
      await page.getByRole("button",{name:"Schließen",exact:true}).click();
      motifs.add(await page.locator(".dashboard-wallpaper svg").innerHTML());
      await page.screenshot({path:path.resolve(`../../artifacts/touch-glass-background-${id}.png`)});
    }
    expect(motifs.size).toBe(8);
    await page.getByRole("button",{name:"Einstellungen",exact:true}).click();
    // Accent colours live on the Themes page (suggestions of the active theme).
    await page.getByRole("button",{name:"Themes",exact:true}).click();
    // The app's own swatches carry their exact names (colorName.ts): #7fbcff is "Hellblau".
    await page.getByRole("radio",{name:"Akzent 5: Hellblau",exact:true}).click();
    await expect.poll(()=>page.locator(".app").evaluate(el=>getComputedStyle(el).getPropertyValue("--accent"))).toBe("#7fbcff");
    await page.getByRole("button",{name:"Hintergründe",exact:true}).click();
    await page.locator(".background-choice").filter({has:page.getByText("Seide",{exact:true})}).click();
    await page.getByRole("button",{name:"Schließen",exact:true}).click();
    await expect.poll(()=>page.evaluate(()=>(window as unknown as {fixtureProfile:{settings:{background:string;accent:string}}}).fixtureProfile.settings.background)).toBe("silk");
    await page.reload();
    await expect.poll(()=>page.locator(".app").evaluate(el=>getComputedStyle(el).getPropertyValue("--accent"))).toBe("#7fbcff");
    await page.screenshot({path:path.resolve("../../artifacts/touch-glass-blue-silk.png")});
    await page.getByRole("button",{name:"Einstellungen",exact:true}).click();
    await page.locator(".u-groups").getByRole("button",{name:"System"}).click();
    await page.getByRole("button",{name:"Automatische Modi",exact:true}).click();
    await page.getByRole("switch",{name:"Ansicht automatisch wechseln",exact:true}).check();
    await page.getByRole("button",{name:"Schließen",exact:true}).click();
    await page.getByRole("button",{name:"Ansichten",exact:true}).click();
    await page.getByRole("button",{name:"Gaming",exact:true}).click();
    await expect.poll(()=>page.evaluate(()=>(window as unknown as {fixtureProfile:{settings:{autoMode:boolean}}}).fixtureProfile.settings.autoMode)).toBe(true);
    await page.getByRole("button",{name:"Ansichten",exact:true}).click();await page.getByRole("button",{name:"Start",exact:true}).click();
    await page.getByRole("button",{name:"Einstellungen",exact:true}).click();
    await page.locator(".u-groups").getByRole("button",{name:"Aussehen",exact:true}).click();
    await page.getByRole("button",{name:"Darstellung",exact:true}).click();
    await page.getByRole("switch",{name:/Transparenz reduzieren/}).check();
    await page.getByRole("button",{name:"Schließen",exact:true}).click();
    await expect.poll(()=>page.locator(".top-actions").evaluate(el=>getComputedStyle(el).backdropFilter)).toBe("none");
  } finally { await browser.close(); }
});

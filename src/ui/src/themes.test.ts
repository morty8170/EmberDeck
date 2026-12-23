import {describe,it,expect} from "vitest";
import {appearanceFor,applyScheme,applyStyle,applyTheme,currentValues,dominantColor,findTheme,packValues,presetId,presetThemes,validDecor,validMedia,validTheme} from "./themes";
import {paletteVars,packById,resolveDecor,themePacks} from "./themePacks";
import {readableAccent,lightness} from "./color";
import {defaultProfile,validateProfile} from "./profile";
import {backgroundCatalog} from "./Backgrounds";
import {tintAt} from "./test/surfaces";

describe("themes",()=>{
  it("uses a view's own theme including its style and fonts",()=>{
    const p=defaultProfile();p.settings.fontFamily="Candara";p.settings.modeThemes={gaming:"preset:cyber"};
    const gaming=appearanceFor(p.settings,"gaming");
    expect(gaming.style).toBe("cyber");expect(gaming.accent).toBe("#22e4ff");expect(gaming.fontFamily).toBe("Bahnschrift");
    expect(appearanceFor(p.settings,"standard").accent).toBe(p.settings.accent);
  });
  it("switches to a complete style and keeps personal decoration preferences",()=>{
    const p=defaultProfile();p.settings.decor={amount:3,motion:1,feedback:"ripple"};
    applyStyle(p.settings,"bear","light");
    expect(p.settings.style).toBe("bear");expect(p.settings.background).toBe("bearwood");expect(p.settings.accent).toBe("#9a5f32");
    expect(p.settings.decor).toEqual({amount:3,motion:1,feedback:"ripple"});
    applyScheme(p.settings,"dark");
    expect(p.settings.decor?.scheme).toBe("dark");expect(p.settings.accent).toBe(packById("bear").accent.dark);
    applyScheme(p.settings,"light");expect(p.settings.decor?.scheme).toBeUndefined();
    p.settings.themes=[{id:"own1",name:"Mein",values:currentValues(p.settings)}];p.settings.modeThemes={standby:"own1"};
    expect(validateProfile(p).settings.themes).toHaveLength(1);
  });
  it("keeps the chosen brightness while going through all themes, light and dark",()=>{
    for(const scheme of ["dark","light"] as const){
      const p=defaultProfile();applyScheme(p.settings,scheme);
      for(const pack of [...themePacks,...themePacks].reverse()){
        applyStyle(p.settings,pack.id);
        expect(resolveDecor(p.settings.style,p.settings.decor).scheme,`${pack.id} ${scheme}`).toBe(scheme);
        expect(p.settings.accent).toBe(pack.accent[scheme]);
        expect(()=>validateProfile(structuredClone(p))).not.toThrow();
      }
    }
  });
  it("knows every built-in theme in both brightnesses for a view of its own; ids from before keep their look",()=>{
    const p=defaultProfile();
    for(const pack of themePacks){
      expect(findTheme(p.settings,`preset:${pack.id}`)?.values).toEqual(packValues(pack));
      for(const scheme of ["dark","light"] as const){
        const id=presetId(pack.id,scheme);p.settings.modeThemes={gaming:id};
        expect(validateProfile(structuredClone(p)).settings.modeThemes).toEqual({gaming:id});
        const look=appearanceFor(p.settings,"gaming");
        expect(look.style).toBe(pack.id);expect(resolveDecor(look.style,look.decor).scheme).toBe(scheme);
      }
    }
    for(const id of ["preset:cats:light","preset:ember:dark","preset:cats:","preset:none:dark"])
      expect(()=>validateProfile({...p,settings:{...p.settings,modeThemes:{gaming:id}}}),id).toThrow();
  });
  it("has one preset per style, each with a known scene and accents for both schemes",()=>{
    expect(presetThemes.map(t=>t.id)).toEqual(themePacks.map(p=>`preset:${p.id}`));
    for(const pack of themePacks){
      expect(Object.hasOwn(backgroundCatalog,pack.scene)).toBe(true);
      expect(pack.palettes.light).toBeDefined();
      // Light accents must stay readable on cream surfaces, dark ones on dark surfaces.
      expect(lightness(pack.accent.light)).toBeLessThan(.7);expect(lightness(pack.accent.dark)).toBeGreaterThan(.6);
    }
  });
  it("shows the Christmas theme second, right behind Ember, with its own scene in both brightnesses",()=>{
    expect(themePacks.slice(0,2).map(p=>p.id)).toEqual(["ember","xmas"]);
    const {accent,scene,particles,logo,glyph,mascot}=packById("xmas");
    expect({scene,particles,logo,glyph,mascot}).toEqual({scene:"xmas",particles:"glitter",logo:"bauble",glyph:"cane",mascot:true});
    // Its accents are shown as chosen: gold on the dark surfaces, fir green on the light ones.
    for(const scheme of ["dark","light"] as const)expect(readableAccent(accent[scheme],scheme)).toBe(accent[scheme]);
  });
  it("tints texts on their own where a theme asks for it: cream on fir green",()=>{
    const vars=paletteVars(packById("xmas"),"dark"),tint=(l:number)=>[tintAt(vars["--tc-nh"],l),tintAt(vars["--tc-nc"],l)];
    // A dark surface of the stylesheet (L up to .5) is green, a text (L from .75) cream; every other theme has one tint.
    expect(tint(.2)).toEqual([163,.042]);expect(tint(.5)).toEqual([163,.042]);
    for(const l of [.8,.976]){const [hue,chroma]=tint(l);expect(hue).toBeCloseTo(84,5);expect(chroma).toBeCloseTo(.018,5);}
    for(const pack of themePacks)for(const scheme of ["dark","light"] as const){
      if(pack.palettes[scheme]?.inkTint||!pack.palettes[scheme])continue;
      expect(paletteVars(pack,scheme),`${pack.id} ${scheme}`).toMatchObject({"--tc-nh":String(pack.palettes[scheme]!.hue),"--tc-nc":String(pack.palettes[scheme]!.chroma)});
    }
  });
  it("leaves the Ember stylesheet untouched and remaps colours for the others",()=>{
    expect(paletteVars(packById("ember"),"dark")).toEqual({});
    const light=paletteVars(packById("bear"),"light");
    // Tent: the background (L .168) maps to the paper, text (L .976) to the ink.
    const L=(l:number)=>Math.min(l*+light["--tc-la"]+ +light["--tc-lb"],l*+light["--tc-lc"]+ +light["--tc-ld"]);
    expect(L(.168)).toBeCloseTo(.925,2);expect(L(.976)).toBeCloseTo(.3,2);expect(L(.272)).toBeCloseTo(.985,2);
  });
  it("migrates the old colour presets and validates decoration",()=>{
    const p=defaultProfile();p.settings.modeThemes={gaming:"preset:neon",standby:"preset:oled"};
    expect(validateProfile(p).settings.modeThemes).toEqual({gaming:"preset:cyber",standby:"preset:ember"});
    expect(validDecor({particles:"snow",amount:2,logo:"cat"})).toBe(true);expect(validDecor({particles:"glitter",logo:"bauble"})).toBe(true);
    expect(validDecor({particles:"lava"})).toBe(false);expect(validDecor({amount:9})).toBe(false);expect(validDecor({extra:1})).toBe(false);
    expect(()=>validateProfile({...p,settings:{...p.settings,style:"vaporwave" as never}})).toThrow();
  });
  it("uses the EmberDeck mark as the Ember logo and validates the startup animation switch",()=>{
    expect(packById("ember").logo).toBe("deck");
    const p=defaultProfile();p.settings.splash=false;expect(validateProfile(p).settings.splash).toBe(false);
    expect(()=>validateProfile({...p,settings:{...p.settings,splash:"ja" as never}})).toThrow();
  });
  it("makes accents readable for the scheme",()=>{
    expect(lightness(readableAccent("#ffb47a","light"))).toBeLessThan(.62);
    expect(readableAccent("#ffb47a","dark")).toBe("#ffb47a");
    expect(lightness(readableAccent("#3a2a8a","dark"))).toBeGreaterThan(.66);
  });
  it("rejects unsafe fonts, foreign media URLs and unknown theme references",()=>{
    const p=defaultProfile();
    expect(()=>validateProfile({...p,settings:{...p.settings,fontFamily:'x";}body{'}})).toThrow();
    expect(validMedia({type:"image",url:"https://evil.example/a.png",name:"a"})).toBe(false);
    expect(validMedia({type:"image",url:"file:///C:/a.png",name:"a"})).toBe(false);
    expect(validMedia({type:"wallpaper",id:"123",kind:"video",url:"https://wallpaper.emberdeck.local/123/v.mp4",name:"v"})).toBe(true);
    expect(()=>validateProfile({...p,settings:{...p.settings,modeThemes:{gaming:"missing"}}})).toThrow();
    expect(validTheme({id:"preset:ember",name:"x",values:currentValues(p.settings)})).toBe(false);
  });
  it("applies a theme saved before styles existed as Ember with the person's fonts",()=>{
    const p=defaultProfile();p.settings.fontFamily="Candara";applyStyle(p.settings,"winter");
    const old={id:"old",name:"Alt",values:{...currentValues(defaultProfile().settings),style:undefined,decor:undefined}};
    applyTheme(p.settings,old.values);expect(p.settings.style).toBe("winter");
    p.settings.themes=[old];p.settings.modeThemes={media:"old"};
    expect(appearanceFor(p.settings,"media").style).toBe("ember");
  });
  it("finds the most colourful tone of an image",()=>{
    const pixels=new Uint8ClampedArray(64*4);
    for(let i=0;i<64;i++){const blue=i<40;pixels.set(blue?[20,60,220,255]:[30,30,30,255],i*4);}
    const color=dominantColor(pixels)!;
    expect(parseInt(color.slice(5,7),16)).toBeGreaterThan(parseInt(color.slice(1,3),16));
    expect(dominantColor(new Uint8ClampedArray(64*4).fill(40))).toBeNull();
  });
});

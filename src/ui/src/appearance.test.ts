import {describe,it,expect} from "vitest";
import {glassDisplacement,glassMask} from "./glass";
import {defaultProfile,validateProfile} from "./profile";

describe("appearance and optical glass",()=>{
  it("keeps the center neutral and refracts opposite rims in opposite directions",()=>{
    const map=glassDisplacement(320,96,24);
    const pixel=(x:number,y:number)=>Array.from(map.pixels.slice((y*map.width+x)*4,(y*map.width+x)*4+4));
    expect(pixel(160,48)).toEqual([128,128,128,255]);
    expect(pixel(1,48)[0]).toBeLessThan(128);expect(pixel(318,48)[0]).toBeGreaterThan(128);
    expect(pixel(160,1)[1]).toBeLessThan(128);expect(pixel(160,94)[1]).toBeGreaterThan(128);
  });
  it("bounds texture size for large surfaces while preserving opacity",()=>{
    const map=glassDisplacement(1600,600,28);
    expect(map.width).toBe(512);expect(map.height).toBe(192);expect(map.pixels.length).toBe(512*192*4);
    expect(map.pixels.every((value,i)=>i%4!==3||value===255)).toBe(true);
  });
  it("draws the rim fully at the edge and not at all in the centre, in a quarter of the size",()=>{
    const mask=glassMask(400,200,24);
    const alpha=(x:number,y:number)=>mask.pixels[(y*mask.width+x)*4+3];
    expect([mask.width,mask.height]).toEqual([100,50]);
    expect(alpha(0,25)).toBe(255);expect(alpha(50,0)).toBe(255);expect(alpha(50,25)).toBe(0);
    // A ramp in between, the same on both sides.
    expect(alpha(4,25)).toBeGreaterThan(0);expect(alpha(4,25)).toBeLessThan(255);expect(alpha(95,25)).toBe(alpha(4,25));
  });
  it("upgrades old appearance fields without changing layouts or shortcuts",()=>{
    const original=defaultProfile();const legacy=JSON.parse(JSON.stringify(original));
    delete legacy.settings.background;delete legacy.settings.backgroundBrightness;delete legacy.settings.backgroundTint;delete legacy.settings.backgroundDim;
    const loaded=validateProfile(legacy);
    expect(loaded.settings.background).toBe("dusk");expect(loaded.layouts).toEqual(original.layouts);expect(loaded.shortcuts).toEqual(original.shortcuts);
  });
  it("rejects unknown backgrounds and invalid appearance ranges",()=>{
    const profile=defaultProfile();
    expect(()=>validateProfile({...profile,settings:{...profile.settings,background:"__proto__"}})).toThrow("Darstellung");
    expect(()=>validateProfile({...profile,settings:{...profile.settings,backgroundTint:2}})).toThrow("Darstellung");
  });
});

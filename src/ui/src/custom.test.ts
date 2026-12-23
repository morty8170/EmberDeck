import {describe,it,expect} from "vitest";
import {actionLabel,applyRules,evaluate,formatReading,isOnOffSource,readSource,sampleCustom,usesPing,validCustom,validTemplate,type Context} from "./custom";
import {setLanguage} from "./i18n";
import {comboFromEvent,validCombo} from "./hotkeys";
import {defaultProfile,newWidget,validateProfile} from "./profile";
import type {Snapshot} from "./types";

const snapshot={sensors:[{id:"cpu",name:"CPU",group:"CPU",kind:"Load",unit:"%",value:42}],oledActive:false,monitors:[],haStatus:"",
  network:{connected:true,downBytes:31_250_000,upBytes:0,pingInternet:12},codex:{status:"",sessions:[]},claude:{status:"",sessions:[]}} as unknown as Snapshot;
const ctx:Context={snapshot,notifications:[],pending:0,dnd:true,now:new Date(2026,11,8,14,5)};

describe("widget builder",()=>{
  it("asks for latency checks only when a block shows the ping",()=>{
    expect(usesPing({layout:"row",blocks:[{id:"a",type:"value",source:{kind:"network",field:"down"}}]})).toBe(false);
    expect(usesPing({layout:"row",blocks:[{id:"a",type:"value",source:{kind:"network",field:"ping"}}]})).toBe(true);
    expect(usesPing({layout:"row",blocks:[{id:"a",type:"value",source:{kind:"formula",expr:"a",vars:{a:{kind:"network",field:"ping"}}}}]})).toBe(true);
    expect(usesPing(sampleCustom())).toBe(true);
  });
  it("evaluates formulas without running code",()=>{
    expect(evaluate("(a + b) / 2",{a:40,b:60})).toBe(50);
    expect(evaluate("a * 2,5",{a:2})).toBe(5);
    expect(evaluate("a +",{a:2})).toBeNull();
    expect(evaluate("2,5 * a",{a:2})).toBe(5);
    expect(evaluate("alert(1)",{})).toBeNull();
    expect(evaluate("a / 0",{a:1})).toBeNull();
    expect(evaluate("constructor",{})).toBeNull();
  });
  it("reads live sources and applies rules",()=>{
    expect(readSource({kind:"sensor",id:"cpu"},ctx).value).toBe(42);
    expect(readSource({kind:"network",field:"down"},ctx).value).toBe(250);
    expect(readSource({kind:"deck",field:"dnd"},ctx).value).toBe(1);
    expect(readSource({kind:"formula",expr:"a + 8",vars:{a:{kind:"sensor",id:"cpu"}}},ctx).value).toBe(50);
    expect(applyRules([{op:">",value:"40",color:"#ff0000"}],{value:42,text:"42"}).color).toBe("#ff0000");
    expect(applyRules([{op:"<",value:"40",hide:true}],{value:42,text:"42"}).hide).toBe(false);
  });
  it("shows titles and names made of digits as they are, numbers stay numbers",()=>{
    const withData={...snapshot,media:{available:true,title:"1999",artist:"311",album:"1989",playing:true},game:{title:"2048"},
      discord:{voice:{name:"007",voice_states:[]}},haStatus:"Verbunden",haControls:[{id:"sensor.t",name:"T",state:"21.456"},{id:"sensor.hex",name:"H",state:"0x10"}]} as unknown as Snapshot;
    const c={...ctx,snapshot:withData};
    expect(formatReading({},readSource({kind:"media",field:"title"},c))).toBe("1999");
    expect(formatReading({},readSource({kind:"media",field:"artist"},c))).toBe("311");
    expect(formatReading({},readSource({kind:"game",field:"title"},c))).toBe("2048");
    expect(formatReading({},readSource({kind:"discord",field:"channel"},c))).toBe("007");
    // The number still serves rules; a Home Assistant sensor keeps its decimal formatting.
    expect(applyRules([{op:">",value:"1000",color:"#ff0000"}],readSource({kind:"media",field:"title"},c)).color).toBe("#ff0000");
    expect(formatReading({decimals:1},readSource({kind:"ha",entity:"sensor.t"},c))).toBe("21,5");
    // Only plain decimals count as numbers: "0x10" is not 16.
    expect(readSource({kind:"ha",entity:"sensor.hex"},c).value).toBeNull();
    expect(formatReading({},readSource({kind:"ha",entity:"sensor.hex"},c))).toBe("0x10");
  });
  it("says in words that Home Assistant cannot reach a device, rules on its own word keep working",()=>{
    const c={...ctx,snapshot:{...snapshot,haStatus:"Verbunden",haControls:[{id:"sensor.t",name:"T",state:"unavailable"},{id:"sensor.u",name:"U",state:"unknown"}]} as unknown as Snapshot};
    const away=readSource({kind:"ha",entity:"sensor.t"},c);
    expect(away.value).toBeNull();
    expect(formatReading({decimals:1},away)).toBe("Nicht erreichbar");
    expect(formatReading({},readSource({kind:"ha",entity:"sensor.u"},c))).toBe("Unbekannt");
    for (const word of ["unavailable","Nicht erreichbar","Not reachable"]) expect(applyRules([{op:"=",value:word,hide:true}],away).hide).toBe(true);
    setLanguage("en");
    try { expect(formatReading({},readSource({kind:"ha",entity:"sensor.t"},c))).toBe("Not reachable"); } finally { setLanguage("de"); }
  });
  it("speaks the interface language and keeps text rules working after a language change",()=>{
    const muted={...snapshot,media:{available:true,title:"A",playing:false},discord:{voice:{name:"Lounge",voice_states:[]},audio:{mute:true}},discordSpeaking:[],
      audio:{devices:[{id:"m",name:"Mic",flow:"Capture",active:true,isDefault:true,volume:1,mute:true}]}} as unknown as Snapshot;
    const c={...ctx,snapshot:muted};
    setLanguage("en");
    try {
      expect(readSource({kind:"media",field:"playing"},c).text).toBe("paused");
      expect(readSource({kind:"discord",field:"muted"},c).text).toBe("muted");
      expect(readSource({kind:"discord",field:"speaking"},c).text).toBe("nobody");
      expect(readSource({kind:"audio",field:"micMuted"},c).text).toBe("muted");
      // A rule written in German ("= pausiert") still matches in English, and the 1/0 comparison works in both.
      expect(applyRules([{op:"=",value:"pausiert",color:"#ff0000"}],readSource({kind:"media",field:"playing"},c)).color).toBe("#ff0000");
      expect(applyRules([{op:"=",value:"0",color:"#00ff00"}],readSource({kind:"media",field:"playing"},c)).color).toBe("#00ff00");
      expect(actionLabel({kind:"power",action:"lock"},[])).toBe("PC action: Lock");
    } finally { setLanguage("de"); }
    expect(applyRules([{op:"=",value:"paused",hide:true}],readSource({kind:"media",field:"playing"},c)).hide).toBe(true);
    expect(actionLabel({kind:"power",action:"shutdown"},[])).toBe("PC-Aktion: Herunterfahren");
    expect(isOnOffSource({kind:"audio",field:"micMuted"})).toBe(true);
    expect(isOnOffSource({kind:"media",field:"title"})).toBe(false);
  });
  it("validates built widgets in the profile",()=>{
    expect(validCustom(sampleCustom())).toBe(true);
    expect(validCustom({layout:"row",blocks:[{id:"x",type:"button",action:{kind:"url",url:"javascript:alert(1)"}}]})).toBe(false);
    const p=defaultProfile();const w={...newWidget("custom"),x:0,y:0};
    p.layouts.standard[0].widgets=[w];p.settings.widgetTemplates=[{id:"t",name:"Mein",custom:sampleCustom()}];
    expect(validateProfile(p).layouts.standard[0].widgets[0].kind).toBe("custom");
    expect(validTemplate({id:"t",name:"",custom:sampleCustom()})).toBe(false);
  });
  it("turns key presses into hotkey combinations",()=>{
    const key=(code:string,key:string,mods:Partial<Record<"ctrlKey"|"altKey"|"shiftKey"|"metaKey",boolean>>={})=>comboFromEvent({code,key,ctrlKey:false,altKey:false,shiftKey:false,metaKey:false,...mods});
    expect(key("KeyM","m",{ctrlKey:true,altKey:true})).toBe("Ctrl+Alt+M");
    expect(key("KeyM","m")).toBeNull();
    expect(key("F13","F13")).toBe("F13");
    expect(key("ArrowRight","ArrowRight",{ctrlKey:true})).toBe("Ctrl+Right");
    expect(validCombo("Ctrl+Alt+M")).toBe(true);expect(validCombo("Ctrl+<script>")).toBe(false);
  });
});

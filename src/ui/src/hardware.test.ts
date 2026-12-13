import {describe,it,expect} from "vitest";
import {processorTemperature,graphicsTemperature,defaultSensorIds} from "./hardware";
import type {Sensor} from "./types";
const sensor=(id:string,name:string,value:number|null,kind="Temperature",group="CPU"):Sensor=>({id,name,value,kind,group,unit:"°C"});
describe("hardware mapping",()=>{
  it("uses valid CPU temperature values without mistaking TjMax distance or GPU readings for CPU temperature",()=>{
    const readings=[sensor("/intelcpu/0/temperature/0","CPU Package",null),sensor("/intelcpu/0/temperature/1","Distance to TjMax",35),sensor("/gpu-amd/0/temperature/0","GPU Core",60),sensor("/intelcpu/0/temperature/2","Core Max",52)];
    expect(processorTemperature(readings)?.value).toBe(52);
    expect(processorTemperature(readings.slice(0,3))).toBeUndefined();
  });
  it("prefers package/Tdie readings and keeps GPU hotspot identity",()=>{
    expect(processorTemperature([sensor("/amdcpu/0/temperature/1","Core Max",50),sensor("/amdcpu/0/temperature/0","CPU (Tctl/Tdie)",54)])?.value).toBe(54);
    expect(graphicsTemperature([sensor("/gpu-amd/0/temperature/0","GPU Hot Spot",70,"Temperature","GPU")],"GPU")?.name).toBe("GPU Hot Spot");
  });
  it("prefers the AMD die temperature over Tctl and the CCDs (sensor names as LibreHardwareMonitor lists them)",()=>{
    const amd=(n:number,name:string,value:number|null)=>sensor(`/amdcpu/0/temperature/${n}`,name,value);
    // Ryzen 7 1800X: Tctl runs 20 °C above the die and comes first in the list.
    expect(processorTemperature([amd(0,"Core (Tctl)",75),amd(1,"Core (Tdie)",55),amd(3,"CCD1 (Tdie)",53)])?.name).toBe("Core (Tdie)");
    // Ryzen 9 7950X (Zen 4, two CCDs): the control temperature first, then the hottest CCD.
    const zen4=[amd(3,"CCD1 (Tdie)",58),amd(4,"CCD2 (Tdie)",55),amd(11,"CCDs Max (Tdie)",58),amd(12,"CCDs Average (Tdie)",56.5)];
    expect(processorTemperature([...zen4,amd(2,"Core (Tctl/Tdie)",62)])?.value).toBe(62);
    expect(processorTemperature(zen4)?.name).toBe("CCDs Max (Tdie)");
    // Ryzen 7 5700X without a value for Tctl/Tdie (the host emptied an impossible 0 °C): its only CCD.
    expect(processorTemperature([amd(2,"Core (Tctl/Tdie)",null),amd(3,"CCD1 (Tdie)",48)])?.value).toBe(48);
    expect(processorTemperature([amd(2,"Core (Tctl/Tdie)",null)])).toBeUndefined();
    // Without a die temperature, Tctl (the value the fans follow) comes before a single CCD.
    expect(processorTemperature([amd(0,"Core (Tctl)",70),amd(3,"CCD1 (Tdie)",49)])?.name).toBe("Core (Tctl)");
  });
  it("discovers discrete GPUs across vendors and keeps a missing GPU explicitly unavailable",()=>{
    expect(defaultSensorIds([sensor("/gpu-intel/0/load/0","GPU Core",10,"Load"),sensor("/gpu-nvidia/0/load/0","GPU Core",30,"Load")])[1]).toBe("/gpu-nvidia/0/load/0");
    expect(defaultSensorIds([])[1]).toBe("unavailable/gpu/load");
  });
  it("prefers the graphics card over the integrated Radeon of a Ryzen processor",()=>{
    const memory=(id:string,value:number)=>({...sensor(id,"GPU Memory Total",value,"SmallData","GPU"),unit:"MB"});
    // LibreHardwareMonitor lists AMD adapters first: the iGPU must not win only because of its position.
    const ryzenWithNvidia=[sensor("/gpu-amd/0/load/0","GPU Core",5,"Load"),memory("/gpu-amd/0/smalldata/2",512),sensor("/gpu-nvidia/0/load/0","GPU Core",40,"Load"),memory("/gpu-nvidia/0/smalldata/2",12288)];
    expect(defaultSensorIds(ryzenWithNvidia)[1]).toBe("/gpu-nvidia/0/load/0");
    const ryzenWithRadeon=[sensor("/gpu-amd/0/load/0","GPU Core",5,"Load"),memory("/gpu-amd/0/smalldata/2",2048),sensor("/gpu-amd/1/load/0","GPU Core",60,"Load"),memory("/gpu-amd/1/smalldata/2",16384)];
    expect(defaultSensorIds(ryzenWithRadeon)[1]).toBe("/gpu-amd/1/load/0");
  });
});

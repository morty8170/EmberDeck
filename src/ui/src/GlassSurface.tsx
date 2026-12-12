import {forwardRef, useEffect, useId, useImperativeHandle, useRef, useState, useSyncExternalStore, type CSSProperties, type HTMLAttributes, type PointerEvent} from "react";
import {useProfile} from "./DeckContext";

import {glassDisplacement, glassQuality, subscribeGlassQuality} from "./glass";

// Light reflex under the pointer: at most one style write per frame for all cards (until 0.25 every pointer event
// wrote two style properties and repainted the card with its filter), and none with less motion or paused decoration.
let lightFrame = 0;
let lightTarget: {element: HTMLElement; x: number; y: number} | null = null;
function moveLight(event: PointerEvent<HTMLDivElement>) {
  const element = event.currentTarget;
  if (element.closest(".reduce-motion, .fx-paused")) return;
  lightTarget = {element, x: event.clientX, y: event.clientY};
  if (lightFrame) return;
  lightFrame = requestAnimationFrame(() => {
    lightFrame = 0;
    const target = lightTarget; lightTarget = null;
    if (!target?.element.isConnected) return;
    const bounds = target.element.getBoundingClientRect();
    target.element.style.setProperty("--light-x", `${(target.x - bounds.left) / bounds.width * 100}%`);
    target.element.style.setProperty("--light-y", `${(target.y - bounds.top) / bounds.height * 100}%`);
  });
}

// Lens textures depend only on size and radius. Building one costs up to 512 x 512 pixels plus a PNG
// encode, so switching views (about ten cards at once) used to stall a frame. Textures are cached by
// their dimensions, and new ones are built one per animation frame instead of all in the same frame.
const textures=new Map<string,string>();
const queue:(()=>void)[]=[];
let draining=false;
function schedule(task:()=>void){
  queue.push(task);
  if(draining)return;draining=true;
  const step=()=>{queue.shift()?.();if(queue.length)requestAnimationFrame(step);else draining=false;};
  requestAnimationFrame(step);
}
function lensTexture(width:number,height:number,radius:number,key:string){
  const cached=textures.get(key);if(cached)return cached;
  const data=glassDisplacement(width,height,radius);
  const canvas=document.createElement("canvas");canvas.width=data.width;canvas.height=data.height;
  const context=canvas.getContext("2d");if(!context)return "";
  const bitmap=context.createImageData(data.width,data.height);bitmap.data.set(data.pixels);
  context.putImageData(bitmap,0,0);
  const url=canvas.toDataURL();
  if(textures.size>120)textures.delete(textures.keys().next().value!);
  textures.set(key,url);return url;
}

export const GlassSurface = forwardRef<HTMLDivElement,HTMLAttributes<HTMLDivElement>>(function GlassSurface({className="",children,style,onPointerMove,onPointerLeave,...props}, forwardedRef) {
  const root=useRef<HTMLDivElement>(null);
  useImperativeHandle(forwardedRef,()=>root.current!);
  const id="glass-"+useId().replace(/[^a-zA-Z0-9_-]/g,"");
  const [texture,setTexture]=useState("");
  const reduced=useProfile().settings.reducedTransparency;
  // Simple glass (glass.ts): no refraction texture, the soft blur below stays.
  const simple=useSyncExternalStore(subscribeGlassQuality,glassQuality)==="simple";
  useEffect(()=>{
    const element=root.current;if(!element||reduced||simple){setTexture("");return;}
    let frame=0,previous="",alive=true;
    const update=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        const {width,height}=element.getBoundingClientRect();
        const radius=parseFloat(getComputedStyle(element).borderRadius)||24;
        const dimensions=`${Math.round(width)}:${Math.round(height)}:${radius}`;
        if(width<2||height<2||dimensions===previous)return;previous=dimensions;
        // Known size: use the cached texture right away; otherwise build it in its own frame.
        const cached=textures.get(dimensions);
        if(cached){setTexture(cached);return;}
        schedule(()=>{if(alive&&previous===dimensions)setTexture(lensTexture(width,height,radius,dimensions));});
      });
    };
    const observer=new ResizeObserver(update);observer.observe(element);update();
    return()=>{alive=false;observer.disconnect();cancelAnimationFrame(frame);};
  },[reduced,simple]);
  return <div {...props} ref={root} className={`glass-surface ${reduced?"glass-opaque":""} ${className}`} data-material={texture&&!reduced?"refractive-glass":"regular-glass"}
    style={{...style,"--glass-lens":texture&&!reduced?`url(#${id})`:"blur(1.25px) saturate(1.12)"} as CSSProperties}
    onPointerMove={event=>{moveLight(event);onPointerMove?.(event);}}
    onPointerLeave={event=>{if(lightTarget?.element===event.currentTarget)lightTarget=null;event.currentTarget.style.removeProperty("--light-x");event.currentTarget.style.removeProperty("--light-y");onPointerLeave?.(event);}}>
    {texture&&<svg className="glass-filter" width="0" height="0" aria-hidden="true"><defs><filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
      <feGaussianBlur in="SourceGraphic" stdDeviation="1.25" result="backdrop"/>
      <feImage href={texture} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="lens"/>
      <feDisplacementMap in="backdrop" in2="lens" scale="7" xChannelSelector="R" yChannelSelector="G" result="refracted"/>
      <feColorMatrix in="refracted" type="saturate" values="1.12"/>
    </filter></defs></svg>}
    {children}
    {/* Theme decoration layer (stitches, snow, HUD corners …), styled per theme in themefx.css. */}
    <i className="surface-decor" aria-hidden="true"/>
  </div>;
});

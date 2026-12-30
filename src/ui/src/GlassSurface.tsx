import {forwardRef, useEffect, useId, useImperativeHandle, useRef, useState, useSyncExternalStore, type CSSProperties, type HTMLAttributes, type PointerEvent} from "react";
import {useProfile} from "./DeckContext";
import { glassOf, interfaceDesign } from "./design/interfaceDesign";

import {glassDisplacement, glassLook, glassMask, glassQuality, subscribeGlassLook, subscribeGlassQuality, subscribeSystemSolid, systemWantsSolid} from "./glass";

// Light reflex under the pointer: at most one style write per frame for all cards (until 0.25 every pointer event
// wrote two style properties and repainted the card with its filter), and none with less motion or paused decoration.
// Classic draws no light (design/dashboard.css); in Glass only the surface's own two layers take it over (styles/glass.css).
let lightFrame = 0;
let lightTarget: {element: HTMLElement; x: number; y: number} | null = null;
function moveLight(event: PointerEvent<HTMLDivElement>) {
  const element = event.currentTarget;
  if (element.closest(".reduce-motion, .fx-paused") || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  lightTarget = {element, x: event.clientX, y: event.clientY};
  if (lightFrame) return;
  lightFrame = requestAnimationFrame(() => {
    lightFrame = 0;
    const target = lightTarget; lightTarget = null;
    if (!target?.element.isConnected) return;
    const bounds = target.element.getBoundingClientRect();
    target.element.style.setProperty("--light-bearing", Math.round(118+50*(target.x-bounds.left)/bounds.width)+"deg");
    target.element.style.setProperty("--light-x", `${(target.x - bounds.left) / bounds.width * 100}%`);
    target.element.style.setProperty("--light-y", `${(target.y - bounds.top) / bounds.height * 100}%`);
  });
}

// Lens textures depend only on size and radius. Building one costs up to 512 x 512 pixels plus a PNG
// encode, so switching views (about ten cards at once) used to stall a frame. Textures are cached by
// their dimensions, and new ones are built one per animation frame instead of all in the same frame.
type Lens={map:string;mask:string};
const textures=new Map<string,Lens>();
const queue:(()=>void)[]=[];
let draining=false;
function schedule(task:()=>void){
  queue.push(task);
  if(draining)return;draining=true;
  const step=()=>{queue.shift()?.();if(queue.length)requestAnimationFrame(step);else draining=false;};
  requestAnimationFrame(step);
}
function picture(data:{width:number;height:number;pixels:Uint8ClampedArray}){
  const canvas=document.createElement("canvas");canvas.width=data.width;canvas.height=data.height;
  const context=canvas.getContext("2d");if(!context)return "";
  const bitmap=context.createImageData(data.width,data.height);bitmap.data.set(data.pixels);
  context.putImageData(bitmap,0,0);
  return canvas.toDataURL();
}
function lensTexture(width:number,height:number,radius:number,key:string):Lens|null{
  const cached=textures.get(key);if(cached)return cached;
  const lens={map:picture(glassDisplacement(width,height,radius)),mask:picture(glassMask(width,height,radius))};
  if(!lens.map||!lens.mask)return null;
  if(textures.size>120)textures.delete(textures.keys().next().value!);
  textures.set(key,lens);return lens;
}

type SurfaceProps = HTMLAttributes<HTMLDivElement> & { "data-card"?: import("./types").CardStyle };
export const GlassSurface = forwardRef<HTMLDivElement,SurfaceProps>(function GlassSurface({className="",children,style,onPointerMove,onPointerLeave,...props}, forwardedRef) {
  const root=useRef<HTMLDivElement>(null);
  useImperativeHandle(forwardedRef,()=>root.current!);
  const id="glass-"+useId().replace(/[^a-zA-Z0-9_-]/g,"");
  const [texture,setTexture]=useState<Lens|null>(null);
  const settings=useProfile().settings;
  const cardStyle=props["data-card"];
  const reduced=settings.reducedTransparency;
  const glass=interfaceDesign(settings.interfaceDesign)==="glass";
  const lens=glass && /(?:^| )(?:widget|deck-dock)(?: |$)/.test(className)
    && typeof CSS!=="undefined" && CSS.supports?.("backdrop-filter","url(#lens)")
    && !/Firefox|AppleWebKit(?!.*(?:Chrome|Chromium|Edg)\/)/.test(navigator.userAgent);
  // Simple glass (glass.ts): no refraction texture, the soft blur below stays.
  const simple=useSyncExternalStore(subscribeGlassQuality,glassQuality)==="simple";
  // Solid surfaces (the person's or Windows' choice): nothing to refract, so no texture and no filter either.
  const solid=useSyncExternalStore(subscribeSystemSolid,systemWantsSolid)||reduced;
  const look=useSyncExternalStore(subscribeGlassLook,glassLook);
  useEffect(()=>{
    const element=root.current;
    if(!element||solid||simple||!lens||element.closest(".library-stage,.library-preview-box,.app[data-style=flat]")||
      !element.matches(".deck-dock,[data-card=glass],.app[data-cards=glass] .widget:not([data-card])")){
      setTexture(null);return;
    }
    let frame=0,previous="",alive=true;
    const update=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        const {width,height}=element.getBoundingClientRect();
        const radius=parseFloat(getComputedStyle(element).borderTopLeftRadius)||0;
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
  },[solid,simple,lens,look,cardStyle]);
  const active=!!texture&&lens&&!solid&&!simple;
  return <div {...props} ref={root} className={`glass-surface ${reduced?"glass-opaque":""} ${className}`} data-material={active?"refractive-glass":"regular-glass"}
    style={{...style,"--glass-lens":active?`url(#${id}) var(--pane-light,)`:"blur(1.25px) saturate(1.12)"} as CSSProperties}
    onPointerMove={event=>{if(glass)moveLight(event);onPointerMove?.(event);}}
    onPointerLeave={event=>{if(lightTarget?.element===event.currentTarget)lightTarget=null;event.currentTarget.style.removeProperty("--light-bearing");event.currentTarget.style.removeProperty("--light-x");event.currentTarget.style.removeProperty("--light-y");onPointerLeave?.(event);}}>
    {/* Adapted from liquid-glass-react 1.1.1, Max Rovensky, MIT (licenses/liquid-glass-react.txt).
        Split the colour channels only on the rounded rim, with one continuous, unstretched centre. */}
    {active&&<svg className="glass-filter" width="0" height="0" aria-hidden="true"><defs><filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
      <feImage href={texture.map} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="lens"/>
      <feDisplacementMap in="SourceGraphic" in2="lens" scale="-88" xChannelSelector="R" yChannelSelector="G"/>
      <feColorMatrix values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red"/>
      <feDisplacementMap in="SourceGraphic" in2="lens" scale="-83.25" xChannelSelector="R" yChannelSelector="G"/>
      <feColorMatrix values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="green"/>
      <feDisplacementMap in="SourceGraphic" in2="lens" scale="-78.5" xChannelSelector="R" yChannelSelector="G"/>
      <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="blue"/>
      <feBlend in="green" in2="blue" mode="screen"/>
      <feBlend in2="red" mode="screen"/>
      <feGaussianBlur stdDeviation=".82" result="bent"/>
      <feImage href={texture.mask} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="mask"/>
      <feComposite in="bent" in2="mask" operator="in" result="edge"/>
      <feGaussianBlur in="SourceGraphic" stdDeviation={glassOf(settings.glassStrength).blur} edgeMode="duplicate" result="center"/>
      <feComposite in="edge" in2="center" operator="over"/>
    </filter></defs></svg>}
    {children}
    {/* Theme decoration layer (rim, snow, HUD corners …), styled per theme in themefx.css. */}
    <i className="surface-decor" aria-hidden="true"/>
  </div>;
});

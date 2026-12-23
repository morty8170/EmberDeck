import { useId, useRef, type CSSProperties } from "react";
import { useModule } from "./lazyPart";
import { isScene, lateScene, SceneArt, sceneCatalog } from "./Scenes";
import type { Scheme } from "./types";
import { localize, msg } from "./i18n";

export const backgroundCatalog = {
  dusk: {name: msg("Dämmerung"), description: msg("Ein ruhiger Horizont mit weichem Licht.")},
  peaks: {name: msg("Berge"), description: msg("Mehrere Bergketten in deiner Akzentfarbe.")},
  dunes: {name: msg("Dünen"), description: msg("Sanfte, geschwungene Sandflächen.")},
  mist: {name: msg("Nebel"), description: msg("Weiche Lichtinseln und viel Ruhe.")},
  silk: {name: msg("Seide"), description: msg("Fließende Falten mit feinen Lichtkanten.")},
  arcs: {name: msg("Lichtbögen"), description: msg("Großzügige, dezente Lichtkurven.")},
  facets: {name: msg("Geometrie"), description: msg("Räumlich abgestufte, breite Flächen.")},
  graphite: {name: msg("Graphit"), description: msg("Dunkle Struktur mit zurückhaltender Farbe.")},
  black: {name: msg("Schwarz"), description: msg("Reines Schwarz, schont OLED-Panels.")},
  ...sceneCatalog,
} as const;
for (const entry of Object.values(backgroundCatalog)) localize(entry, ["name", "description"]);
export type BackgroundId = keyof typeof backgroundCatalog;

/**
 * Motion hook for one layer. The animation itself lives in CSS (`.wall-motion`) and only runs
 * on the dashboard wallpaper, never in the gallery previews. Durations are long on purpose:
 * the movement should be noticed only when looking for it.
 */
const motion = (name: string, seconds: number, extra: Record<string, string | number> = {}) => ({
  className: `wl wl-${name}`,
  // 0.6: about 40 % quicker than the base durations below.
  style: { "--d": `${Math.round(seconds * 0.6)}s`, ...extra } as CSSProperties,
});

/** The classic motifs follow the accent; theme scenes are illustrations with a light and a dark version. */
export function BackgroundArt({id: chosen, scheme: chosenScheme = "dark"}: {id: BackgroundId; scheme?: Scheme}) {
  // A scene whose drawing loads first: the picture before it stays until then (at the very first, the plain ground), so
  // changing the theme never blinks.
  const late = lateScene(chosen), ready = !!useModule(late) || !late;
  const shown = useRef<{id?: BackgroundId; scheme: Scheme}>({scheme: chosenScheme});
  if (ready) shown.current = {id: chosen, scheme: chosenScheme};
  const {id = "", scheme} = shown.current;
  const key = "wall-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const gradient = `url(#${key}-light)`;
  const fade = `url(#${key}-fade)`;
  return <svg className="background-art" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <radialGradient id={`${key}-light`} cx="65%" cy="30%" r="85%"><stop stopColor="var(--wall-a)"/><stop offset=".5" stopColor="var(--wall-b)"/><stop offset="1" stopColor="var(--wall-base)"/></radialGradient>
      <linearGradient id={`${key}-fade`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="var(--wall-a)" stopOpacity=".8"/><stop offset=".5" stopColor="var(--wall-b)"/><stop offset="1" stopColor="var(--wall-base)"/></linearGradient>
      <radialGradient id={key+"-sky"} cx=".6" cy=".35" r=".82">
        <stop stopColor="var(--wall-a)" /><stop offset=".24" stopColor="var(--wall-b)"/>
        <stop offset=".68" stopColor="#333341"/><stop offset="1" stopColor="var(--wall-base)"/>
      </radialGradient>
      <linearGradient id={key+"-ridge"} x2=".22" y2="1">
        <stop stopColor="var(--wall-a)" stopOpacity=".78"/><stop offset=".18" stopColor="var(--wall-b)"/>
        <stop offset="1" stopColor="var(--wall-base)"/>
      </linearGradient>
      <pattern id={`${key}-grain`} width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".6" fill="white" opacity=".1"/></pattern>
    </defs>
    {isScene(id) ? <SceneArt id={id} k={key} scheme={scheme}/> : <rect width="1600" height="1000" fill={id === "black" ? "#000" : "var(--wall-base)"}/>}
    {id === "dusk" && <g>
      <rect width="1600" height="1000" fill={"url(#"+key+"-sky)"} {...motion("breathe", 38, {"--o1": .82, "--o2": 1})}/>
      <path d="M-80 638C170 535 290 577 512 509S835 414 1055 498 1400 588 1680 426V1010H-80Z" fill={fade} opacity=".82" {...motion("drift-a", 72)}/>
      <path d="M-80 694C165 748 345 643 554 624S891 710 1107 656 1423 487 1680 531V1010H-80Z" fill={`url(#${key}-ridge)`} {...motion("drift-b", 56)}/>
      <path d="M-80 845C203 714 431 795 662 832S1000 862 1228 750 1508 699 1680 711V1010H-80Z" fill="var(--wall-c)" {...motion("drift-c", 44)}/>
      <path d="M-80 932C235 864 500 972 835 885S1374 804 1680 908V1010H-80Z" fill="var(--wall-base)" opacity=".8"/>
    </g>}
    {id === "peaks" && <><rect width="1600" height="1000" fill={gradient} {...motion("breathe", 40, {"--o1": .8, "--o2": 1})}/>
      <path d="M0 590 120 520 230 570 440 320 590 465 720 410 900 600 1080 395 1200 470 1410 270 1600 440V1000H0Z" fill="var(--wall-b)" {...motion("drift-a", 80)}/>
      <path d="M0 750 260 590 440 680 650 540 850 725 1100 595 1340 690 1600 520V1000H0Z" fill="var(--wall-c)" {...motion("drift-b", 60)}/>
      <path d="M0 900 280 780 560 880 900 730 1200 870 1600 740V1000H0Z" fill="var(--wall-base)" {...motion("drift-c", 46)}/></>}
    {id === "dunes" && <><rect width="1600" height="1000" fill={gradient} {...motion("breathe", 42, {"--o1": .85, "--o2": 1})}/>
      <path d="M-100 560C400 130 770 920 1700 380V1100H-100Z" fill={fade} {...motion("drift-b", 64)}/>
      <path d="M-100 740C420 360 970 1080 1700 620V1100H-100Z" fill="var(--wall-c)" {...motion("drift-a", 50)}/>
      <path d="M-100 900C600 660 960 1040 1700 790" fill="none" stroke="var(--wall-a)" strokeWidth="3" opacity=".28" {...motion("shimmer", 18, {"--o1": .12, "--o2": .34})}/></>}
    {id === "mist" && <><rect width="1600" height="1000" fill={gradient}/>
      <ellipse cx="250" cy="700" rx="900" ry="420" fill={gradient} opacity=".65" {...motion("float", 84)}/>
      <ellipse cx="1500" cy="100" rx="900" ry="500" fill={gradient} opacity=".4" {...motion("float-r", 96)}/>
      <path d="M-100 800Q700 300 1700 750V1100H-100Z" fill="var(--wall-c)" opacity=".35" {...motion("drift-a", 62)}/></>}
    {id === "silk" && <><rect width="1600" height="1000" fill="var(--wall-c)"/>
      <path d="M-250 1100C100 250 700 1000 850-100H1600C900 700 1700 900 900 1100Z" fill={fade} {...motion("sway", 70)}/>
      <path d="M200 1100C900 500 450 250 1100-100" fill="none" stroke="var(--wall-a)" strokeWidth="7" opacity=".35" {...motion("shimmer", 22, {"--o1": .18, "--o2": .42})}/>
      <path d="M850 1100C1600 500 1000 330 1700-50" fill="none" stroke="var(--wall-a)" strokeWidth="110" opacity=".08" {...motion("drift-b", 54)}/></>}
    {id === "arcs" && <><rect width="1600" height="1000" fill={gradient} {...motion("breathe", 44, {"--o1": .82, "--o2": 1})}/>
      <g {...motion("turn", 90)}>{[0,1,2,3].map(i=><ellipse key={i} cx="1350" cy="1250" rx={650+i*170} ry={710+i*110} transform="rotate(-22 1350 1250)" fill="none" stroke="var(--wall-a)" strokeWidth={i===1?80:3} opacity={i===1?.1:.22}/>)}</g></>}
    {id === "facets" && <><rect width="1600" height="1000" fill={gradient}/>
      <path d="M0 0 900 0 300 1000H0Z" fill="var(--wall-c)" opacity=".7"/>
      <path d="M900 0 1600 0 950 680 300 1000Z" fill={fade} opacity=".45" {...motion("breathe", 34, {"--o1": .3, "--o2": .58})}/>
      <path d="M1600 0 1600 1000 950 680Z" fill="var(--wall-b)" opacity=".65" {...motion("breathe-r", 48, {"--o1": .48, "--o2": .78})}/>
      <path d="M300 1000 950 680 1600 1000Z" fill="var(--wall-base)" opacity=".7"/></>}
    {id === "graphite" && <><rect width="1600" height="1000" fill={gradient} opacity=".32" {...motion("breathe", 46, {"--o1": .24, "--o2": .4})}/>
      <path d="M-1600 2100 2900-2200" stroke="var(--wall-a)" strokeWidth="270" opacity=".035" {...motion("slide", 80)}/>
      <rect width="1600" height="1000" fill={`url(#${key}-grain)`}/></>}
  </svg>;
}

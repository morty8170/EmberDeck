// The live preview of a phone or tablet: the real phone page (remote.html#preview) in a frame with exactly the device's CSS
// viewport, because its frame, dialogs, text size and grid follow media queries and the window size (a scaled container
// would show something else), inside a drawn phone or tablet (DeviceBezel.tsx), the whole drawing scaled into the free
// space with a CSS transform. The panel feeds it (previewHost.ts) and tells it the safe area of the drawn frame. It is
// always inert: a tap or a key never operates the widgets shown. The studio arranges them in a layer of the panel's own
// document over it (devices/studio/StageOverlay.tsx).
// Render one PreviewFrame at a time: all previews share the host's lease holder "preview" (see previewHost.ts).
import "../locales/en-remote-pc";
// Its styles come with the preview (the studio and the setup load it when first needed), not with the start;
// before bezel.css (DeviceBezel.tsx), as when they were global.
import "../styles/preview.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LoaderCircle, RotateCcw } from "lucide-react";
import { call, subscribe } from "../bridge";
import type { Command } from "../commands";
import { useDeckStatus, useProfile, useSnapshotStore } from "../DeckContext";
import { useElementSize } from "../featureHooks";
import { t } from "../i18n";
import { PREVIEW_MARKER } from "../remote/pageRole";
import type { Profile } from "../types";
import { bezelGeometry } from "./bezel";
import { DeviceBezel } from "./DeviceBezel";
import { fitScale, type DeviceSize, type PreviewOrientation } from "./deviceSizes";
import { createPreviewHost, PREVIEW_SRC, type PreviewConfig, type PreviewHost, type PreviewRights, type PreviewScope } from "./previewHost";

export interface PreviewFrameProps {
  /** Whose pages are shown: with another one the page starts over (no message, open sheet or counter stays). */
  device?: string;
  /** The device layout to show (profile.deviceLayouts); null: none chosen. */
  layoutId: string | null;
  /** CSS viewport in portrait (deviceSizes, fromDevice); its look and what the device said about its screen choose the frame
   * drawn around it (bezel.ts). */
  size: DeviceSize;
  orientation: PreviewOrientation;
  /** The device's data areas: the preview gets the state cut like the device's. */
  scopes: readonly PreviewScope[];
  /** A paired device's tier, name and grants: "Nur ansehen" shows volumes read-only, launch tiles and PC actions show
   * live as on the device, refusals name the same way (previewHost.ts). None: a typical size without a device. */
  rights?: PreviewRights;
  /** Inspect the device without altering its CSS viewport or its stored layout. */
  enlarged?: boolean;
  /** The profile to show instead of the saved one: the setup previews the Start dashboard it will create at the end, the
   * studio the device's pages as they are on its stage. */
  profile?: Profile;
  /** On the studio's stage: the page of the Start view to keep showing (null: as on the device). */
  stage?: number | null;
  /** The frame once its page has drawn, null when it starts over: the studio reads where its cards lie. */
  onFrame?: (frame: HTMLIFrameElement | null) => void;
}

// The typed overloads of call check each caller; the preview forwards commands it checked itself (previewReads).
const hostCall = call as unknown as (method: Command, args: unknown) => Promise<unknown>;
/** Room on each side of the drawing for its shadow (CSS pixels of the panel; bezel.css keeps the shadow within it). */
const SHADOW_ROOM = 8;
/** A page that has not started after this long counts as failed: the preview says so and offers to load it again. */
export const PREVIEW_START_MS = 10_000;

export function PreviewFrame({ device, layoutId, size, orientation, scopes, rights, enlarged = false, profile: override, stage = null, onFrame }: PreviewFrameProps) {
  const saved = useProfile();
  const profile = override ?? saved;
  const store = useSnapshotStore();
  const { version, app } = useDeckStatus();
  const space = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const host = useRef<PreviewHost | null>(null);
  const bezel = bezelGeometry(size, orientation);
  const { insets, screen: shown } = bezel;
  const config = (): PreviewConfig => ({ device, profile, layoutId, scopes, rights, version, app, insets, stage });
  const latest = useRef<PreviewConfig>(config());
  // Until the page has started and had a moment to draw, a calm surface stands in for the black screen; a page that never
  // starts (its file missing, a script error) is said after PREVIEW_START_MS, with "Neu laden" (a fresh frame).
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useLayoutEffect(() => { latest.current = config(); });
  useEffect(() => {
    let paint = 0;
    setReady(false);
    setFailed(false);
    const timer = window.setTimeout(() => {
      setFailed(true);
      if (typeof reportError === "function") reportError(new Error("The live preview did not start."));
    }, PREVIEW_START_MS);
    const created = createPreviewHost({
      target: () => frame.current?.contentWindow ?? null,
      events: window,
      store,
      call: hostCall,
      onSpectrum: (listener) => subscribe("spectrum", listener),
      onStarted: () => { window.clearTimeout(timer); setFailed(false); paint = window.requestAnimationFrame(() => setReady(true)); },
    }, latest.current);
    host.current = created;
    return () => { window.clearTimeout(timer); window.cancelAnimationFrame(paint); created.dispose(); host.current = null; };
  }, [store, attempt]);
  const scopeKey = scopes.join(",");
  const rightsKey = rights ? `${rights.name}|${rights.tier}|${rights.haScripts}|${rights.pcActions}|${rights.pcControl}|${rights.discordControl}|${rights.agentApprovals}|${rights.files}` : "";
  const insetsKey = `${insets.top},${insets.right},${insets.bottom},${insets.left}`;
  useEffect(() => { host.current?.configure(latest.current); }, [device, profile, layoutId, scopeKey, rightsKey, version, app, insetsKey, stage]);
  useEffect(() => { onFrame?.(ready ? frame.current : null); }, [ready, onFrame]);

  const box = useElementSize(space);
  const fit = fitScale(bezel.width, bezel.height, box.width - 2 * SHADOW_ROOM, box.height - 2 * SHADOW_ROOM);
  const scale = enlarged ? fit * 1.65 : fit;
  const label = t("Live-Vorschau ({width} × {height})", { width: shown.width, height: shown.height });
  return (
    <div ref={space} className="preview-frame" data-enlarged={enlarged || undefined}>
      <div className="preview-device" data-loading={ready ? undefined : ""} style={{ width: bezel.width * scale, height: bezel.height * scale }} role="img" aria-label={label}>
        <DeviceBezel geometry={bezel} scale={scale}>
          {/* Same origin as the panel (its data comes by postMessage); the sandbox still keeps it from navigating the
              panel, opening windows, sending forms or showing dialogs. */}
          {/* The marker tells the page it is this preview (remote/pageRole.ts): any other frame at this address stays empty. */}
          <iframe key={attempt} ref={frame} src={PREVIEW_SRC} title={label} sandbox="allow-scripts allow-same-origin" {...{ [PREVIEW_MARKER]: "" }}
            inert tabIndex={-1}
            style={{ width: shown.width, height: shown.height }} />
          {/* In the drawn screen, at the panel's own text size (bezel.css). */}
          {!ready && <div className="preview-loading" role={failed ? undefined : "status"}>
            {!failed && <><LoaderCircle className="spin" size={22} aria-hidden="true" />{t("Vorschau wird geladen …")}</>}</div>}
        </DeviceBezel>
      </div>
      {/* Outside the drawing (an image for assistive technology), so the button can be reached. */}
      {!ready && failed && <div className="preview-failed" role="alert">
        <span>{t("Die Vorschau ließ sich nicht starten.")}</span>
        <button className="secondary-button" onClick={() => setAttempt((n) => n + 1)}><RotateCcw size={16} aria-hidden="true" />{t("Neu laden")}</button>
      </div>}
    </div>
  );
}

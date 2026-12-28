import { useEffect, useEffectEvent } from "react";
import { call, nativeAvailable, subscribe } from "../bridge";
import { useDeckActions, useSnapshotStore } from "../DeckContext";
import { keyInProfile, setHotkeyStatus } from "../hotkeys";
import { hostRole } from "../transport";
import type { Mode, Profile } from "../types";
import { runHotkeyAction } from "./hotkeyActions";

/** Global hotkeys: the host registers the bindings (again whenever they change) and reports each press; what happens
 * is decided in hotkeyActions.ts. Buttons from the widget builder and long presses (window event "emberdeck:action")
 * run the same actions; a tap on "lock" asks first like the PC tiles (`startPower`), while the global hotkey stays
 * immediate, like Win+L. The live data is read at the moment of the press, so App does not render for it. */
export function useHotkeys({ ready, profile, mode, selectMode, startPower }: {
  ready: boolean;
  profile: Profile;
  mode: Mode;
  selectMode: (mode: Mode) => void;
  startPower: (action: "lock") => void;
}) {
  const { run, toast, update } = useDeckActions();
  const store = useSnapshotStore();
  const hotkeySettings = profile.settings.hotkeys;
  // A binding for an action of a later version stays in the profile, but takes no key from Windows (newer.ts).
  const hotkeyKey = JSON.stringify(Object.fromEntries(Object.entries(hotkeySettings?.enabled ? hotkeySettings.bindings : {}).filter(([action]) => keyInProfile(action))));
  useEffect(() => {
    // Global hotkeys are the PC's keyboard: registered by the panel only, never by a phone or the preview.
    if (!ready || !nativeAvailable() || hostRole() !== "panel") return;
    // A refusal is logged by the host ("command"); the shortcut settings then keep the last status they know.
    void call("hotkeys.set", { bindings: JSON.parse(hotkeyKey) }).then(setHotkeyStatus).catch(() => undefined);
  }, [ready, hotkeyKey]);
  const onAction = useEffectEvent((action: string) => runHotkeyAction(action, { snapshot: store.get(), profile, mode, run, toast, update, selectMode, store }));
  const onLock = useEffectEvent(() => startPower("lock"));
  useEffect(() => subscribe("hotkey", ({ action }) => onAction(action)), []);
  useEffect(() => {
    // Builder buttons and hold actions run PC actions; a device never gets them (pc-only, remote/remoteSupport.ts).
    if (hostRole() !== "panel") return;
    const listener = (event: Event) => {
      const action = (event as CustomEvent<string>).detail;
      if (action === "lock") onLock(); else onAction(action);
    };
    window.addEventListener("emberdeck:action", listener);
    return () => window.removeEventListener("emberdeck:action", listener);
  }, []);
}

/** Keys of the layout editor: Ctrl+Z undoes, Ctrl+Shift+Z and Ctrl+Y redo (only while editing); Escape leaves the
 * editor while no dialog, widget settings or approval is open. Text fields keep their own keys. */
export function useEditorKeys(editing: boolean, overlayOpen: boolean, setEditing: (editing: boolean) => void) {
  const { undo, redo } = useDeckActions();
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("input,textarea,select")
      )
        return;
      if (editing && event.ctrlKey && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      }
      if (editing && event.ctrlKey && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
      }
      if (event.key === "Escape" && !overlayOpen)
        setEditing(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [editing, undo, redo, overlayOpen, setEditing]);
}

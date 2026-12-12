import { useEffect, useEffectEvent } from "react";
import { call, nativeAvailable, subscribe } from "../bridge";
import { useDeckActions, useSnapshotStore } from "../DeckContext";
import { setHotkeyStatus } from "../hotkeys";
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
  const hotkeyKey = JSON.stringify(hotkeySettings?.enabled ? hotkeySettings.bindings : {});
  useEffect(() => {
    if (!ready || !nativeAvailable()) return;
    // A refusal is logged by the host ("command"); the shortcut settings then keep the last status they know.
    void call<Record<string, string>>("hotkeys.set", { bindings: JSON.parse(hotkeyKey) }).then(setHotkeyStatus).catch(() => undefined);
  }, [ready, hotkeyKey]);
  const onAction = useEffectEvent((action: string) => runHotkeyAction(action, { snapshot: store.get(), profile, mode, run, toast, update, selectMode }));
  const onLock = useEffectEvent(() => startPower("lock"));
  useEffect(() => subscribe<{ action: string }>("hotkey", ({ action }) => onAction(action)), []);
  useEffect(() => {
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

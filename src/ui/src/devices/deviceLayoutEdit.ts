// What "Handy & Tablet" (studio/) changes for one paired device, and where it goes: the layout (hidden widgets, text size,
// orientation, automatic views, start page, standby) is part of the profile (update, profile.deviceLayouts), the device's
// own values (name, rights, data areas, the layout it uses) live on the PC in remote-devices.bin (remote.device.set).
// A device without a layout of its own shows the Start dashboard with its form's defaults; its first change creates a
// layout for it and assigns it. The phone never writes either: the host sends it the new profile or assignment.
//
// No layout is left behind, and none is lost silently (ruling R31): until the host confirms an assignment, the new
// layout counts as the device's (a second change goes into it instead of creating another one); a refused assignment
// takes the new layout out of the profile again; a layout this window made for a device goes when that device leaves it,
// no other uses it and it is still automatic; any other layout – also one given its own pages – stays until it is
// deleted on purpose ("Layout löschen", only unused ones).
// Every removal says so with "Rückgängig". One instance per window (it holds the assignments on their way and
// the layouts it made), handed to the parts that change a device.
import "../locales/en-remote-pc";
import { useCallback, useLayoutEffect, useReducer, useRef } from "react";
import type { CommandArgs, RemoteDeviceInfo, RemoteStatus } from "../commands";
import { useDeckActions, useProfile } from "../DeckContext";
import { maxDeviceLayouts, newDeviceLayout } from "../deviceLayouts";
import { msg, t } from "../i18n";
import type { DeviceLayout, Profile } from "../types";

/** At the limit of 8 layouts: with the way out (studio/settings/LayoutGroup.tsx lists every unused layout for deleting
 * then, also those of the other form). */
export const layoutLimitText = msg("Höchstens 8 Geräte-Layouts sind möglich. Ein ungenutztes löschst du unter „Einstellungen“ → „Layout“.");

/** What remote.device.set changes besides the device's id. */
export type DeviceChange = Omit<CommandArgs<"remote.device.set">, "id">;
/** What a device keeps of its look outside its layout. */
type OwnLook = Pick<DeviceChange, "interfaceDesign" | "preferredOrientation">;
/** The look as `before` had it, for every part the device still shows as `now` left it (a later choice stays). */
const lookBack = (device: RemoteDeviceInfo, now: OwnLook, before: OwnLook): OwnLook =>
  Object.fromEntries((Object.keys(now) as (keyof OwnLook)[]).filter((key) => (device[key] ?? null) === now[key]).map((key) => [key, before[key]]));

/** The layout a device uses: the one assigned to it when the profile has it, else null (Start dashboard, defaults). */
export function layoutOfDevice(profile: Profile, device: Pick<RemoteDeviceInfo, "layoutId">): DeviceLayout | null {
  return device.layoutId ? profile.deviceLayouts?.find((layout) => layout.id === device.layoutId) ?? null : null;
}

/** How many paired devices use the layout. */
export const devicesUsing = (devices: readonly RemoteDeviceInfo[], layoutId: string) =>
  devices.filter((device) => device.layoutId === layoutId).length;

/** The hidden widgets with one widget hidden or shown again (a new list; the order of the others stays). */
export function withHidden(hidden: readonly string[], widgetId: string, hide: boolean): string[] {
  const rest = hidden.filter((id) => id !== widgetId);
  return hide ? [...rest, widgetId] : rest;
}

/** A layout name from the device name (layouts take up to 60 characters, device names 40). */
const layoutName = (device: RemoteDeviceInfo, profile: Profile) =>
  device.name.trim().slice(0, 60) || t("Geräte-Layout {v}", { v: (profile.deviceLayouts?.length ?? 0) + 1 });

const isStatus = (value: unknown): value is RemoteStatus => !!value && typeof value === "object" && Array.isArray((value as RemoteStatus).devices);

export type DeviceEdit = ReturnType<typeof useDeviceEdit>;

/**
 * Changes for the device shown. `take` gets the status the host answers with (devices/useRemoteStatus.ts). A change the
 * profile or the host refuses shows its reason as a toast (DeckActions) and leaves the profile as it was.
 */
export function useDeviceEdit(device: RemoteDeviceInfo | null, devices: readonly RemoteDeviceInfo[], take: (status: RemoteStatus | undefined) => unknown) {
  const profile = useProfile();
  const { update, run, toast } = useDeckActions();
  // Assignments sent and not answered yet: device id → the layout id it gets (null: none). Read synchronously, so a
  // second change right after the first one sees it; a render follows every change of it.
  const pending = useRef(new Map<string, string | null>());
  const [, rendered] = useReducer((n: number) => n + 1, 0);
  // The newest profile and device list for handlers that run before the next render.
  const latest = useRef({ profile, devices });
  useLayoutEffect(() => { latest.current = { profile, devices }; });

  // Layouts this centre made for a device in this session (layout id → device id): only such a layout may go by itself
  // when its device leaves it (ruling R31); any other is kept until it is deleted on purpose.
  const madeHere = useRef(new Map<string, string>());

  /** The layout id the device uses or is about to use. */
  const layoutIdOf = (d: RemoteDeviceInfo) => (pending.current.has(d.id) ? pending.current.get(d.id)! : d.layoutId);
  const layoutId = device ? layoutIdOf(device) : null;
  const layout = layoutId ? profile.deviceLayouts?.find((l) => l.id === layoutId) ?? null : null;
  /** Whether some device uses the layout or is about to (as shown now). */
  const inUse = (id: string) => devices.some((d) => layoutIdOf(d) === id);

  // Which layouts there are and which device uses one is never a step of the undo history: the assignment lives on the
  // host, so undoing only the profile's half would leave a device with a layout that is gone.
  const removeLayout = useCallback((id: string) => {
    update((p) => { if (p.deviceLayouts) p.deviceLayouts = p.deviceLayouts.filter((l) => l.id !== id); }, { history: false });
  }, [update]);

  /** Sends the assignment, with `look` in the same step; true when the host took it. A refused new layout (`created`)
   * leaves the profile again. */
  const assign = useCallback(async (deviceId: string, next: string | null, created?: string, look?: OwnLook) => {
    pending.current.set(deviceId, next);
    rendered();
    const answer = await run("remote.device.set", { id: deviceId, layoutId: next, ...look });
    pending.current.delete(deviceId);
    const ok = isStatus(answer);
    if (ok) take(answer);
    else if (created) { removeLayout(created); madeHere.current.delete(created); }
    rendered();
    return ok;
  }, [removeLayout, run, take]);

  /** Takes a layout out of the profile with "Rückgängig", which puts it back in its place and, with `back`, gives it to
   * that device again – only while the device still has the assignment it got when the layout went (`back.now`); a
   * device that has moved on since keeps its new layout. Undo refuses at the limit of 8 layouts, as creating does.
   * `message`: what the caller just did, instead of the name of the layout that went. */
  const removeWithUndo = (id: string, back?: { deviceId: string; now: string | null; look?: (device: RemoteDeviceInfo) => OwnLook }, message?: string) => {
    const list = latest.current.profile.deviceLayouts ?? [];
    const index = list.findIndex((l) => l.id === id);
    if (index < 0) return;
    const removed = structuredClone(list[index]);
    removeLayout(id);
    madeHere.current.delete(id);
    toast(message ?? t("Layout „{name}“ entfernt.", { name: removed.name }), {
      label: t("Rückgängig"),
      run: () => {
        const layouts = latest.current.profile.deviceLayouts ?? [];
        if (layouts.some((l) => l.id === removed.id)) return;
        if (layouts.length >= maxDeviceLayouts) { toast(t(layoutLimitText)); return; }
        update((p) => {
          const now = [...(p.deviceLayouts ?? [])];
          now.splice(Math.min(index, now.length), 0, removed);
          p.deviceLayouts = now;
        }, { history: false });
        const target = back ? latest.current.devices.find((d) => d.id === back.deviceId) : undefined;
        if (back && target && layoutIdOf(target) === back.now) void assign(back.deviceId, removed.id, undefined, back.look?.(target));
      },
    });
  };

  /** A device value on the PC (name, rights, data areas). */
  const setDevice = useCallback(async (change: DeviceChange) => {
    if (!device) return;
    take(await run("remote.device.set", { id: device.id, ...change }));
  }, [device, run, take]);

  /** Adds `created` to the profile and assigns it to the device; null at the limit of 8 layouts. */
  const addAndAssign = (target: RemoteDeviceInfo, created: DeviceLayout): string | null => {
    if ((latest.current.profile.deviceLayouts?.length ?? 0) >= maxDeviceLayouts) { toast(t(layoutLimitText)); return null; }
    // The profile first: the host then assigns a layout the next profile it sends already holds.
    update((p) => { p.deviceLayouts = [...(p.deviceLayouts ?? []), created]; }, { history: false });
    madeHere.current.set(created.id, target.id);
    void assign(target.id, created.id, created.id);
    return created.id;
  };

  /** Changes one layout by its id, on the newest profile (nothing when it is gone). */
  const editLayout = useCallback((id: string, edit: (layout: DeviceLayout, profile: Profile) => void, options?: { history?: boolean }) => {
    update((p) => { const own = p.deviceLayouts?.find((l) => l.id === id); if (own) edit(own, p); }, options);
  }, [update]);

  /** Changes the device's layout; a device without one gets its own first, with the change already in it. Returns the id
   * of the layout changed (null when none could be made). */
  const changeLayout = (edit: (layout: DeviceLayout) => void): string | null => {
    if (!device) return null;
    const id = layoutIdOf(device);
    // Its layout, also one just created whose assignment is on its way.
    if (id && (pending.current.get(device.id) === id || latest.current.profile.deviceLayouts?.some((l) => l.id === id))) {
      editLayout(id, edit);
      return id;
    }
    const created = newDeviceLayout(device.form, layoutName(device, latest.current.profile));
    edit(created);
    return addAndAssign(device, created);
  };

  /** The layout a change of the device's pages goes into: the one it uses, or a new one that still follows the PC, made
   * and assigned now. Null when none could be made (the message says why). */
  const layoutForPages = (): string | null => {
    if (!device) return null;
    const id = layoutIdOf(device);
    if (id && (pending.current.get(device.id) === id || latest.current.profile.deviceLayouts?.some((l) => l.id === id))) return id;
    return addAndAssign(device, newDeviceLayout(device.form, layoutName(device, latest.current.profile)));
  };

  /** The device as the host named it last (a "Rückgängig" runs long after the render that offered it). */
  const newest = (id: string) => latest.current.devices.find((d) => d.id === id);

  /** "Nur für dieses Gerät": a copy of the shared layout, used by this device only. Returns it (null: none could be
   * made). It says so, with the way back: the device shares the layout again, and the copy goes unless something was
   * changed in it since. */
  const ownCopy = (): DeviceLayout | null => {
    if (!device || !layout) return null;
    const shared = layout.id, created = newDeviceLayout(device.form, layoutName(device, latest.current.profile), layout), untouched = JSON.stringify(created);
    if (!addAndAssign(device, created)) return null;
    toast(t("„{name}“ hat jetzt eine eigene Kopie. Änderungen gelten nur noch für dieses Gerät.", { name: device.name }), { label: t("Rückgängig"), run: () => void (async () => {
      const now = newest(device.id), own = latest.current.profile.deviceLayouts?.find((l) => l.id === created.id);
      if (!now || layoutIdOf(now) !== created.id || !await assign(now.id, shared)) return;
      if (own && JSON.stringify(own) === untouched) { removeLayout(created.id); madeHere.current.delete(created.id); }
    })() });
    return created;
  };

  /** "Layout verwenden": another layout, or none. The one it had stays, unless this centre made it for this device, it is
   * still automatic (own pages are work the person did: an adjusted layout stays until it is deleted on purpose) and no
   * other device uses it (then it goes, with "Rückgängig"). `message` says what happened, with the way back; `look`
   * changes with it. */
  const chooseLayout = async (next: string | null, message?: string, look?: OwnLook) => {
    if (!device) return;
    const before = layoutIdOf(device), had: OwnLook = { interfaceDesign: device.interfaceDesign ?? null, preferredOrientation: device.preferredOrientation ?? null };
    if (before === next && !look) return;
    if (!await assign(device.id, next, undefined, look)) return;
    const lookOf = look && ((d: RemoteDeviceInfo) => lookBack(d, look, had));
    const others = latest.current.devices.filter((d) => d.id !== device.id);
    const adjusted = latest.current.profile.deviceLayouts?.find((l) => l.id === before)?.mode === "custom";
    if (before && before !== next && !adjusted && madeHere.current.get(before) === device.id && !others.some((d) => layoutIdOf(d) === before)) {
      removeWithUndo(before, { deviceId: device.id, now: next, look: lookOf }, message);
    } else if (message) toast(message, { label: t("Rückgängig"), run: () => {
      const now = newest(device.id), there = !before || latest.current.profile.deviceLayouts?.some((l) => l.id === before);
      if (now && there && layoutIdOf(now) === next) void assign(now.id, before, undefined, lookOf?.(now));
    } });
  };

  /** "Einstellungen zurücksetzen": the device as it was right after the pairing – no layout of its own, the PC's design,
   * the side it held last. Its name and its rights stay, own pages stay among the layouts no device uses. */
  const resetDevice = (message: string) => chooseLayout(null, message, { interfaceDesign: null, preferredOrientation: null });

  /** "Layout löschen": a layout no device uses (layouts of removed devices stay, decision A9), with "Rückgängig". */
  const deleteLayout = (id: string) => {
    if (latest.current.devices.some((d) => layoutIdOf(d) === id)) return;
    removeWithUndo(id);
  };

  return { layout, inUse, setDevice, changeLayout, editLayout, layoutForPages, ownCopy, chooseLayout, resetDevice, deleteLayout };
}

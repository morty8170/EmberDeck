// What the device center changes for one paired device, and where it goes: the layout (hidden widgets, text size,
// orientation, automatic views, start page, standby) is part of the profile (update, profile.deviceLayouts), the device's
// own values (name, rights, data areas, the layout it uses) live on the PC in remote-devices.bin (remote.device.set).
// A device without a layout of its own shows the Start dashboard with its form's defaults; its first change creates a
// layout for it and assigns it. The phone never writes either: the host sends it the new profile or assignment.
import { useCallback } from "react";
import type { CommandArgs, RemoteDeviceInfo, RemoteStatus } from "../commands";
import { useDeckActions, useProfile } from "../DeckContext";
import { maxDeviceLayouts, newDeviceLayout } from "../deviceLayouts";
import { t } from "../i18n";
import type { DeviceLayout, Profile } from "../types";

/** What remote.device.set changes besides the device's id. */
export type DeviceChange = Omit<CommandArgs<"remote.device.set">, "id">;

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

/**
 * Changes for one device. `take` gets the status the host answers with (devices/useRemoteStatus.ts). A change the
 * profile or the host refuses shows its reason as a toast (DeckActions) and changes nothing.
 */
export function useDeviceEdit(device: RemoteDeviceInfo | null, take: (status: RemoteStatus | undefined) => unknown) {
  const profile = useProfile();
  const { update, run, toast } = useDeckActions();
  const layout = device ? layoutOfDevice(profile, device) : null;

  /** A device value on the PC (name, rights, data areas, layout assignment). */
  const setDevice = useCallback(async (change: DeviceChange) => {
    if (!device) return;
    take(await run("remote.device.set", { id: device.id, ...change }));
  }, [device, run, take]);

  /** Adds `created` to the profile and assigns it to the device; false at the limit of 8 layouts. */
  const addAndAssign = useCallback((created: DeviceLayout) => {
    if (!device) return false;
    if ((profile.deviceLayouts?.length ?? 0) >= maxDeviceLayouts) { toast(t("Höchstens 8 Geräte-Layouts sind möglich.")); return false; }
    // The profile first: the host then assigns a layout the next profile it sends already holds.
    update((p) => { p.deviceLayouts = [...(p.deviceLayouts ?? []), created]; });
    void run("remote.device.set", { id: device.id, layoutId: created.id }).then(take);
    return true;
  }, [device, profile.deviceLayouts, run, take, toast, update]);

  /** Changes the device's layout; a device without one gets its own first, with the change already in it. */
  const changeLayout = useCallback((edit: (layout: DeviceLayout) => void) => {
    if (!device) return;
    if (layout) {
      update((p) => { const own = p.deviceLayouts?.find((l) => l.id === layout.id); if (own) edit(own); });
      return;
    }
    const created = newDeviceLayout(device.form, layoutName(device, profile));
    edit(created);
    addAndAssign(created);
  }, [addAndAssign, device, layout, profile, update]);

  /** "Eigenes Layout für dieses Gerät": a copy of the shared layout, used by this device only. */
  const ownCopy = useCallback(() => {
    if (!device || !layout) return;
    addAndAssign(newDeviceLayout(device.form, layoutName(device, profile), layout));
  }, [addAndAssign, device, layout, profile]);

  return { layout, setDevice, changeLayout, ownCopy };
}

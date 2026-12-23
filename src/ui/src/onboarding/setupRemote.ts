// What the setup's phone and tablet steps share: telling the PC how EmberDeck is used, which paired device the setup is
// about, and the profile the setup creates at the end with that device's layout. Pure apart from the commands, so finishing
// the setup and its preview agree. (The PC's status: devices/useRemoteStatus.ts.)
import "../locales/en-remote-pc";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import type { DeckActions } from "../DeckContext";
import { maxDeviceLayouts, newDeviceLayout } from "../deviceLayouts";
import { isAppClient } from "../devices/appCodes";
import { kindForm } from "../devices/pair/kinds";
import { toFinePage } from "../gridUnit";
import { t } from "../i18n";
import { notCoarse } from "../layoutEdit";
import type { DeviceLayout, Onboarding, Profile, Usage } from "../types";
import { applyPreset, presetById, presetPages, type Capability, type DashboardPreset } from "./presets";

/** Tells the PC how EmberDeck is used; for phones and tablets with remote access on, and an autostart without a panel then
 *  waits hidden in the notification area. Only what the PC does not have yet is sent. False: it refused (a toast says why). */
export async function applyUsage(run: DeckActions["run"], usage: Usage, status: RemoteStatus | null, take: (status: RemoteStatus) => unknown): Promise<boolean> {
  let now = status;
  if (now?.usage !== usage) {
    now = await run("remote.usage", { usage }) ?? null;
    if (!now) return false;
    take(now);
  }
  if (usage === "panel" || (now.enabled && now.startHidden)) return true;
  const on = await run("remote.configure", { enabled: true, startHidden: true });
  if (on) take(on);
  return !!on;
}

/** An Android device with the app is paired with this PC already (also from before this run). */
export const appPaired = (status: RemoteStatus | null) => status?.devices.find((d) => isAppClient(d.lastClient));

/** The device the setup is about: only the one paired in this run. An older device never gets a layout or a guide from
 * the setup (it may follow another layout already); without a new device the preview shows a typical phone. */
export function setupDevice(status: RemoteStatus | null, pairedId: string | null): RemoteDeviceInfo | null {
  if (!pairedId) return null;
  return status?.devices.find((d) => d.id === pairedId) ?? null;
}

/** Templates for phone and tablet (onboarding/presets.ts), applied to the Start dashboard the device follows. */
export const deviceTemplates = ["balanced", "minimal", "media", "monitor", "smarthome"] as const;

/** The device's layout in the profile: the one it already has, else a new automatic one named after it (none when the
 * profile already holds the most layouts and none of them fits the device's form). `id`: a fixed id for a new one (the
 * preview, so it does not change with every status). */
export function withDeviceLayout(profile: Profile, device: Pick<RemoteDeviceInfo, "name" | "form" | "layoutId">, id?: string): { profile: Profile; layoutId: string | null } {
  const layouts = profile.deviceLayouts ?? [];
  if (device.layoutId && layouts.some((l) => l.id === device.layoutId)) return { profile, layoutId: device.layoutId };
  if (layouts.length >= maxDeviceLayouts) return { profile, layoutId: layouts.find((l) => l.form === device.form)?.id ?? null };
  const name = device.name.trim().slice(0, 60) || (device.form === "tablet" ? t("Tablet") : t("Handy"));
  const layout: DeviceLayout = { ...newDeviceLayout(device.form, name), ...(id ? { id } : {}) };
  return { profile: { ...profile, deviceLayouts: [...layouts, layout] }, layoutId: layout.id };
}

/** Id of the stand-in layout the preview shows while no device is paired (never saved). */
export const previewLayoutId = "setup-preview";

/** A template as a device layout of its own ("custom", the template's pages, the device's form), named after the device,
 * else after the template. Null when the profile already holds the most layouts (the preview then takes the last place, it
 * is never saved). */
function templateLayout(profile: Profile, template: DashboardPreset, caps: Set<Capability>,
  device: Pick<RemoteDeviceInfo, "name" | "form">, preview: boolean): { profile: Profile; layoutId: string } | null {
  const layouts = profile.deviceLayouts ?? [];
  if (!preview && layouts.length >= maxDeviceLayouts) return null;
  // Templates are made in 12 × 6 and doubled for the 24-column raster, as on the PC (applyPreset).
  const fine = profile.settings.columns === 24, pages = presetPages(template, caps).map((page) => (fine ? toFinePage(page) : page));
  const layout: DeviceLayout = { ...newDeviceLayout(device.form, device.name.trim().slice(0, 60) || template.name), mode: "custom", pages,
    // The PC's widgets of now are known; only widgets added later are offered as "Neu vom PC" (devices/customLayout.ts).
    seenPanelWidgets: profile.layouts.standard.flatMap((page) => page.widgets.map((w) => w.id)),
    // Half cells of the 6-column raster: they get 12 columns, as on the PC.
    ...(fine ? { columns: 24 as const } : notCoarse(pages).length ? { columns: 12 as const } : {}), ...(preview ? { id: previewLayoutId } : {}) };
  return { profile: { ...profile, deviceLayouts: [...layouts.slice(0, maxDeviceLayouts - 1), layout] }, layoutId: layout.id };
}

/**
 * The profile the setup leaves behind: the chosen dashboard on the Start view (a re-run applies it only when asked to;
 * a template for phone and tablet replaces the Start pages unless the re-run said otherwise) and, with a paired device,
 * that device's layout. `preview`: without a device, a stand-in automatic layout so the preview has something to show, of
 * the form of the chosen kind.
 * The phone and tablet part alone (path "remote", from the update card) never touches the PC's Start pages: "Wie mein
 * PC-Dashboard" lets the device follow them, a template becomes a device layout of its own, given to the device paired
 * in this run, else left for the PC to offer when a device pairs.
 */
export function setupResult(profile: Profile, preset: DashboardPreset, caps: Set<Capability>, o: Onboarding,
  device: Pick<RemoteDeviceInfo, "name" | "form" | "layoutId"> | null, preview = false): { profile: Profile; preset: DashboardPreset; layoutId: string | null } {
  const template = o.devicePreset ? presetById(o.devicePreset) : undefined;
  const chosen = template ?? preset;
  const remoteOnly = o.path === "remote", form = o.remoteDevice ? kindForm(o.remoteDevice) : "phone";
  const own = remoteOnly && template ? templateLayout(profile, template, caps, device ?? { name: "", form }, preview) : null;
  if (own) return { profile: own.profile, preset: chosen, layoutId: device || preview ? own.layoutId : null };
  const apply = remoteOnly ? undefined : !o.rerun ? "replace" : template ? o.apply ?? "replace" : o.apply;
  let next = apply ? applyPreset(profile, chosen, caps, apply) : profile;
  if (device) {
    const placed = withDeviceLayout(next, device, preview ? previewLayoutId : undefined);
    return { profile: placed.profile, preset: chosen, layoutId: placed.layoutId };
  }
  if (!preview) return { profile: next, preset: chosen, layoutId: null };
  next = { ...next, deviceLayouts: [...(next.deviceLayouts ?? []).slice(0, maxDeviceLayouts - 1), { ...newDeviceLayout(form, t("Vorschau")), id: previewLayoutId }] };
  return { profile: next, preset: chosen, layoutId: previewLayoutId };
}

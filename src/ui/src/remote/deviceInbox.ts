// Notifications and AI approvals on a phone, a tablet and in the device centre's preview (Android app plan, lane L8c).
// The host sends a device no "notifications" or "requests" events (RemoteHub keeps them on the PC) and empty lists in
// "init": the widgets ask for them themselves – "notifications.list" with the data area "Meldungen", "agents.requests"
// and "agents.decide" with the right "KI-Freigaben" – each for a widget on the device's dashboard (RemoteCommands.Data.cs).
// Plain requests over the page's own connection – no app bridge, no browser-only API – so the same works in Safari on an
// iPhone or iPad. The panel keeps its own lists (DeckContext, useInbox).
import { useCallback, useEffect, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { startPolling } from "../polling";
import { hostRole } from "../transport";
import { useWidgetArgs } from "../widgetContext";

/** A notification as a device gets it (RemoteProjection.Notifications): its id is a handle of the session; source and
 * priority come from a fixed list; title and text are left out when they carry a path or an address. In the preview the
 * panel's own entries arrive (the same fields, never null). */
export interface DeviceNotification {
  id: string;
  source: string | null;
  title: string | null;
  message: string | null;
  priority: string;
  time: string | null;
  read: boolean;
}

/** How often a device asks again for its notifications while the page is visible. */
export const notificationsEvery = 15_000;

const isNotification = (value: unknown): value is DeviceNotification =>
  !!value && typeof value === "object" && typeof (value as DeviceNotification).id === "string";

/** The notifications of a phone, a tablet or the preview, asked for by the widget it is drawn in (or by `card`); null while not known
 * yet, and always null on the panel (it has its own list). Background reloads stay quiet: a refusal turns the widget into
 * its calm surface (DeckContext), anything else keeps the last list. */
export function useDeviceNotifications(active = true, card?: string): DeviceNotification[] | null {
  const { run } = useDeckActions();
  const args = useWidgetArgs(card);
  const device = hostRole() !== "panel" && active;
  const [list, setList] = useState<DeviceNotification[] | null>(null);
  useEffect(() => {
    if (!device) return;
    let live = true;
    const load = () => void run("notifications.list", args({}), { quiet: true }).then((result) => {
      if (live && Array.isArray(result)) setList((result as unknown[]).filter(isNotification));
    });
    const stop = startPolling(load, notificationsEvery);
    return () => { live = false; stop(); };
  }, [device, run, args]);
  return device ? list : null;
}

/** What a request asks for, in the words of the PC's approval dialog (describeRequest in AgentDialogs.tsx). */
export type ApprovalKind = "command" | "write" | "edit" | "notebook" | "fetch" | "search" | "question" | "tool" | "files" | "other";
/** An answer a device may give: allow once or decline (RemoteApprovals.Choices narrows it per request). */
export type ApprovalChoice = "accept" | "decline";

/** An open request of an agent as a device's approval card shows it (RemoteApprovals.Summary): `id` is a handle of the
 * session; the command, file or address (`detail`), why (`reason`) and where (`where`) as the PC shows them. */
export interface DeviceRequest {
  id: string;
  agent: string | null;
  project: string | null;
  kind: ApprovalKind;
  /** The tool's name, for kind "tool". */
  tool: string | null;
  detail: string | null;
  reason: string | null;
  where: string | null;
  /** The files of a Codex file change (ten at most) and how many more there are. */
  files: string[];
  moreFiles: number;
  /** The host sent every text whole (none cut or rewritten on the way): only then may it be allowed from the device. */
  complete: boolean;
  /** A Claude session started outside EmberDeck; `confirm`: allowing needs a second tap (as on the PC). */
  external: boolean;
  confirm: boolean;
  choices: ApprovalChoice[];
  at: string | null;
}

/** How often a device asks again for open requests while its card is visible (and at once when the agent's waiting
 * count in the pushed state changes). */
export const requestsEvery = 4_000;

const isRequest = (value: unknown): value is DeviceRequest =>
  !!value && typeof value === "object" && typeof (value as DeviceRequest).id === "string" && Array.isArray((value as DeviceRequest).choices);

/** The open requests of the card's agent on a phone or tablet (right "KI-Freigaben"), and the answer to one. `waiting`:
 * the agent's waiting count from the pushed state – a change asks again at once. `enabled` false (no right, the preview)
 * asks nothing. `decide` answers by the request's handle; afterwards (answered, or refused because the PC was faster)
 * the list is asked for again. */
export function useDeviceRequests(enabled: boolean, waiting: number) {
  const { run } = useDeckActions();
  const args = useWidgetArgs();
  const [list, setList] = useState<DeviceRequest[] | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const load = () => void run("agents.requests", args({}), { quiet: true }).then((result) => {
      if (live && Array.isArray(result)) setList((result as unknown[]).filter(isRequest));
    });
    const stop = startPolling(load, requestsEvery);
    return () => { live = false; stop(); };
  }, [enabled, run, args, waiting, round]);
  const decide = useCallback(async (request: string, choice: ApprovalChoice) => {
    // Not quiet: a refusal ("nicht mehr offen", "Der PC ist gesperrt.") is said, then the list is asked for again.
    const done = await run("agents.decide", args({ request, choice }, ["request", "choice"]));
    if (done === true) setList((current) => current?.filter((item) => item.id !== request) ?? null);
    setRound((n) => n + 1);
    return done === true;
  }, [run, args]);
  return { requests: enabled ? list : null, decide };
}

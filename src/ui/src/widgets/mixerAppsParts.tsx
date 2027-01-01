// The list of programs (MixerApps.tsx) as lazy parts: it loads when somebody first opens it, on the PC only. A phone or tablet
// chooses its programs at the PC (DESIGN_SYSTEM.md: a device never writes the profile).
import { ListChecks } from "lucide-react";
import { Dialog } from "../dialogs/Dialog";
import { t } from "../i18n";
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";

const load = notOnPhone("widgets/MixerApps.tsx", () => import("./MixerApps"));
/** In a card's settings. */
export const MixerApps = lazyPart(() => load().then((m) => m.MixerApps));
/** Beside the card, or over the large mixer. */
export const MixerAppsPanel = lazyPart(() => load().then((m) => m.MixerAppsPanel), {
  frame: () => null,
  instead: ({ onClose }) => <Dialog icon={<ListChecks size={24} />} title={t("Apps im Mixer")} onClose={onClose}><p role="alert">{t("Dieser Teil von EmberDeck konnte nicht geladen werden. Starte EmberDeck neu; hilft das nicht, installiere es erneut.")}</p></Dialog>,
});

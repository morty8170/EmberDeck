// The kinds of device the pairing dialog asks for, and what each is called: as a name ("Android-Handy", on its tile and in
// the dialog's second line) and inside a sentence ("deines Handys", "your phone's").
import "../../locales/en-pair35";
import "../../locales/en-remote-pc";
import type { RemoteDeviceInfo } from "../../commands";
import { t, tIn } from "../../i18n";
import { deviceKind, deviceKindName } from "../deviceKind";

/** "android": a device on the cable already, or one the setup asked for – whether it is a phone or a tablet shows only once
 * it is paired. */
export type Kind = "iphone" | "ipad" | "android-phone" | "android-tablet" | "android";
export const kinds = ["iphone", "ipad", "android-phone", "android-tablet"] as const satisfies readonly Kind[];

export const isApple = (kind: Kind) => kind === "iphone" || kind === "ipad";
export const kindForm = (kind: Kind): RemoteDeviceInfo["form"] => (kind === "ipad" || kind === "android-tablet" ? "tablet" : "phone");

export const kindName = (kind: Kind): string => (kind === "android" ? t("Android-Gerät") : deviceKindName(kind));
/** What a paired device is, as precisely as it says itself. */
export const recognisedName = (device: Pick<RemoteDeviceInfo, "form" | "viewport" | "lastClient">): string => deviceKindName(deviceKind(device));
/** The word a sentence uses (all neuter in German: "dein Handy", "deines Handys"). */
export function kindNoun(kind: Kind): string {
  switch (kind) {
    case "iphone": return t("iPhone");
    case "ipad": return t("iPad");
    case "android-phone": return tIn("sentence", "Handy");
    case "android-tablet": return tIn("sentence", "Tablet");
    case "android": return tIn("sentence", "Gerät");
  }
}

// Small names the device center and the pairing dialog share (kept apart so the pairing dialog's chunk stays small).
import "../locales/en-remote-pc";
import { t } from "../i18n";

/** "Handy" or "Tablet". */
export const formLabel = (form: "phone" | "tablet") => (form === "tablet" ? t("Tablet") : t("Handy"));

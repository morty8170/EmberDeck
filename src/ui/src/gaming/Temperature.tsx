// A temperature of the processor or the graphics card. From its mark on (rules.ts) it is red, with a sign in front for whoever does not see the
// colour and the words for a screen reader. Styles: temperature.css.
import { TriangleAlert } from "lucide-react";
import { t } from "../i18n";
import { num } from "../numberFormat";
import { hotFrom, isHot, type HotPart } from "./rules";
import { useSteady } from "./useSteady";
import "../locales/en-gaming";
import "./temperature.css";

/** Whether it is marked now; it stays so while it sways around its mark. */
export const useHot = (part: HotPart, value: number | null) => useSteady<boolean>((before) => isHot(part, value, before === true)) === true;
/** What a screen reader hears: "91 °C, hohe Temperatur". */
export const saidTemperature = (value: number, hot: boolean) => `${num(value, 0)} °C${hot ? `, ${t("hohe Temperatur")}` : ""}`;

export const Temperature = ({ part, value, hot }: { part: HotPart; value: number; hot: boolean }) =>
  <span className="heat" data-hot={hot || undefined} title={hot ? t("Ab {n} °C rot", { n: hotFrom[part] }) : undefined}>{hot && <TriangleAlert aria-hidden="true" />}{saidTemperature(value, false)}{hot && <span className="sr-only">, {t("hohe Temperatur")}</span>}</span>;

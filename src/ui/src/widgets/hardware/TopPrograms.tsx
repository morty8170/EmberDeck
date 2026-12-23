// The programs that use the processor, the memory or the graphics card most (state key "processes"). The host reads them
// only while such a list is shown (demand "processes", held here), by name only – never a path, a command line or a window
// title. On a phone or tablet program names need the data area "Fenster" besides "System" (they tell what someone does,
// like window titles); without it the list says where on the PC it is shared. The preview follows the shown device.
import { useSnapshot } from "../../DeckContext";
import { useDemand } from "../../featureHooks";
import { language, msg, t } from "../../i18n";
import { bytes } from "../../featureConfig";
import { percent } from "../../numberFormat";
import { hostRole } from "../../transport";
import { useDeviceName, useLinkState } from "../../remote/useLink";
import type { ProgramUse } from "./hardwareTypes";

export type ProgramList = "cpu" | "memory" | "gpu";

/** Whether this page may see program names: always on the PC; on a phone, a tablet or the preview only with both data
 * areas (while the areas are not known yet the host decides). */
export function useProgramsShared(): boolean {
  const link = useLinkState();
  if (hostRole() === "panel") return true;
  return !link?.scopes || (link.scopes.includes("windows") && link.scopes.includes("system"));
}

/** Where to share program names on the PC, in the words of every other refusal on the device (R43). */
function NotShared() {
  const name = useDeviceName();
  const device = name ? t("„{name}“", { name }) : t("dieses Gerät");
  return <p className="hw-note" role="status">{t("Programmnamen sind für dieses Gerät nicht freigegeben.")}{" "}
    {t("Am PC unter Handy & Tablet → {device} → Einstellungen → {section} freigeben.", { device, section: `${t("Rechte")} → ${t("Fenster")}` })}</p>;
}

const headings: Record<ProgramList, string> = {
  cpu: msg("Programme mit der meisten Prozessorlast"),
  memory: msg("Programme mit dem meisten Arbeitsspeicher"),
  gpu: msg("Programme mit der meisten Grafiklast"),
};

export function TopPrograms({ list }: { list: ProgramList }) {
  const shared = useProgramsShared();
  useDemand("processes", shared);
  const top = useSnapshot((s) => s.processes);
  const lang = language();
  return <section className="hw-programs" aria-label={t(headings[list])}>
    <h3>{t(headings[list])}</h3>
    {!shared ? <NotShared />
      : !top ? <p className="muted">{t("Programme werden gelesen …")}</p>
      : top.error ? <p className="hw-note" role="status">{t(top.error)}</p>
      : list === "gpu" && top.gpuError ? <p className="hw-note" role="status">{t(top.gpuError)}</p>
      : list !== "memory" && top.warming ? <p className="muted">{t("Wird gemessen …")}</p>
      : <Rows items={top[list]} list={list} lang={lang} />}
    <p className="muted hw-small">{list === "cpu" ? t("Anteil am ganzen Prozessor, Prozesse eines Programms zusammengezählt.")
      : list === "memory" ? t("Privater Arbeitssatz (wie „Arbeitsspeicher“ im Task-Manager), Prozesse eines Programms zusammengezählt.")
      : t("Auslastung der am stärksten genutzten Grafik-Engine und belegter Grafikspeicher, über alle Grafikchips.")}</p>
  </section>;
}

function Rows({ items, list, lang }: { items: ProgramUse[]; list: ProgramList; lang: string }) {
  if (!items.length) return <p className="muted">{list === "gpu" ? t("Gerade nutzt kein Programm die Grafikkarte.") : t("Gerade nutzt kein Programm den Prozessor spürbar.")}</p>;
  const shareOf = (p: ProgramUse) => (list === "memory" ? p.memory : list === "gpu" ? p.gpu ?? 0 : p.cpu ?? 0);
  const top = Math.max(...items.map(shareOf), 1e-9);
  return <ol className="hw-program-list">{items.map((p) => {
    const value = list === "memory" ? bytes(p.memory, lang)
      : list === "gpu" ? [p.gpu != null ? percent(p.gpu, p.gpu < 10 ? 1 : 0) : null, p.vram != null ? bytes(p.vram, lang) : null].filter(Boolean).join(" · ")
      : percent(p.cpu ?? 0, (p.cpu ?? 0) < 10 ? 1 : 0);
    return <li key={p.name}>
      <span className="hw-program-name" title={p.name}>{p.name}{p.count > 1 && <small> · {t("{n} Prozesse", { n: p.count })}</small>}</span>
      <strong>{value}</strong>
      <span className="hw-bar" aria-hidden="true"><i style={{ width: `${Math.max(2, Math.min(100, (shareOf(p) / top) * 100))}%` }} /></span>
    </li>;
  })}</ol>;
}

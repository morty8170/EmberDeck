// The tabs of the Discord page on a narrow or low screen and of the PC's Discord window: one part at a time. `count`: how many people are in
// the channels behind it.
import { t } from "../i18n";
import "../locales/en-discord37";
import "./discord.css";

export function Tabs<T extends string>({ all, tab, onTab }: { all: readonly (readonly [id: T, name: string, count?: number])[]; tab: T; onTab: (tab: T) => void }) {
  return <div className="dc-tabs" role="tablist" aria-label={t("Discord")}>{all.map(([id, name, count]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => onTab(id)}>{name}{!!count && <b>{count}</b>}</button>)}</div>;
}

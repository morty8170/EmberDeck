// The community statistic of the anonymous usage numbers (question and settings): how many installations take part in
// the last 30 days and how many are online right now, from the counting service's public numbers. Real numbers only
// (community.ts); a skeleton while they load, a calm line without connection. The numbers count up once (none with
// reduced motion); screen readers get the final number straight away.
import { useEffect, useState } from "react";
import { CloudOff, Flame } from "lucide-react";
import { useDeckActions, useProfile } from "../DeckContext";
import { t } from "../i18n";
import { num } from "../numberFormat";
import type { CommunityNumbers } from "../types";
import { communityView, countUpValue } from "./community";

const countMs = 900;
const reducedQuery = "(prefers-reduced-motion: reduce)";

/** Reduced motion: the app's "Bewegung reduzieren" or Windows. */
export function useReducedMotion(): boolean {
  const setting = useProfile().settings.reducedMotion;
  const [system] = useState(() => typeof window.matchMedia === "function" && window.matchMedia(reducedQuery).matches);
  return !!setting || system;
}

/** The public numbers, fetched once while `active` (the host keeps them for 5 minutes). null while they load; a host
 * that cannot be asked counts as offline. */
export function useCommunity(active = true): CommunityNumbers | null {
  const { run } = useDeckActions();
  const [numbers, setNumbers] = useState<CommunityNumbers | null>(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    void run("usage.community", {}, { quiet: true }).then((result) => {
      if (live) setNumbers(result ?? { ok: false, reason: "offline" });
    });
    return () => { live = false; };
  }, [active, run]);
  return numbers;
}

function CountUp({ value, animate }: { value: number; animate: boolean }) {
  const [shown, setShown] = useState(animate ? 0 : value);
  useEffect(() => {
    if (!animate) { setShown(value); return; }
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const next = countUpValue(value, now - start, countMs);
      setShown(next);
      if (next !== value) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, animate]);
  return <>{num(shown)}</>;
}

export function CommunityStats({ numbers, compact = false }: { numbers: CommunityNumbers | null; compact?: boolean }) {
  const reduced = useReducedMotion();
  const view = communityView(numbers);
  return <section className={`community-stats${compact ? " compact" : ""}`} role="region" aria-label={t("Community")} aria-busy={view.kind === "loading" || undefined}>
    <span className="community-overline" aria-hidden="true">{t("Community")}</span>
    {view.kind === "loading" && <div className="community-tiles" aria-hidden="true">
      <div className="community-tile main skeleton"><i /><i /></div>
      <div className="community-tile skeleton"><i /><i /></div>
    </div>}
    {view.kind === "fallback" && <p className="community-fallback"><CloudOff size={18} aria-hidden="true" />{t("Die Community-Zahlen sind gerade nicht erreichbar.")}</p>}
    {view.kind === "zero" && <p className="community-zero">{t("Noch zählt niemand mit – du kannst eine der Ersten sein.")}</p>}
    {view.kind === "numbers" && <>
      <div className="community-tiles">
        <div className="community-tile main" role="group" aria-label={`${num(view.month)} ${view.month === 1 ? t("aktive Installation") : t("aktive Installationen")}, ${t("in den letzten 30 Tagen")}`}>
          <span className="community-number" aria-hidden="true"><Flame size={compact ? 20 : 24} className="community-flame" /><CountUp value={view.month} animate={!reduced} /></span>
          <span className="community-label" aria-hidden="true"><strong>{view.month === 1 ? t("aktive Installation") : t("aktive Installationen")}</strong><small>{t("in den letzten 30 Tagen")}</small></span>
        </div>
        {view.second && <div className="community-tile" role="group"
          aria-label={view.second.kind === "live" ? `${num(view.second.value)} ${t("gerade online")}` : `${num(view.second.value)} ${t("in den letzten 7 Tagen")}`}>
          <span className="community-number small" aria-hidden="true">
            {view.second.kind === "live" && <i className={`community-live${reduced ? " still" : ""}`} />}
            <CountUp value={view.second.value} animate={!reduced} />
          </span>
          <span className="community-label" aria-hidden="true"><strong>{view.second.kind === "live" ? t("gerade online") : t("in den letzten 7 Tagen")}</strong></span>
        </div>}
      </div>
    </>}
    {view.kind !== "fallback" && <small className="community-caption">{t("Gezählt werden nur Installationen, die Nutzungszahlen senden.")}</small>}
  </section>;
}

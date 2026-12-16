// GitHub repositories: stars, downloads, releases, issues, pull requests and Actions builds, with a detail view and an
// issue composer. Everything goes through the host (GitHubService); writing to GitHub needs a preview and a confirmation,
// and without a token GitHub's own form opens prefilled in the browser.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bug, CircleCheck, CircleDot, CircleX, Download, ExternalLink, Eye, GitBranch, GitCommitHorizontal, GitFork, GitPullRequest, Lightbulb,
  LoaderCircle, MessageSquareText, Plus, RefreshCw, Star, Tag, TriangleAlert,
} from "lucide-react";
import { useDeckActions, useDeckStatus } from "./DeckContext";
import { ConfirmActions, Dialog } from "./dialogs";
import { Empty } from "./widgets";
import type { Widget } from "./types";
import type { CommandArgs, GitHubDetailPart, ResultOf } from "./commands";
import { defaultGithubParts } from "./FeatureSettings";
import { sparkline, type GithubPart } from "./featureConfig";
import { useElementSize, useMinuteTick } from "./featureHooks";
import { ago, useOpenLink } from "./InfoWidgets";
import { ReposSetup } from "./WidgetSetup";
import { locale, t } from "./i18n";
import { startPolling } from "./polling";
import { appRepository } from "./appRepository";
import { hostRole } from "./transport";
import { useWidgetArgs } from "./widgetContext";
import { useControlStyle } from "./widgets/direct/controlStyle";
// On a phone or tablet with direct controls: whole rows and "+N" (widgets/infoDirect.tsx); a row opens the detail view.
import { GitHubDirect } from "./widgets/infoDirectParts";

/** What the panel's repository list needs in a card (CSS px at --font-scale 1; widgets/direct/README.md). */
export const githubNormalSize = { width: 342, height: 372 } as const;

type Run = { name?: string; status?: string; conclusion?: string | null; branch?: string; at?: number; url?: string };
export type RepoSummary = {
  repo: string; ok: boolean; error?: string; stale?: boolean; name?: string; description?: string | null; url?: string; avatar?: string | null;
  stars?: number; forks?: number; watchers?: number; openIssues?: number; openPulls?: number; archived?: boolean;
  release?: { tag?: string; name?: string; date?: number; url?: string; downloads: number; prerelease?: boolean } | null;
  releases?: { tag?: string; date?: number; downloads: number }[]; downloadsTotal?: number; downloadsPartial?: boolean;
  actions?: Run | null; runs?: { success: number; failure: number; running: number };
  commits?: { sha?: string; message?: string; author?: string; date?: number; url?: string }[];
  history?: { since?: string; points: { date: string; stars?: number; downloads?: number }[] };
};
type Rate = { authenticated: boolean; login?: string | null; limit?: number | null; remaining?: number | null; reset?: number | null };
export type ReposResult = { repos: RepoSummary[]; rate: Rate; at: number };

export const count = (n?: number | null) => n == null ? "—" : n >= 10_000 ? `${(n / 1000).toLocaleString(locale(), { maximumFractionDigits: 1 })}k` : n.toLocaleString(locale());
const day = (ms?: number) => ms ? new Date(ms).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" }) : "";
export function RunIcon({ run, size = 16 }: { run?: Run | null; size?: number }) {
  if (!run) return null;
  if (run.status && run.status !== "completed") return <LoaderCircle size={size} className="spin gh-running" aria-label={t("Läuft")} />;
  if (run.conclusion === "success") return <CircleCheck size={size} className="gh-ok" aria-label={t("Erfolgreich")} />;
  if (run.conclusion === "failure" || run.conclusion === "timed_out") return <CircleX size={size} className="gh-fail" aria-label={t("Fehlgeschlagen")} />;
  return <CircleDot size={size} className="gh-neutral" aria-label={run.conclusion ?? ""} />;
}
const runLabel = (run?: Run | null) => !run ? "" : run.status !== "completed" ? t("Build läuft") : run.conclusion === "success" ? t("Build erfolgreich") : run.conclusion === "failure" ? t("Build fehlgeschlagen") : t("Build: {state}", { state: run.conclusion ?? run.status ?? "" });

function useRepos(widget: Widget) {
  const { run } = useDeckActions();
  const deviceArgs = useWidgetArgs();
  useMinuteTick();
  const repos = widget.config.githubRepos ?? [];
  const refresh = widget.config.githubRefresh ?? 15;
  const [data, setData] = useState<ReposResult | null>(null);
  const [loading, setLoading] = useState(false);
  const load = async (force = false) => {
    if (!repos.length) return;
    setLoading(true);
    try { const r = await run("github.repos", deviceArgs({ repos, refresh, force })); if (r) setData(r); }
    finally { setLoading(false); }
  };
  const key = repos.join(",");
  useEffect(() => startPolling(() => void load(), Math.max(5, refresh) * 60_000), [key, refresh]); // eslint-disable-line react-hooks/exhaustive-deps
  return { repos, data, loading, load };
}

function HistoryLine({ points, field }: { points: { date: string; stars?: number; downloads?: number }[]; field: "stars" | "downloads" }) {
  const values = points.map((p) => p[field] ?? NaN).filter(Number.isFinite);
  const line = sparkline(values);
  return line ? <svg className="gh-spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><polyline points={line} /></svg> : null;
}

export function GitHubWidget({ widget }: { widget: Widget }) {
  const { repos, data, loading, load } = useRepos(widget);
  const [open, setOpen] = useState<string | null>(null);
  const [setup, setSetup] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const size = useElementSize(root);
  const direct = useControlStyle("github", root, githubNormalSize) === "direct";
  const parts = widget.config.githubShow ?? defaultGithubParts;
  const has = (p: GithubPart) => parts.includes(p);
  const setupDialog = setup && <ReposSetup widget={widget} onClose={() => setSetup(false)} />;
  const own = appRepository();
  if (!repos.length) return <div ref={root} className="github-widget"><Empty icon={GitBranch} title={t("Noch kein Repository")} detail={own ? t("Zum Beispiel {repo} oder ein eigenes Repository.", { repo: own }) : undefined}
    action={() => setSetup(true)} actionLabel={t("Repository hinzufügen")} actionIcon={Plus} />{setupDialog}</div>;
  if (!data) return <div ref={root} className="github-widget"><Empty icon={LoaderCircle} title={t("GitHub wird gelesen …")} /></div>;
  const tiny = size.width > 0 && (size.width < 250 || size.height < 140);
  const list = data.repos;
  const detail = open && list.find((r) => r.repo === open);
  const limited = data.rate.remaining != null && data.rate.remaining <= 2;
  if (direct && list.length) return <div ref={root} className="github-widget info-direct"><GitHubDirect list={list} result={data} onOpen={setOpen} />
    {detail && <RepoDetail summary={detail} authenticated={data.rate.authenticated} onClose={() => setOpen(null)} />}</div>;
  return <div ref={root} className={`github-widget ${tiny ? "tiny" : ""}`}>
    {tiny ? (() => {
      const r = list[0];
      return <button className="gh-tiny" onClick={() => setOpen(r.repo)} aria-label={t("{repo}: {stars} Sterne, Details öffnen", { repo: r.repo, stars: r.stars ?? 0 })}>
        <span className="gh-tiny-name">{r.name ?? r.repo}</span>
        <strong><Star size={18} />{count(r.stars)}</strong>
        <small>{has("downloads") && r.downloadsTotal != null && <><Download size={13} />{count(r.downloadsTotal)}</>}<RunIcon run={r.actions} size={14} /></small>
      </button>;
    })() : list.length === 1 && list[0].ok && size.height > 330 ? <LargeRepo summary={list[0]} parts={parts} onOpen={() => setOpen(list[0].repo)} />
    : <div className="gh-list">{list.map((r) => <button key={r.repo} className={`gh-repo ${r.ok ? "" : "failed"}`} onClick={() => setOpen(r.repo)}>
      <span className="gh-head">
        {r.avatar ? <img src={r.avatar} alt="" className="gh-avatar" draggable={false} /> : <GitBranch size={20} />}
        <span className="gh-title"><strong>{r.name ?? r.repo}</strong><small>{r.ok ? r.repo : t(r.error ?? "")}</small></span>
        {has("actions") && <RunIcon run={r.actions} />}
      </span>
      {r.ok && <span className="gh-stats">
        {has("stars") && <span title={t("Sterne")}><Star size={14} />{count(r.stars)}</span>}
        {has("downloads") && <span title={t("Downloads")}><Download size={14} />{count(r.downloadsTotal)}</span>}
        {has("issues") && <span title={t("Offene Issues")}><CircleDot size={14} />{count(r.openIssues)}</span>}
        {has("pulls") && <span title={t("Offene Pull Requests")}><GitPullRequest size={14} />{count(r.openPulls)}</span>}
        {has("release") && r.release?.tag && <span title={t("Neueste Version")}><Tag size={14} />{r.release.tag}</span>}
      </span>}
      {r.ok && size.height > 190 && list.length === 1 && has("stars") && (r.history?.points.length ?? 0) > 2 && <HistoryLine points={r.history!.points} field="stars" />}
      {r.ok && has("commits") && size.height > 220 && list.length <= 2 && r.commits?.[0] && <small className="gh-commit"><GitCommitHorizontal size={13} />{r.commits[0].message} · {ago(r.commits[0].date ?? 0)}</small>}
      {r.stale && <small className="gh-stale"><TriangleAlert size={13} />{t("Zuletzt bekannter Stand")}</small>}
    </button>)}</div>}
    {!tiny && <div className="gh-footer">
      <small>{limited ? t("GitHub-Limit erreicht, neue Werte ab {time}", { time: new Date((data.rate.reset ?? 0) * 1000).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) })
        : t("Stand {time}", { time: new Date(data.at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) })}</small>
      <span className="gh-footer-actions">
        {hostRole() === "panel" && <button className="icon-button small" aria-label={t("Repository hinzufügen")} onClick={() => setSetup(true)}><Plus size={17} /></button>}
        <button className="icon-button small" aria-label={t("Aktualisieren")} disabled={loading} onClick={() => void load(true)}><RefreshCw size={16} className={loading ? "spin" : ""} /></button>
      </span>
    </div>}
    {detail && <RepoDetail summary={detail} authenticated={data.rate.authenticated} onClose={() => setOpen(null)} />}
    {setupDialog}
  </div>;
}

/** A large card with one repository: numbers, star history, release, build and recent commits right on the card. */
function LargeRepo({ summary: r, parts, onOpen }: { summary: RepoSummary; parts: GithubPart[]; onOpen: () => void }) {
  const has = (p: GithubPart) => parts.includes(p);
  const points = r.history?.points ?? [];
  return <button className="gh-large" onClick={onOpen} aria-label={t("{repo}: {stars} Sterne, Details öffnen", { repo: r.repo, stars: r.stars ?? 0 })}>
    <span className="gh-head">
      {r.avatar ? <img src={r.avatar} alt="" className="gh-avatar" draggable={false} /> : <GitBranch size={20} />}
      <span className="gh-title"><strong>{r.name ?? r.repo}</strong><small>{r.description ?? r.repo}</small></span>
    </span>
    <span className="gh-numbers compact">
      {has("stars") && <span><Star size={16} /><strong>{count(r.stars)}</strong><small>{t("Sterne")}</small></span>}
      {has("downloads") && <span><Download size={16} /><strong>{count(r.downloadsTotal)}</strong><small>{t("Downloads")}</small></span>}
      {has("issues") && <span><CircleDot size={16} /><strong>{count(r.openIssues)}</strong><small>{t("Offene Issues")}</small></span>}
      {has("pulls") && <span><GitPullRequest size={16} /><strong>{count(r.openPulls)}</strong><small>{t("Pull Requests")}</small></span>}
    </span>
    {has("stars") && points.length > 2 && <span className="gh-large-chart"><HistoryLine points={points} field="stars" /><small>{t("Sterne im Verlauf")}</small></span>}
    {has("release") && r.release?.tag && <span className="gh-line"><Tag size={15} /><strong>{r.release.tag}</strong><small>{day(r.release.date)} · {t("{n} Downloads", { n: count(r.release.downloads) })}</small></span>}
    {has("actions") && r.actions && <span className="gh-line"><RunIcon run={r.actions} size={15} /><strong>{runLabel(r.actions)}</strong><small>{ago(r.actions.at ?? 0)}</small></span>}
    {has("commits") && !!r.commits?.length && <span className="gh-large-commits">{r.commits.slice(0, 3).map((c) => <small key={c.sha}><GitCommitHorizontal size={13} />{c.message} · {ago(c.date ?? 0)}</small>)}</span>}
  </button>;
}

/* ---------------- detail view ---------------- */
type Tab = "overview" | "issues" | "pulls" | "runs" | "releases" | "new";
export type Listing<T> = { items: T[]; error?: string };
export type IssueRow = { number: number; title: string; state?: string; author?: string; labels?: string[]; comments: number; date?: number; url?: string };
export type PullRow = { number: number; title: string; author?: string; draft: boolean; date?: number; url?: string; checks?: string | null };
export type RunRow = Run & { title?: string; evt?: string; number?: number };
export type ReleaseRow = { tag?: string; name?: string; date?: number; prerelease: boolean; url?: string; assets: { name: string; downloads: number }[] };

/** One list of the detail view, typed by the command map for this part. */
type DetailAnswer<P extends GitHubDetailPart> = ResultOf<"github.details", { repo: string; part: P }>;
function useDetail<P extends GitHubDetailPart>(repo: string, part: P, active: boolean) {
  const { run } = useDeckActions();
  const deviceArgs = useWidgetArgs();
  useMinuteTick();
  const [data, setData] = useState<DetailAnswer<P> | null>(null);
  useEffect(() => {
    if (!active || data) return;
    let live = true;
    // `part` is one value here, the map's answer for it (TypeScript cannot narrow the generic answer by itself).
    void run("github.details", deviceArgs({ repo, part } as CommandArgs<"github.details">, ["repo", "part"])).then((r) => { if (live) setData((r ?? { items: [], error: t("GitHub ist nicht erreichbar.") }) as DetailAnswer<P>); });
    return () => { live = false; };
  }, [active, repo, part, run, data, deviceArgs]);
  return data;
}

function RepoDetail({ summary, authenticated, onClose }: { summary: RepoSummary; authenticated: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("overview");
  const open = useOpenLink();
  const all: [Tab, string][] = [["overview", t("Übersicht")], ["issues", t("Issues")], ["pulls", t("Pull Requests")], ["runs", t("Builds")], ["releases", t("Releases")], ["new", t("Neu melden")]];
  // Writing an issue stays on the PC: a phone, a tablet and the preview (which shows the device) only read.
  const tabs = hostRole() !== "panel" ? all.filter(([id]) => id !== "new") : all;
  return <Dialog wide title={summary.name ?? summary.repo} subtitle={summary.repo} icon={summary.avatar ? <img src={summary.avatar} alt="" className="gh-dialog-avatar" /> : <GitBranch size={22} />} onClose={onClose}>
    <div className="settings-strip" role="tablist" aria-label={t("Bereiche")}>
      {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>{label}</button>)}
    </div>
    {tab === "overview" && <Overview summary={summary} />}
    {tab === "issues" && <IssueList repo={summary.repo} authenticated={authenticated} />}
    {tab === "pulls" && <PullList repo={summary.repo} />}
    {tab === "runs" && <RunList repo={summary.repo} />}
    {tab === "releases" && <ReleaseList repo={summary.repo} />}
    {tab === "new" && <IssueComposer repo={summary.repo} authenticated={authenticated} onDone={() => setTab("issues")} />}
    {summary.url && <button className="secondary-button gh-open" onClick={() => open(summary.url)}><ExternalLink size={16} />{t("Auf GitHub öffnen")}</button>}
  </Dialog>;
}

function Overview({ summary }: { summary: RepoSummary }) {
  const { run } = useDeckActions();
  const deviceArgs = useWidgetArgs();
  const [stars, setStars] = useState<{ complete: boolean; reason?: string; points?: { date: string; stars: number }[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const local = summary.history?.points ?? [];
  const starPoints = stars?.points?.length ? stars.points : local.map((p) => ({ date: p.date, stars: p.stars ?? NaN }));
  return <div className="gh-overview">
    {summary.description && <p>{summary.description}</p>}
    <div className="gh-numbers">
      <div><Star size={18} /><strong>{count(summary.stars)}</strong><small>{t("Sterne")}</small></div>
      <div><GitFork size={18} /><strong>{count(summary.forks)}</strong><small>{t("Forks")}</small></div>
      <div><Eye size={18} /><strong>{count(summary.watchers)}</strong><small>{t("Beobachter")}</small></div>
      <div><Download size={18} /><strong>{count(summary.downloadsTotal)}</strong><small>{summary.downloadsPartial ? t("Downloads (letzte 30 Versionen)") : t("Downloads gesamt")}</small></div>
      <div><CircleDot size={18} /><strong>{count(summary.openIssues)}</strong><small>{t("Offene Issues")}</small></div>
      <div><GitPullRequest size={18} /><strong>{count(summary.openPulls)}</strong><small>{t("Offene Pull Requests")}</small></div>
    </div>
    {summary.release && <p className="gh-release"><Tag size={16} /><strong>{summary.release.tag}</strong> · {day(summary.release.date)} · {t("{n} Downloads", { n: count(summary.release.downloads) })}{summary.release.prerelease ? " · " + t("Vorabversion") : ""}</p>}
    {summary.actions && <p className="gh-release"><RunIcon run={summary.actions} /><span>{runLabel(summary.actions)} · {summary.actions.name} · {ago(summary.actions.at ?? 0)}</span>
      {summary.runs && <small className="muted"> · {t("Letzte 10: {ok} erfolgreich, {failed} fehlgeschlagen", { ok: summary.runs.success, failed: summary.runs.failure })}</small>}</p>}
    <h3>{t("Sterne im Verlauf")}</h3>
    {starPoints.filter((p) => Number.isFinite(p.stars)).length > 1 ? <HistoryChart points={starPoints} /> : <p className="muted">{t("Noch zu wenige Messpunkte.")}</p>}
    <p className="muted">{stars?.complete ? t("Vollständiger Verlauf aus den Daten von GitHub.") : t("Erfasst von EmberDeck seit {date}. Ältere Werte liefert GitHub für Downloads nicht.", { date: summary.history?.since ?? "—" })}</p>
    {!stars && <button className="secondary-button" disabled={busy} onClick={async () => { setBusy(true); try { setStars(await run("github.stars", deviceArgs({ repo: summary.repo }, ["repo"])) ?? null); } finally { setBusy(false); } }}>
      {busy ? <LoaderCircle className="spin" size={16} /> : <Star size={16} />}{t("Vollständigen Sterne-Verlauf laden")}</button>}
    {stars && !stars.complete && stars.reason && <p className="info-box">{t(stars.reason)}</p>}
    <h3>{t("Downloads im Verlauf")}</h3>
    {local.filter((p) => p.downloads != null).length > 1 ? <HistoryChart points={local.map((p) => ({ date: p.date, stars: p.downloads ?? NaN }))} /> : <p className="muted">{t("EmberDeck sammelt die Downloads ab jetzt täglich; der Verlauf erscheint nach einigen Tagen.")}</p>}
    {!!summary.releases?.length && <><h3>{t("Downloads pro Version")}</h3>
      <div className="gh-bars">{(() => { const max = Math.max(1, ...summary.releases!.map((r) => r.downloads)); return summary.releases!.map((r) => <div key={r.tag} className="gh-bar-row">
        <span>{r.tag}</span><span className="gh-bar"><i style={{ width: `${(r.downloads / max) * 100}%` }} /></span><strong>{count(r.downloads)}</strong></div>); })()}</div></>}
    {!!summary.commits?.length && <><h3>{t("Letzte Commits")}</h3>
      <div className="gh-rows">{summary.commits!.map((c) => <div key={c.sha} className="gh-row"><GitCommitHorizontal size={16} /><span><strong>{c.message}</strong><small>{[c.sha, c.author, ago(c.date ?? 0)].filter(Boolean).join(" · ")}</small></span></div>)}</div></>}
  </div>;
}

/** Step line of a history (dates on the x axis, first and last value labelled). */
function HistoryChart({ points }: { points: { date: string; stars: number }[] }) {
  const clean = points.filter((p) => Number.isFinite(p.stars));
  const line = sparkline(clean.map((p) => p.stars), 300, 80);
  return <figure className="gh-chart">
    <svg viewBox="0 0 300 80" preserveAspectRatio="none" aria-hidden="true"><polyline points={line} /></svg>
    <figcaption><span>{clean[0]?.date} · {count(clean[0]?.stars)}</span><span>{clean.at(-1)?.date} · {count(clean.at(-1)?.stars)}</span></figcaption>
  </figure>;
}

function IssueList({ repo, authenticated }: { repo: string; authenticated: boolean }) {
  const [mine, setMine] = useState(false);
  const open = useOpenLink();
  const all = useDetail(repo, "issues", !mine);
  const own = useDetail(repo, "mine", mine);
  const data = mine ? own : all;
  return <>
    <div className="choice-chips" role="radiogroup" aria-label={t("Issues")} style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
      <button role="radio" aria-checked={!mine} className={!mine ? "active" : ""} onClick={() => setMine(false)}>{t("Offene Issues")}</button>
      <button role="radio" aria-checked={mine} className={mine ? "active" : ""} disabled={!authenticated} onClick={() => setMine(true)}>{t("Meine Issues")}</button>
    </div>
    {!authenticated && <p className="muted">{t("„Meine Issues“ braucht ein GitHub-Token (Einstellungen → Integrationen).")}</p>}
    {!data ? <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Wird geladen …")}</p> : data.error ? <p className="info-box warn">{t(data.error)}</p>
      : !data.items.length ? <p className="muted">{t("Keine Issues.")}</p>
      : <div className="gh-rows">{data.items.map((i) => <button key={i.number} className="gh-row" onClick={() => open(i.url)}>
        {i.state === "closed" ? <CircleCheck size={16} className="gh-done" /> : <CircleDot size={16} className="gh-ok" />}
        <span><strong>#{i.number} {i.title}</strong><small>{[i.author, ago(i.date ?? 0), i.comments ? t("{n} Kommentare", { n: i.comments }) : null, ...(i.labels ?? [])].filter(Boolean).join(" · ")}</small></span></button>)}</div>}
  </>;
}
function PullList({ repo }: { repo: string }) {
  const data = useDetail(repo, "pulls", true);
  const open = useOpenLink();
  if (!data) return <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Wird geladen …")}</p>;
  if (data.error) return <p className="info-box warn">{t(data.error)}</p>;
  if (!data.items.length) return <p className="muted">{t("Keine offenen Pull Requests.")}</p>;
  return <div className="gh-rows">{data.items.map((p) => <button key={p.number} className="gh-row" onClick={() => open(p.url)}>
    <GitPullRequest size={16} className={p.draft ? "gh-neutral" : "gh-ok"} />
    <span><strong>#{p.number} {p.title}</strong><small>{[p.draft ? t("Entwurf") : null, p.author, ago(p.date ?? 0), p.checks === "success" ? t("Checks bestanden") : p.checks === "failure" ? t("Checks fehlgeschlagen") : p.checks === "running" ? t("Checks laufen") : null].filter(Boolean).join(" · ")}</small></span>
    {p.checks && <RunIcon run={{ status: p.checks === "running" ? "in_progress" : "completed", conclusion: p.checks }} />}
  </button>)}</div>;
}
function RunList({ repo }: { repo: string }) {
  const data = useDetail(repo, "runs", true);
  const open = useOpenLink();
  if (!data) return <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Wird geladen …")}</p>;
  if (data.error) return <p className="info-box warn">{t(data.error)}</p>;
  if (!data.items.length) return <p className="muted">{t("Keine Workflow-Läufe. GitHub Actions ist hier nicht eingerichtet.")}</p>;
  return <div className="gh-rows">{data.items.map((r, i) => <button key={i} className="gh-row" onClick={() => open(r.url)}>
    <RunIcon run={r} /><span><strong>{r.title || r.name}</strong><small>{[r.name, r.branch, r.evt, `#${r.number}`, ago(r.at ?? 0)].filter(Boolean).join(" · ")}</small></span></button>)}</div>;
}
function ReleaseList({ repo }: { repo: string }) {
  const data = useDetail(repo, "releases", true);
  const open = useOpenLink();
  if (!data) return <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Wird geladen …")}</p>;
  if (data.error) return <p className="info-box warn">{t(data.error)}</p>;
  if (!data.items.length) return <p className="muted">{t("Noch keine Releases.")}</p>;
  return <div className="gh-rows">{data.items.map((r) => <button key={r.tag} className="gh-row" onClick={() => open(r.url)}>
    <Tag size={16} /><span><strong>{r.tag}{r.prerelease ? " · " + t("Vorabversion") : ""}</strong>
      <small>{day(r.date)} · {t("{n} Downloads", { n: count(r.assets.reduce((s, a) => s + a.downloads, 0)) })}</small>
      {r.assets.length > 0 && <small className="gh-assets">{r.assets.slice(0, 6).map((a) => `${a.name}: ${count(a.downloads)}`).join(" · ")}</small>}</span></button>)}</div>;
}

/* ---------------- new issue / feature request ---------------- */
export type Template = { file: string; name: string; description?: string; title?: string; labels: string[]; body?: string | null; form: boolean };
export type IssueKind = "bug" | "feature";
/** Composer with preview: type (bug report or feature request), template, title and text. Without a token it opens
 * GitHub's form prefilled in the browser; with one it creates the issue after a confirmation. */
export function IssueComposer({ repo, authenticated, onDone, preset }: {
  repo: string; authenticated: boolean; onDone?: () => void;
  /** EmberDeck's own feedback: fixed template files and extra form fields (version …). */
  preset?: { templates: Record<IssueKind, string>; fields: (kind: IssueKind, text: string) => Record<string, string> };
}) {
  const { run, toast } = useDeckActions();
  const open = useOpenLink();
  const [kind, setKind] = useState<IssueKind>("bug");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [direct, setDirect] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [templates, setTemplates] = useState<Template[] | null>(preset ? [] : null);
  const [template, setTemplate] = useState("");
  useEffect(() => {
    if (preset) return;
    let live = true;
    void run("github.details", { repo, part: "templates" }).then((r) => { if (live) setTemplates(r?.items ?? []); });
    return () => { live = false; };
  }, [repo, run, preset]);
  const chosen = templates?.find((x) => x.file === template);
  const matching = useMemo(() => templates?.filter((x) => kind === "bug" ? /bug|fehler|error|problem/i.test(x.file + x.name) : /feature|idea|wunsch|enhancement/i.test(x.file + x.name)) ?? [], [templates, kind]);
  useEffect(() => { if (!preset) setTemplate(matching[0]?.file ?? ""); }, [kind, templates]); // eslint-disable-line react-hooks/exhaustive-deps
  const labels = chosen?.labels.length ? chosen.labels : [kind === "bug" ? "bug" : "enhancement"];
  const fullTitle = (chosen?.title && !title.startsWith(chosen.title) ? chosen.title + " " : "") + title.trim();
  const valid = title.trim().length >= 3;
  const submit = async () => {
    setBusy(true);
    try {
      if (direct && authenticated) {
        const created = await run("github.createIssue", { repo, title: fullTitle, body, labels });
        if (created) { toast(t("Issue #{n} angelegt.", { n: created.number })); setTitle(""); setBody(""); setPreview(false); onDone?.(); }
      } else {
        const file = preset ? preset.templates[kind] : chosen?.file;
        const fields = preset ? preset.fields(kind, body) : undefined;
        const result = await run("github.issueUrl", { repo, title: fullTitle, body: preset ? "" : body, template: file, labels: chosen?.form || preset ? [] : labels, fields });
        if (result?.url) { open(result.url); toast(t("GitHub öffnet sich im Browser. Dort prüfen und absenden.")); setPreview(false); }
      }
    } finally { setBusy(false); }
  };
  return <div className="issue-composer">
    <div className="issue-kinds" role="radiogroup" aria-label={t("Art")}>
      <button role="radio" aria-checked={kind === "bug"} className={`issue-kind bug ${kind === "bug" ? "active" : ""}`} onClick={() => setKind("bug")}><Bug size={20} /><span><strong>{t("Fehlerbericht")}</strong><small>{t("Etwas funktioniert nicht wie erwartet.")}</small></span></button>
      <button role="radio" aria-checked={kind === "feature"} className={`issue-kind feature ${kind === "feature" ? "active" : ""}`} onClick={() => setKind("feature")}><Lightbulb size={20} /><span><strong>{t("Funktionswunsch")}</strong><small>{t("Eine Idee oder Verbesserung.")}</small></span></button>
    </div>
    {!preset && templates && templates.length > 0 && <label className="field">{t("Vorlage des Repositories")}
      <select value={template} onChange={(e) => setTemplate(e.target.value)}>
        <option value="">{t("Ohne Vorlage")}</option>
        {templates.map((x) => <option key={x.file} value={x.file}>{x.name}{x.description ? ` – ${x.description}` : ""}</option>)}
      </select></label>}
    <label className="field">{t("Titel")}<input value={title} maxLength={200} placeholder={kind === "bug" ? t("Kurz: was passiert?") : t("Kurz: was wünschst du dir?")} onChange={(e) => setTitle(e.target.value)} /></label>
    <label className="field">{kind === "bug" ? t("Was ist passiert? Welche Schritte führen dahin?") : t("Welches Problem soll das lösen, und wie stellst du es dir vor?")}
      <textarea value={body} rows={6} maxLength={5000} onChange={(e) => setBody(e.target.value)} placeholder={chosen?.body ?? ""} /></label>
    <p className="info-box warn"><TriangleAlert size={16} />{t("Issues sind öffentlich. Keine Passwörter, Tokens, Adressen, Namen oder privaten Screenshots einfügen.")}</p>
    {authenticated && <label className="toggle-row"><span><strong>{t("Direkt auf GitHub anlegen")}</strong><small>{t("Mit deinem Token, nach einer Vorschau. Sonst öffnet sich das Formular von GitHub im Browser.")}</small></span>
      <input type="checkbox" role="switch" aria-label={t("Direkt auf GitHub anlegen")} checked={direct} onChange={(e) => setDirect(e.target.checked)} /></label>}
    <button className="primary-button" disabled={!valid} onClick={() => setPreview(true)}><MessageSquareText size={18} />{t("Vorschau")}</button>
    {preview && <Dialog title={t("Vorschau prüfen")} subtitle={repo} icon={kind === "bug" ? <Bug size={22} /> : <Lightbulb size={22} />} onClose={() => setPreview(false)}>
      <div className="issue-preview">
        <span className={`issue-badge ${kind}`}>{kind === "bug" ? t("Fehlerbericht") : t("Funktionswunsch")}</span>
        <h3>{fullTitle}</h3>
        <pre>{body || t("(ohne Beschreibung)")}</pre>
        <small className="muted">{[t("Repository: {repo}", { repo }), labels.length ? t("Labels: {labels}", { labels: labels.join(", ") }) : null, chosen ? t("Vorlage: {name}", { name: chosen.name }) : null].filter(Boolean).join(" · ")}</small>
        <p>{direct && authenticated ? t("EmberDeck legt das Issue jetzt mit deinem Token öffentlich an.") : t("EmberDeck öffnet das Formular von GitHub vorausgefüllt im Browser; abgeschickt wird erst dort.")}</p>
      </div>
      {busy ? <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Wird gesendet …")}</p>
        : <ConfirmActions label={direct && authenticated ? t("Issue anlegen") : t("Im Browser öffnen")} onCancel={() => setPreview(false)} onConfirm={() => void submit()} />}
    </Dialog>}
  </div>;
}

/** "Feedback geben" in Hilfe & Info: bug reports and feature wishes for EmberDeck itself (its own issue forms). */
export function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const { version } = useDeckStatus();
  return <Dialog title={t("Feedback geben")} subtitle={t("Fehler melden oder Funktionen wünschen")} icon={<Plus size={22} />} onClose={onClose}>
    <p className="muted">{t("Dein Feedback landet als öffentliches Issue im EmberDeck-Repository auf GitHub. Dafür brauchst du ein GitHub-Konto; EmberDeck füllt nur Titel, Text und die Version aus.")}</p>
    <IssueComposer repo={appRepository()} authenticated={false}
      preset={{
        templates: { bug: "bug_report.yml", feature: "feature_request.yml" },
        fields: (kind, text): Record<string, string> => kind === "bug" ? { version: version || "", steps: text } : { idea: text },
      }} />
  </Dialog>;
}

// The GitHub card on a phone or tablet: the repositories in the shared list (direct/FitList.tsx), each with its name, its
// numbers and its last build. repoLayout says what a cell of a size holds: the lowest one the name with the build's sign
// (each state has a shape of its own) and the numbers that have room beside it, a low one the numbers below the name, a
// higher one also the build and the newest version in words, the numbers with their words, the stars' course and the last
// commits, in this order. All repositories of a card look the same and say the same kind of words. Numbers are never
// shortened: words that have no room beside them are left out. On a card for one repository "+N" ends its last line. A tap
// opens the widget's own detail view (GitHubWidget.tsx).
// Loaded only there (GitHubWidget.tsx lazyPart), so the panel never loads it.
import { useRef } from "react";
import { CircleDot, Download, GitBranch, GitCommitHorizontal, GitPullRequest, Star, Tag, TriangleAlert, type LucideIcon } from "lucide-react";
import { nameWidth } from "../evenRow";
import type { GithubPart } from "../featureConfig";
import { count, day, HistoryLine, repoLabel, repoMetric, RunIcon, runLabel, runState, type RepoSummary, type ReposResult } from "../GitHubWidget";
import { t } from "../i18n";
import { timeOfDay } from "../calendarTime";
import { ago } from "../InfoWidgets";
import { useLetters } from "./cardLetters";
import type { CardSize } from "./direct/controlStyle";
import { FitList, type FitCell, type FitEntry, type FitSpec } from "./direct/FitList";
import { flow, lettersOf, type Measure } from "./direct/lines";
import "../locales/en-cards-play";
import "./gitHubDirect.css";

/** The name and the numbers below it. */
export const repoSpec: FitSpec = { width: 140, height: () => 48, max: 240, ideal: 4 };

interface RepoNumber { icon: LucideIcon; value: string; label: string }
/** What there is to count, most important first; the newest version where nothing is counted. */
export function repoNumbers(r: RepoSummary, parts: readonly GithubPart[]): RepoNumber[] {
  const all: [GithubPart, LucideIcon, number | null | undefined, string][] = [["stars", Star, r.stars, t("Sterne")],
    ["downloads", Download, r.downloadsTotal, t("Downloads")], ["issues", CircleDot, r.openIssues, t("Issues")], ["pulls", GitPullRequest, r.openPulls, t("PRs")]];
  const numbers = all.flatMap(([part, icon, n, label]) => (parts.includes(part) && n != null ? [{ icon, value: count(n), label }] : []));
  return numbers.length || !parts.includes("release") || !r.release?.tag ? numbers : [{ icon: Tag, value: r.release.tag, label: t("Neueste Version") }];
}

export interface RepoFacts { name: string; numbers: readonly Pick<RepoNumber, "value" | "label">[] }
/** What the card's repositories have; `more`: "+N" ends the last line. */
export interface RepoHas { build?: boolean; release?: boolean; chart?: boolean; commits?: number; more?: boolean }
export interface RepoLayout {
  /** "flat": the name and beside it the numbers; "line": the picture, beside it the name with the numbers below it;
   * "stack": all parts below each other. */
  form: "flat" | "line" | "stack";
  /** The picture. */
  face: boolean;
  /** How many numbers of each repository, and how they stand: a row, columns with their words, or a line for each, with
   * words where `named`. */
  numbers: number[]; look: "row" | "columns" | "lines"; named: boolean;
  /** The build has a line (else its sign ends the numbers' row), the newest version, the stars' course, commits. */
  build: boolean; release: boolean; chart: boolean; commits: number;
}

const mean: Measure = (text) => nameWidth(text, 1);
/** How many numbers have room in a row. */
function inRow(numbers: RepoFacts["numbers"], room: number, em: Measure): number {
  let used = 0;
  const over = numbers.findIndex(({ value }, i) => (used += (i ? 28 : 17) + em(value) * 14) > room);
  return over < 0 ? numbers.length : over;
}
/** Heights in CSS px at text size 1: the name with the line under it, a gap between two parts, the row of numbers, what
 * their words need more in columns, a line with its gap, the stars' course. */
const HEAD = 37, GAP = 8.5, ROW = 18, WORDS = 24, LINE = 22, CHART = 56;
/** The picture beside the text, the build's sign and "+N" at the end of a line. */
const FACE = 46, SIGN = 27, MORE = 28;
/** What the repositories of a card show in cells of `width` × `height` CSS px (their padding taken off); `em`: how wide its
 * letters are. */
export function repoLayout({ width, height }: CardSize, repos: readonly RepoFacts[], has: RepoHas = {}, em: Measure = mean): RepoLayout {
  const sign = has.build ? SIGN : 0, more = has.more ? MORE : 0, end = { named: false, build: false, release: false, chart: false, commits: 0 };
  // Not even in the smallest letters (12 px) a number has room beside the build's sign and "+N": these have a line of their own.
  const tight = sign + more > 0 && repos.some(({ numbers }) => numbers.length > 0 && !inRow(numbers, (width * 14) / 12 - sign - more, em));
  const form = height < 36 ? "flat" : height < (tight ? 90 : 74) ? "line" : "stack";
  // The name comes first: only numbers that leave it whole.
  if (form === "flat") return { form, face: false, numbers: repos.map(({ name, numbers }) => inRow(numbers, width - em(name) * 14 - 12 - sign - more, em)), look: "row", ...end };
  /** The row of numbers in `room` px: at least one. */
  const row = (room: number) => ({ numbers: repos.map(({ numbers }) => Math.max(Math.min(1, numbers.length), inRow(numbers, room, em))), look: "row" as const });
  if (form === "line") {
    if (tight) return { form, face: false, ...(height < 48 ? { numbers: repos.map(() => 0), look: "row" } : row(width)), ...end, build: height >= 48 };
    // The picture only where it costs no number.
    const room = width - sign - more, face = width >= 180 && repos.every(({ numbers }) => inRow(numbers, room - FACE, em) === numbers.length);
    return { form, face, ...row(room - (face ? FACE : 0)), ...end };
  }
  // In this order, each only after the one before it: so a higher cell never shows less than a lower one.
  const most = Math.max(0, ...repos.map(({ numbers }) => numbers.length));
  let left = height - HEAD - (most ? GAP + ROW : 0), open = true;
  const take = (px: number) => { open = open && left >= px; if (open) left -= px; return open; };
  const build = (!!has.build || tight) && take(GAP + LINE - 5), release = !!has.release && take(build ? LINE : GAP + LINE - 5);
  const signs = row(build || release ? width : width - sign - more);
  // Words with the numbers: in columns where every word has room, else a line for each number; without them a line for each
  // where a row does not hold all numbers.
  const every = (test: (number: RepoFacts["numbers"][number]) => boolean) => repos.every(({ numbers }) => numbers.every(test));
  const column = (width - (most - 1) * 10) / most, columns = every(({ value, label }) => Math.max(em(label) * 12.5, em(value) * 21) <= column);
  const named = columns || every(({ value, label }) => em(label) * 12.8 + em(value) * 14 + 30 <= width);
  const larger = named || repos.some(({ numbers }, i) => signs.numbers[i] < numbers.length);
  const lines = most > 0 && take(columns || !larger ? WORDS : most * LINE - ROW) && larger;
  // The other lines of a long name come before what follows (HEAD has one).
  left -= 18 * Math.max(0, ...repos.map(({ name }) => flow(name, (width - (width >= 124 ? FACE : 0)) / 14, lettersOf(1, em)).lines.length - 1));
  const chart = !!has.chart && take(GAP + CHART), commits = open ? Math.min(has.commits ?? 0, Math.max(0, Math.floor((left - GAP + 5) / LINE))) : 0;
  return { form, face: width >= 124, ...(lines ? { numbers: repos.map(({ numbers }) => numbers.length), look: columns ? "columns" : "lines" } : signs), named: lines && named, build, release, chart, commits };
}

type Run = NonNullable<RepoSummary["actions"]>;
const nameOf = (r: RepoSummary) => r.name ?? r.repo.split("/")[1] ?? r.repo;
const starred = (r: RepoSummary) => (r.history?.points ?? []).filter((p) => p.stars != null).length > 2;
/** What a line says about each of `items` in `room` em: the first of these wordings that has room for all of them, so a
 * card's repositories say the same kind of words. */
export function sameWords<T>(items: readonly T[], wordings: readonly ((item: T) => string[])[], room: number, em: Measure = mean): (item: T) => string[] {
  return wordings.find((words) => items.every((item) => words(item).reduce((sum, word, i) => sum + em(word) + (i ? 1.15 : 0), 0) <= room)) ?? (() => []);
}
const buildWords = [(run: Run) => [runLabel(run), ago(run.at ?? 0)], (run: Run) => [runState(run), ago(run.at ?? 0)], (run: Run) => [runState(run)], (run: Run) => [ago(run.at ?? 0)]];
type Release = NonNullable<RepoSummary["release"]>;
const releaseWords = [(r: Release) => [r.tag ?? "", day(r.date), t("{n} Downloads", { n: count(r.downloads) })], (r: Release) => [r.tag ?? "", day(r.date)], (r: Release) => [r.tag ?? ""]];
/** Why a repository has no values, in a word: where the PC's sentence has no room. */
const inShort = (error: string) => (/Limit/.test(error) ? t("GitHub-Limit") : /^(Repository n|N)icht gefunden/.test(error) ? t("Nicht gefunden") : t("Nicht erreichbar"));

interface Shown { r: RepoSummary; name: string; numbers: RepoNumber[] }
/** What these repositories have besides their numbers. */
function hasOf(repos: readonly Shown[], parts: readonly GithubPart[]): RepoHas {
  const some = (part: GithubPart, test: (r: RepoSummary) => unknown) => parts.includes(part) && repos.some(({ r }) => r.ok && test(r));
  return { build: some("actions", (r) => r.actions), release: repos.some(({ numbers }) => numbers[0]?.icon !== Tag) && some("release", (r) => r.release?.tag),
    chart: some("stars", starred), commits: parts.includes("commits") ? Math.max(0, ...repos.map(({ r }) => (r.ok && r.commits?.length) || 0)) : 0 };
}

function Repo({ r, parts, cell, all, em }: { r: RepoSummary; parts: readonly GithubPart[]; cell: FitCell; all: readonly Shown[]; em: Measure }) {
  // (The only repository of a card has no surface of its own, so no padding, and nobody to look like.)
  const repos = cell.alone ? all.filter((repo) => repo.r === r) : all, index = repos.findIndex((repo) => repo.r === r), { name, numbers } = repos[index];
  const box = cell.alone ? cell : { width: cell.width - 24, height: cell.height - 12 }, fit = repoLayout(box, repos, { ...hasOf(repos, parts), more: cell.badge }, em);
  const flat = fit.form === "flat", stack = fit.form === "stack", room = box.width - (stack || !fit.face ? 0 : FACE) - (cell.badge ? MORE : 0);
  const shows = (part: GithubPart) => r.ok && parts.includes(part), more = cell.badge && <i className="repo-more" aria-hidden="true">+{all.length - 1}</i>;
  const run = shows("actions") ? r.actions : null, release = fit.release && shows("release") && numbers[0]?.icon !== Tag && r.release?.tag ? r.release : null;
  const lines = r.ok && (fit.build && (run || more) || release) && <span className="repo-lines">
    {fit.build && (run || more) && <span className="fit-meta">{run && <><RunIcon run={run} />
      {sameWords(repos.flatMap(({ r }) => (r.ok && r.actions ? [r.actions] : [])), buildWords, room / 12.9 - 1.6, em)(run).map((word) => <span key={word}>{word}</span>)}</>}{!release && more}</span>}
    {release && <span className="fit-meta"><Tag aria-hidden="true" />
      {sameWords(repos.flatMap(({ r }) => (r.ok && r.release?.tag ? [r.release] : [])), releaseWords, room / 12.9 - 1.6, em)(release).map((word) => <span key={word}>{word}</span>)}{more}</span>}
  </span>;
  const row = r.ok && (fit.numbers[index] > 0 || !fit.build && (run || !lines && more)) && <span className="repo-numbers" data-look={fit.look} data-text="whole">
    {numbers.slice(0, fit.numbers[index]).map(({ icon: Icon, value, label }) => <span key={label}>
      {fit.look !== "columns" && <Icon aria-hidden="true" />}{fit.named && <small>{label}</small>}<b>{value}</b>
    </span>)}
    {run && !fit.build && <RunIcon run={run} />}{!lines && more}
  </span>;
  /** Why there are no values, in the wording that has room in the normal letters: the list only grows them where it stays whole. */
  const why = () => {
    const error = r.error ?? "", said = error ? t(error) : t("GitHub ist nicht erreichbar.");
    const has = Math.floor((box.height - 18) / 17), need = flow(`OO${said}`, room / 12.9, lettersOf(1, em));
    return need.long || need.lines.length > Math.max(1, has) ? inShort(error) : said;
  };
  return <span className="repo" data-form={fit.form}>
    <span className="repo-head">
      {fit.face && (r.avatar ? <img src={r.avatar} alt="" className="repo-face" draggable={false} /> : <span className="repo-face"><GitBranch aria-hidden="true" /></span>)}
      <span className="fit-text">
        <strong data-text="">{name}</strong>
        {!r.ok ? <span className="repo-why"><TriangleAlert aria-hidden="true" />{!flat && <span className="fit-rest" data-text="">{why()}</span>}{more}</span>
          : stack ? <span className="fit-rest" data-text="1">{box.width >= 228 && r.description || r.repo.split("/")[0]}</span> : row}
        {!stack && lines}
      </span>
    </span>
    {stack && row}
    {stack && lines}
    {fit.chart && starred(r) && <span className="repo-chart"><small>{t("Sterne im Verlauf")}</small><HistoryLine points={r.history!.points} field="stars" /></span>}
    {fit.commits > 0 && shows("commits") && !!r.commits?.length && <span className="repo-lines">{r.commits.slice(0, fit.commits).map((c) => <span key={c.sha} className="repo-commit">
      <GitCommitHorizontal aria-hidden="true" /><span data-text="1">{c.message}</span>{box.width >= 190 && <small>{ago(c.date ?? 0)}</small>}</span>)}</span>}
  </span>;
}

/** GitHub's limit and numbers that are not today's stay visible under the entries. */
export function GitHubDirect({ list, parts, result, onOpen }: { list: RepoSummary[]; parts: readonly GithubPart[]; result: ReposResult; onOpen: (repo: string) => void }) {
  const root = useRef<HTMLDivElement>(null), { em } = useLetters(root);
  const limited = result.rate.remaining != null && result.rate.remaining <= 2, time = timeOfDay((result.rate.reset ?? 0) * 1000);
  const lines = [limited && t("GitHub-Limit erreicht, neue Werte ab {time}", { time }), list.some((r) => r.stale) && t("Zuletzt bekannter Stand")].filter((line): line is string => !!line);
  const short = limited ? [t("GitHub-Limit bis {time}", { time }), t("Limit bis {time}", { time }), t("Limit")] : [t("Alter Stand")];
  const all = list.map((r): Shown => ({ r, name: nameOf(r), numbers: r.ok ? repoNumbers(r, parts) : [] }));
  const entries = list.map((r): FitEntry => ({
    key: r.repo, className: r.ok ? undefined : "failed",
    label: [repoLabel(r, repoMetric(r, [...parts])), r.ok && parts.includes("actions") && runLabel(r.actions)].filter(Boolean).join(". "),
    content: (cell) => <Repo r={r} parts={parts} cell={cell} all={all} em={em} />,
  }));
  return <div ref={root} className="github-list"><FitList kind="github" entries={entries} spec={repoSpec} title={t("Repositories")} icon={<GitBranch size={20} />} onPick={onOpen} status={{ lines, warn: true, short }} /></div>;
}

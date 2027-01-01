// An agent's answer as parts to draw (Answer.tsx): the Markdown agents really write, read by a small parser of our own.
//
// The text is not trusted. It comes out as data only – no HTML, no pictures, no addresses but http and https – and whatever is
// not understood stays readable text. Reading takes time in proportion to the length: every line is looked at once per level
// (at most `maxDepth`), searches inside a line are bounded, no pattern here can backtrack, and past `maxParts` parts the rest
// stands as it is. markdown.test.ts feeds it 200 KB of every nesting that is known to stop other parsers.

// Everything that is shown as running text passes `readable` (plainText.ts) here, before anybody can draw it: no character
// that turns the direction of the text reaches a sentence, a link's label, a headline or a cell. Code keeps its characters;
// whoever draws it shows them as markers.
import { readable } from "./plainText";

export type Inline =
  | { t: "text" | "code"; text: string }
  | { t: "strong" | "em" | "del"; of: Inline[] }
  /** A web address (webAddress); `text` is empty where the address stands alone. */
  | { t: "link"; text: string; href: string }
  /** A file of the project, as agents name them ("[app.ts](C:/…/app.ts:12)"): nothing to open. */
  | { t: "path"; text: string; href: string };
export type Align = "start" | "center" | "end";
export type Block = { /** The lines it was read from (only of the outer parts): the same lines draw the same. */ raw?: string } & (
  | { kind: "text"; text: string }
  /** Shown as it is: too much or too long to take apart. */
  | { kind: "plain"; text: string }
  | { kind: "heading"; level: number; text: string }
  | { kind: "code"; language: string; text: string }
  | { kind: "list"; ordered: boolean; start: number; items: { done: boolean | null; of: Block[] }[] }
  | { kind: "table"; head: string[]; align: Align[]; rows: string[][] }
  | { kind: "quote"; of: Block[] }
  | { kind: "rule" });

/** More than any answer the host sends ("agents.session": 60,000 characters). */
export const maxText = 200_000;
export const maxParts = 2_500;
const maxDepth = 5, maxInline = 10_000, maxColumns = 10, maxRows = 200;

export function parseAnswer(source: string): Block[] {
  const text = source.length > maxText ? source.slice(-maxText) : source;
  return read(text.replace(/\r\n?/g, "\n").split("\n"), 0, { left: maxParts });
}

/* ---------------- lines ---------------- */
const blank = (line: string) => line.trim() === "";
/** Spaces a line begins with; a tab counts as four. */
function indentOf(line: string): number {
  let n = 0;
  for (const c of line) { if (c === " ") n++; else if (c === "\t") n += 4; else break; }
  return n;
}
/** The line without up to `n` of these spaces. */
function dedent(line: string, n: number): string {
  let i = 0;
  for (let taken = 0; i < line.length && taken < n; i++) { if (line[i] === " ") taken++; else if (line[i] === "\t") taken += 4; else break; }
  return line.slice(i);
}
interface Fence { sign: string; length: number; info: string; indent: number }
function fenceOf(line: string): Fence | null {
  const indent = indentOf(line), text = line.trim(), sign = text[0];
  if (indent > 3 || (sign !== "`" && sign !== "~") || !text.startsWith(sign.repeat(3))) return null;
  let length = 3;
  while (text[length] === sign) length++;
  const info = text.slice(length).trim();
  return sign === "`" && info.includes("`") ? null : { sign, length, info, indent };
}
function closes(line: string, fence: Fence): boolean {
  const text = line.trim();
  return text.length >= fence.length && indentOf(line) < 4 + fence.indent && text === fence.sign.repeat(text.length);
}
function headingOf(line: string): { level: number; text: string } | null {
  if (indentOf(line) > 3) return null;
  const text = line.trim();
  let level = 0;
  while (text[level] === "#") level++;
  if (!level || level > 6 || (text.length > level && !/\s/.test(text[level]))) return null;
  let end = text.length;
  while (end > level && text[end - 1] === "#") end--;
  return { level, text: (end < text.length && end > level && /\s/.test(text[end - 1]) ? text.slice(level, end) : text.slice(level)).trim() };
}
const ruleOf = (line: string) => indentOf(line) < 4 && /^(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line.trim());
interface Marker { indent: number; ordered: boolean; start: number; content: number; rest: string }
function markerOf(line: string): Marker | null {
  const indent = indentOf(line), text = line.trimStart(), found = /^(?:([-*+•])|(\d{1,9})[.)])(?=\s|$)/.exec(text);
  if (!found) return null;
  const rest = text.slice(found[0].length), gap = indentOf(rest);
  return { indent, ordered: found[2] !== undefined, start: found[2] === undefined ? 1 : Number(found[2]), content: indent + found[0].length + (gap >= 1 && gap <= 4 ? gap : 1), rest: rest.trimStart() };
}
const isQuote = (line: string) => indentOf(line) < 4 && line.trimStart().startsWith(">");
/** A line that ends the paragraph before it. */
const begins = (line: string) => isQuote(line) || !!fenceOf(line) || !!headingOf(line) || ruleOf(line) || !!markerOf(line);

/** The cells of a table row; a bar inside `code` or behind a backslash belongs to its cell. */
function cellsOf(line: string): string[] {
  const text = line.trim(), cells: string[] = [];
  let cell = "", code = false;
  for (let i = text.startsWith("|") ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\\" && text[i + 1] === "|") { cell += "|"; i++; }
    else if (c === "|" && !code) { cells.push(cell.trim()); cell = ""; }
    else { if (c === "`") code = !code; cell += c; }
  }
  if (cell.trim() || !text.endsWith("|")) cells.push(cell.trim());
  return cells;
}
const underHead = (line: string | undefined) => !!line && line.includes("-") && line.includes("|") && /^[ \t|:-]+$/.test(line);

/* ---------------- parts ---------------- */
function read(lines: readonly string[], depth: number, room: { left: number }): Block[] {
  const out: Block[] = [];
  let i = 0, paragraph = -1;
  const add = (block: Block, from: number) => { room.left--; out.push(depth === 0 ? { ...block, raw: lines.slice(from, i).join("\n") } : block); };
  const endParagraph = () => {
    if (paragraph < 0) return;
    const text = lines.slice(paragraph, i).map((line) => line.trim()).join("\n");
    add(text.length > maxInline ? { kind: "plain", text: readable(text) } : { kind: "text", text }, paragraph);
    paragraph = -1;
  };
  while (i < lines.length) {
    const line = lines[i];
    if (room.left <= 0) {
      endParagraph();
      const from = i, text = lines.slice(i).join("\n");
      i = lines.length;
      if (!blank(text)) add({ kind: "plain", text: readable(text) }, from);
      break;
    }
    if (blank(line)) { endParagraph(); i++; continue; }
    const from = i, fence = fenceOf(line);
    if (fence) {
      endParagraph();
      for (i++; i < lines.length && !closes(lines[i], fence); i++);
      const text = lines.slice(from + 1, i).map((one) => dedent(one, fence.indent)).join("\n");
      i = Math.min(i + 1, lines.length);
      add({ kind: "code", language: fence.info, text }, from);
      continue;
    }
    const heading = headingOf(line);
    if (heading) { endParagraph(); i++; if (heading.text) add({ kind: "heading", ...heading }, from); continue; }
    if (ruleOf(line)) { endParagraph(); i++; add({ kind: "rule" }, from); continue; }
    if (isQuote(line)) {
      endParagraph();
      const own: string[] = [];
      for (; i < lines.length && isQuote(lines[i]); i++) own.push(lines[i].trimStart().slice(1).replace(/^ /, ""));
      add(depth < maxDepth ? { kind: "quote", of: read(own, depth + 1, room) } : { kind: "plain", text: readable(own.join("\n")) }, from);
      continue;
    }
    const marker = markerOf(line);
    // "2026. Das war …" in the middle of a paragraph is no list.
    if (marker && (paragraph < 0 || !marker.ordered || marker.start === 1)) {
      endParagraph();
      const list: Extract<Block, { kind: "list" }> = { kind: "list", ordered: marker.ordered, start: marker.start, items: [] };
      for (let next: Marker | null = marker; next && room.left > 0; ) {
        const own = [next.rest], item: Marker = next;
        let empty = 0;
        next = null;
        for (i++; i < lines.length; i++) {
          const more = lines[i];
          if (blank(more)) { empty++; continue; }
          const indent = indentOf(more), sibling: Marker | null = indent < Math.max(item.content, marker.indent + 2) ? markerOf(more) : null;
          if (sibling && indent <= marker.indent + 1) { if (sibling.ordered === marker.ordered && !ruleOf(more)) next = sibling; break; }
          const inside = indent >= item.content || indent >= marker.indent + 2;
          if (!inside && (empty || begins(more) || !blank(own.at(-1)!) && underHead(more))) break;
          for (; empty; empty--) own.push("");
          own.push(inside ? dedent(more, item.content) : more.trim());
        }
        const box = /^\[([ xX])\](?=\s|$)/.exec(own[0]);
        if (box) own[0] = own[0].slice(3).trimStart();
        room.left--;
        list.items.push({ done: box ? box[1] !== " " : null, of: depth < maxDepth ? read(own, depth + 1, room) : [{ kind: "plain", text: readable(own.join("\n")) }] });
      }
      add(list, from);
      continue;
    }
    if (paragraph < 0 && line.includes("|") && underHead(lines[i + 1])) {
      const head = cellsOf(line), rules = cellsOf(lines[i + 1]);
      if (head.length === rules.length && rules.every((rule) => rule.includes("-"))) {
        for (i += 2; i < lines.length && !blank(lines[i]) && lines[i].includes("|"); i++);
        if (head.length > maxColumns || i - from - 2 > maxRows) { add({ kind: "code", language: "", text: lines.slice(from, i).join("\n") }, from); continue; }
        const rows = lines.slice(from + 2, i).map((row) => {
          const cells = cellsOf(row);
          // Nothing of the answer gets lost: what is too much stands in the last cell.
          return head.map((_, k) => k === head.length - 1 ? cells.slice(k).join(" | ") : cells[k] ?? "");
        });
        room.left -= Math.ceil(rows.length * head.length / 8);
        add({ kind: "table", head, rows, align: rules.map((rule) => (rule.endsWith(":") ? (rule.startsWith(":") ? "center" : "end") : "start")) }, from);
        continue;
      }
    }
    if (depth === 0 && paragraph < 0 && indentOf(line) >= 4) {
      let end = i;
      for (; i < lines.length && (blank(lines[i]) || indentOf(lines[i]) >= 4); i++) if (!blank(lines[i])) end = i;
      i = end + 1;
      add({ kind: "code", language: "", text: lines.slice(from, i).map((one) => dedent(one, 4)).join("\n") }, from);
      continue;
    }
    if (paragraph < 0) paragraph = i;
    i++;
  }
  endParagraph();
  return out;
}

/* ---------------- inside a line ---------------- */
const word = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}_]/u.test(c);
const space = (c: string | undefined) => c === undefined || /\s/.test(c);
/** A web address as the browser would open it; null for anything else ("javascript:", "file:", nonsense) and for one with a
 * name before the host ("https://example.com@example.org" leads to example.org). The host comes out in ASCII, so letters that
 * only look like Latin ones are seen ("xn--…"), and the rest percent-encoded: nothing in it can turn a text. */
export function webAddress(href: string): string | null {
  if (!/^https?:\/\//i.test(href)) return null;
  try { const url = new URL(href); return url.host && !url.username && !url.password ? url.href : null; } catch { return null; }
}
/** Signs of an address that are shown, and how many of them its host may take. */
const maxShown = 70, maxHost = 60;
/** What to show of an address (webAddress): where it really leads. Whose page it is stands at the end of the host
 * ("login.example.com.example.org" is a page of example.org), so that end is always there: a host that is too long loses its
 * beginning, visibly, and what follows it is cut only behind it. `whole`: nothing is missing. */
export function shownAddress(href: string): { text: string; whole: boolean } {
  const { protocol, host, pathname, search, hash } = new URL(href);
  const place = (protocol === "http:" ? "http://" : "") + (host.length > maxHost ? `…${host.slice(1 - maxHost)}` : host), rest = (pathname + search + hash).replace(/^\/$/, "");
  const room = maxShown - place.length, whole = host.length <= maxHost && rest.length <= room;
  return { text: place + (rest.length > room ? `${rest.slice(0, Math.max(0, room - 1))}…` : rest), whole };
}

/** An address standing in the text ends before the punctuation of its sentence. */
function bareAddress(text: string, from: number): string {
  let end = from;
  while (end < text.length && end - from < 2_000 && !/[\s<>"`]/.test(text[end])) end++;
  let open = 0;
  for (let i = from; i < end; i++) if (text[i] === "(") open++; else if (text[i] === ")") open--;
  for (; end > from; end--) {
    const c = text[end - 1];
    if (c === ")" && open < 0) open++;
    else if (!/[.,;:!?'*_\]}“”„]/.test(c)) break;
  }
  return text.slice(from, end);
}
/** Signs of a paragraph that are looked through for links, all its brackets together: far more than real links need. */
const maxLooked = 40_000;
/** "[label](address)" at `from` (the bracket): its parts and where it ends. */
function linkAt(text: string, from: number, looked: { left: number }): { label: string; href: string; end: number } | null {
  if (looked.left <= 0) return null;
  let i = from + 1, depth = 1;
  for (const stop = Math.min(text.length, from + 400); i < stop; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === "[") depth++;
    else if (text[i] === "]" && !--depth) break;
  }
  looked.left -= i - from;
  if (depth || text[i] !== "]" || text[i + 1] !== "(") return null;
  const label = text.slice(from + 1, i), start = i + 2, pointed = text[start] === "<", stop = Math.min(text.length, start + 2_000);
  let end = start + (pointed ? 1 : 0);
  for (let round = 0; end < stop; end++) {
    const c = text[end];
    if (c === "\n" || (pointed ? c === ">" : /\s/.test(c))) break;
    if (!pointed && c === "(") round++;
    else if (!pointed && c === ")" && !round--) break;
  }
  looked.left -= end - start;
  const href = text.slice(start + (pointed ? 1 : 0), end);
  // Behind the address only a title may stand.
  let close = end + (pointed ? 1 : 0);
  if (text[close] !== ")") { close = text.indexOf(")", close); if (close < 0 || close > stop || !/^\s+["'(]/.test(text.slice(end + (pointed ? 1 : 0), end + 4))) return null; }
  return href ? { label, href, end: close + 1 } : null;
}

const marks: Record<string, "strong" | "em" | "del"> = { "**": "strong", "__": "strong", "*": "em", "_": "em", "~~": "del" };
export function parseInline(text: string): Inline[] {
  if (text.length > maxInline) return [{ t: "text", text: readable(text) }];
  const stack: { mark: string; of: Inline[] }[] = [{ mark: "", of: [] }], unclosed = new Set<number>(), looked = { left: maxLooked };
  let plain = "", i = 0;
  const flush = () => { const words = readable(plain); if (words) stack.at(-1)!.of.push({ t: "text", text: words }); plain = ""; };
  const put = (node: Inline) => { flush(); stack.at(-1)!.of.push(node); };
  /** The opening signs above `keep` had no end: they are text. */
  const unwind = (keep: number) => {
    flush();
    while (stack.length > keep) { const { mark, of } = stack.pop()!; stack.at(-1)!.of.push({ t: "text", text: mark }, ...of); }
  };
  while (i < text.length) {
    const c = text[i];
    if (c === "\\" && /[*_`[\]#~|<>]/.test(text[i + 1] ?? "")) { plain += text[i + 1]; i += 2; continue; }
    if (c === "`") {
      let n = 1;
      while (text[i + n] === "`") n++;
      let end = unclosed.has(n) ? -1 : i + n;
      while (end >= 0) {
        end = text.indexOf("`".repeat(n), end);
        if (end < 0) break;
        let m = n;
        while (text[end + m] === "`") m++;
        if (m === n) break;
        end += m;
      }
      if (end < 0) { unclosed.add(n); plain += text.slice(i, i + n); i += n; continue; }
      const inner = text.slice(i + n, end).replace(/\n/g, " ");
      put({ t: "code", text: inner.length > 2 && inner.startsWith(" ") && inner.endsWith(" ") && inner.trim() ? inner.slice(1, -1) : inner });
      i = end + n;
      continue;
    }
    if (c === "*" || c === "_" || c === "~") {
      let n = 1;
      while (text[i + n] === c) n++;
      const before = text[i - 1], after = text[i + n];
      // "Wetter*station*" and "a_b_c" are no emphasis, "**Wetterstation**s" is.
      const free = c === "*" && n >= 2, opens = !space(after) && (free || !word(before)), shuts = !space(before) && (free || !word(after));
      let left = n;
      while (shuts && left) {
        let k = stack.length - 1;
        while (k > 0 && !(stack[k].mark[0] === c && stack[k].mark.length <= left)) k--;
        if (!k || (k === stack.length - 1 && !plain && !stack[k].of.length)) break;
        unwind(k + 1);
        const { mark, of } = stack.pop()!;
        stack.at(-1)!.of.push({ t: marks[mark], of } as Inline);
        left -= mark.length;
      }
      for (const size of opens ? [2, 1] : []) if (left >= size && marks[c.repeat(size)] && stack.length < 12) { flush(); stack.push({ mark: c.repeat(size), of: [] }); left -= size; }
      plain += c.repeat(left);
      i += n;
      continue;
    }
    if (c === "[" || (c === "!" && text[i + 1] === "[")) {
      const picture = c === "!", link = linkAt(text, picture ? i + 1 : i, looked);
      if (link) {
        const label = readable(plainOf(parseInline(link.label))) || link.href, href = webAddress(link.href);
        const scheme = /^[a-z][a-z\d+.-]+:/i.exec(link.href)?.[0].toLowerCase();
        // Never a picture: it would be fetched from wherever the text says.
        if (href) put({ t: "link", text: label, href });
        else if (!scheme || scheme === "file:") put({ t: "path", text: label, href: link.href });
        else plain += `${label} (${link.href})`;
        i = link.end;
        continue;
      }
    }
    if ((c === "h" || c === "H") && !word(text[i - 1]) && /^https?:\/\//i.test(text.slice(i, i + 8))) {
      const address = bareAddress(text, i), href = webAddress(address);
      if (href) {
        if (plain.endsWith("<") && text[i + address.length] === ">") { plain = plain.slice(0, -1); i++; }
        put({ t: "link", text: "", href });
        i += address.length;
        continue;
      }
    }
    plain += c;
    i++;
  }
  unwind(1);
  flush();
  return stack[0].of;
}
/** The words alone, for a link's label. */
export const plainOf = (parts: readonly Inline[]): string => parts.map((part) => "of" in part ? plainOf(part.of) : part.text || (part.t === "link" ? part.href : "")).join("");

/* ---------------- names ---------------- */
// A map: what a block calls itself is the agent's text, and an object knows names nobody gave it ("constructor", "__proto__").
const languages = new Map(Object.entries({
  ts: "TypeScript", tsx: "TypeScript", typescript: "TypeScript", js: "JavaScript", jsx: "JavaScript", javascript: "JavaScript", py: "Python", python: "Python",
  cs: "C#", csharp: "C#", cpp: "C++", c: "C", java: "Java", go: "Go", rs: "Rust", rust: "Rust", php: "PHP", rb: "Ruby", ruby: "Ruby", kt: "Kotlin", swift: "Swift",
  ps1: "PowerShell", powershell: "PowerShell", pwsh: "PowerShell", sh: "Shell", bash: "Shell", shell: "Shell", zsh: "Shell", console: "Shell", bat: "Batch", cmd: "Batch",
  json: "JSON", jsonc: "JSON", yaml: "YAML", yml: "YAML", toml: "TOML", xml: "XML", html: "HTML", css: "CSS", scss: "SCSS", sql: "SQL", md: "Markdown", markdown: "Markdown", diff: "Diff", ini: "INI",
}));
/** The language a code block names, as people write it; empty when it names none. */
export function languageName(info: string): string {
  const name = info.trim().split(/[\s{,:]/)[0].slice(0, 24).replace(/[^\p{L}\p{N}+#._-]/gu, "");
  return languages.get(name.toLowerCase()) ?? name;
}

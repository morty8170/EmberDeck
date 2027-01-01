import "../locales/en-agent-connection";
import "../locales/en-center";
// An agent's answer, drawn from its Markdown (markdown.ts). The text is not trusted: it becomes React elements and text, never
// HTML, never a picture or anything else that would be loaded. A link says where it really leads and opens the way every
// link of EmberDeck does. In code, signs nobody sees or that turn the text are shown as ⟦U+…⟧, and copied that way.
import { memo, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Circle, CircleCheck, ExternalLink } from "lucide-react";
import { useArmed } from "../armed";
import { revealHidden } from "../hiddenText";
import { t, tIn } from "../i18n";
import { useOpenLink } from "../InfoWidgets";
import { languageName, parseAnswer, parseInline, shownAddress, type Block, type Inline } from "./markdown";
import { CopyButton, Pop } from "./parts";

/** `live`: still being written. Only what changed is drawn again (every outer part knows its lines). */
export const Answer = memo(function Answer({ text, live = false }: { text: string; live?: boolean }) {
  const blocks = useMemo(() => parseAnswer(text), [text]);
  return <div className="ki-answer" data-live={live || undefined}>{blocks.map((block, index) => <OuterPart key={index} block={block} />)}</div>;
});
const OuterPart = memo(Part, (before, now) => before.block.kind === now.block.kind && before.block.raw !== undefined && before.block.raw === now.block.raw);

function Part({ block }: { block: Block }): ReactNode {
  switch (block.kind) {
    case "text": return <p><Line text={block.text} /></p>;
    case "plain": return <p className="ki-plain">{block.text}</p>;
    case "heading": {
      // The conversation stands under the window's and the task's own headlines.
      const Tag = block.level < 2 ? "h3" : block.level < 3 ? "h4" : "h5";
      return <Tag><Line text={block.text} /></Tag>;
    }
    case "code": return <Code language={languageName(block.language)} text={block.text} />;
    case "rule": return <hr />;
    case "quote": return <blockquote><Parts blocks={block.of} /></blockquote>;
    case "list": {
      const items = block.items.map(({ done, of }, index) => <li key={index} data-done={done ?? undefined}>
        {done !== null && <span className="ki-tick">{done ? <CircleCheck size={18} aria-label={t("Fertig")} /> : <Circle size={18} aria-label={t("offen")} />}</span>}<Parts blocks={of} /></li>);
      return block.ordered ? <ol start={block.start}>{items}</ol> : <ul>{items}</ul>;
    }
    case "table": return <div className="ki-table" role="region" aria-label={t("Tabelle")} tabIndex={0}><table>
      <thead><tr>{block.head.map((cell, i) => <th key={i} style={{ textAlign: block.align[i] }}><Line text={cell} /></th>)}</tr></thead>
      <tbody>{block.rows.map((row, k) => <tr key={k}>{row.map((cell, i) => <td key={i} style={{ textAlign: block.align[i] }}><Line text={cell} /></td>)}</tr>)}</tbody>
    </table></div>;
  }
}
const Parts = ({ blocks }: { blocks: readonly Block[] }) => blocks.map((block, index) => <Part key={index} block={block} />);

const Line = ({ text }: { text: string }) => <Words parts={useMemo(() => parseInline(text), [text])} />;
function Words({ parts }: { parts: readonly Inline[] }): ReactNode {
  return parts.map((part, index) => {
    switch (part.t) {
      case "text": return part.text;
      case "code": return <code key={index}>{revealHidden(part.text).text}</code>;
      case "strong": return <strong key={index}><Words parts={part.of} /></strong>;
      case "em": return <em key={index}><Words parts={part.of} /></em>;
      case "del": return <del key={index}><Words parts={part.of} /></del>;
      case "path": return <code key={index} title={revealHidden(part.href).text}>{revealHidden(part.text).text}</code>;
      case "link": return <Link key={index} text={part.text} href={part.href} />;
    }
  });
}

/** A link in the text (it breaks over lines like words, which a button would not). Its label is whatever the agent wrote, so
 * where it leads always stands beside it, in a run of its own from left to right: nothing around it can reorder it. Where the
 * address is too long to stand there as a whole, a tap shows it first. */
function Link({ text, href }: { text: string; href: string }) {
  const open = useOpenLink(), at = useRef<HTMLSpanElement>(null), [asking, setAsking] = useState(false);
  const { text: address, whole } = shownAddress(href), own = !!text && text !== href && text !== address;
  const go = () => { if (whole) open(href); else setAsking(true); };
  const key = (event: KeyboardEvent) => { if (event.key === "Enter") { event.preventDefault(); go(); } };
  return <><span ref={at} className="ki-link" role="link" tabIndex={0} title={href} aria-haspopup={whole ? undefined : "dialog"} onClick={go} onKeyDown={key}>{own ? <><bdi>{text}</bdi> <small>(<bdi dir="ltr">{address}</bdi>)</small></> : <bdi dir="ltr">{address}</bdi>}</span>
    <Pop open={asking} anchor={at} label={t("Diese Seite öffnen?")} onClose={() => setAsking(false)}><LinkQuestion href={href} onCancel={() => setAsking(false)} onOpen={() => { setAsking(false); open(href); }} /></Pop></>;
}
/** Whose page it is, large, and the whole address. It counts a moment after it has come up: a double tap on the link is no yes. */
function LinkQuestion({ href, onCancel, onOpen }: { href: string; onCancel: () => void; onOpen: () => void }) {
  const armed = useArmed();
  return <>
    <h3>{t("Diese Seite öffnen?")}</h3>
    <p className="ki-link-host"><bdi dir="ltr">{new URL(href).host}</bdi></p>
    <p className="ki-link-whole"><bdi dir="ltr">{href}</bdi></p>
    <div className="ki-answers"><button type="button" className="ki-btn" data-autofocus onClick={onCancel}>{t("Abbrechen")}</button>
      <button type="button" {...armed(onOpen)} className="primary-button ki-btn ki-main"><ExternalLink size={19} aria-hidden="true" />{t("Im Browser öffnen")}</button></div>
  </>;
}

function Code({ language, text }: { language: string; text: string }) {
  const shown = useMemo(() => revealHidden(text), [text]), pre = useRef<HTMLPreElement>(null);
  const mark = () => { if (pre.current) window.getSelection()?.selectAllChildren(pre.current); };
  return <figure className="ki-code">
    <figcaption><span>{language || tIn("agents", "Code")}</span><CopyButton text={shown.text} label={language ? t("{language} kopieren", { language }) : t("Code kopieren")} mark={mark} /></figcaption>
    <pre ref={pre}><code>{shown.text}</code></pre>
    {shown.hidden && <p className="ki-warn">{t("Enthält Zeichen, die man sonst nicht sieht. Sie stehen hier als ⟦U+…⟧.")}</p>}
  </figure>;
}

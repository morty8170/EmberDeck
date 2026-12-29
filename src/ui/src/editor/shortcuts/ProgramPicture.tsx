// The Windows icon of a program or game on the shelf. The PC reads it only for tiles that come into view, each once.
import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import type { StepFields } from "../../actions/stepCheck";
import type { InstalledProgram } from "../../commands";
import { useDeckActions, type Run } from "../../DeckContext";

const pictures = new Map<string, Promise<string | undefined>>();
/** The icon of a listed program, of a game by "game:" and its id, or of a program that is not listed by "path:" and where it is. One
 * that could not be read is asked for again next time. */
export function pictureOf(run: Run, id: string): Promise<string | undefined> {
  // Only known by its name (a program that is not listed any more): it has a symbol.
  if (id.startsWith("exe:")) return Promise.resolve(undefined);
  let asked = pictures.get(id);
  if (!asked) {
    asked = (id.startsWith("path:") ? run("icon.fromFile", { path: id.slice(5) }, { quiet: true }) : run("programs.icon", { id }, { quiet: true })).then((src) => { if (typeof src === "string" && src) return src; pictures.delete(id); return undefined; });
    pictures.set(id, asked);
  }
  return asked;
}
/** For tests: every picture is read anew. */
export const forgetPictures = () => pictures.clear();

/** Where the picture of what a step starts comes from; undefined: a step with a symbol. */
export function pictureId({ type, target }: Pick<StepFields, "type" | "target">, programs: readonly InstalledProgram[]): string | undefined {
  if (type === "game") return `game:${target}`;
  if (type !== "app" && type !== "package") return undefined;
  return programs.find((p) => p.type === type && p.target.toLowerCase() === target.toLowerCase())?.id ?? (type === "app" && target ? `path:${target}` : undefined);
}

export function ProgramPicture({ id, icon: Icon }: { id: string; icon: LucideIcon }) {
  const { run } = useDeckActions(), box = useRef<HTMLElement>(null), [{ of, src }, setPicture] = useState<{ of: string; src?: string }>({ of: id });
  useEffect(() => {
    let there = true;
    const ask = () => { void pictureOf(run, id).then((found) => { if (there) setPicture({ of: id, src: found }); }); };
    if (typeof IntersectionObserver === "undefined") { ask(); return () => { there = false; }; }
    const seen = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) { seen.disconnect(); ask(); } }, { rootMargin: "120px" });
    seen.observe(box.current!);
    return () => { there = false; seen.disconnect(); };
  }, [run, id]);
  return <i ref={box} className="we-program">{src && of === id ? <img src={src} alt="" /> : <Icon size={26} aria-hidden="true" />}</i>;
}

// A program's own icon as the host read it from its file, its first letter where there is none, a bell for the system sounds.
import { useState } from "react";
import { Bell } from "lucide-react";
import type { Program } from "../mixer";
import "./programSign.css";

export function ProgramSign({ program: { icon, title, system } }: { program: Pick<Program, "icon" | "title" | "system"> }) {
  // A picture that does not load (an icon the PC no longer has) is the letter, until there is another one.
  const [broken, setBroken] = useState<string | null>(null);
  return <span className="mix-app" aria-hidden="true">{system ? <Bell /> : icon && icon !== broken ? <img src={icon} alt="" draggable={false} onError={() => setBroken(icon)} />
    : <b>{Array.from(title.trim())[0]?.toLocaleUpperCase() ?? "?"}</b>}</span>;
}

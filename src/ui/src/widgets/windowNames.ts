// What tells the PC's open windows apart where there is little room (WindowsDirect in listDirect.tsx). Programs write their
// name at the end of a window's title ("Recipes for the week – Browser"): it moves to the second line, beside the icon
// that says it too. Windows of one program often begin alike ("Plan for the next quarter", "Plan for the next year"):
// where the whole title has no room, the part that differs has ("Plan … quarter").

/** `title`: without the program's name. `short`: a shorter one that still tells the window from the others, or the same. */
export interface WindowName { title: string; short: string; program: string }

const bare = (text: string) => text.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** The letters of `part` stand in `text`, in their order ("msedge" in "microsoftedge"). */
const spelled = (part: string, text: string) => { let at = 0; for (const c of text) if (c === part[at]) at++; return at === part.length; };
/** The end of a title names the program: the process's name is in it, or it is short for it. */
function namesProgram(end: string, process: string) {
  const [short, long] = [bare(end), bare(process)].sort((a, b) => a.length - b.length);
  return short.length > 2 && (long.includes(short) || (short[0] === long[0] && spelled(short, long)));
}
const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/** The names of all open windows, in their order. */
export function windowNames(windows: readonly { title: string; process: string }[]): WindowName[] {
  // "Title – Program", "Title - Program", "Title | Program"
  const parts = windows.map(({ title }) => /^(.*\S)\s+[-–—|]\s+(\S.*)$/s.exec(title.trim()));
  const names = windows.map(({ title, process }, i) => {
    const [, start, end] = parts[i] ?? [];
    // Two windows of a program that end alike end with its name, even one the process does not show ("Editor", notepad).
    const named = !!end && (namesProgram(end, process) || windows.some((other, j) => j !== i && other.process === process && parts[j]?.[2] === end && parts[j]?.[1] !== start));
    return named ? { title: start, program: end } : { title: title.trim(), program: capital(process) };
  });
  return names.map(({ title, program }, i) => {
    const words = title.split(/\s+/);
    // The words it begins with like another window of the same program.
    const same = Math.max(0, ...names.map((other, j) => {
      if (j === i || other.title === title || windows[j].process !== windows[i].process) return 0;
      const theirs = other.title.split(/\s+/), differs = words.findIndex((word, k) => word !== theirs[k]);
      return differs < 0 ? 0 : differs;
    }));
    const short = same > 1 ? `${words[0]} … ${words.slice(same).join(" ")}` : title;
    return { title, short: short.length < title.length ? short : title, program };
  });
}

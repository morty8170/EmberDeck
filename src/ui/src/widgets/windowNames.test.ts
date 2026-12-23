import { describe, expect, it } from "vitest";
import { windowNames } from "./windowNames";

const names = (...windows: [title: string, process: string][]) => windowNames(windows.map(([title, process]) => ({ title, process })));

describe("the names of open windows", () => {
  it("leave the program's name at the end of the title to the second line", () => {
    expect(names(["Rezepte für die Woche – Browser", "browser"], ["notes.md - project - Code Studio", "code"], ["Inbox | Mail", "mail"])).toEqual([
      { title: "Rezepte für die Woche", short: "Rezepte für die Woche", program: "Browser" },
      { title: "notes.md - project", short: "notes.md - project", program: "Code Studio" },
      { title: "Inbox", short: "Inbox", program: "Mail" },
    ]);
    // The process is a short form of the name, or the name one of the process.
    expect(names(["Plan – Super Browser", "sbrowser"], ["Table – Calc", "wincalc"]).map((n) => n.program)).toEqual(["Super Browser", "Calc"]);
  });

  it("keep a title that does not name the program, whose process then says it", () => {
    expect(names(["Rechnungen", "files"], ["Band – Lied", "player"])).toEqual([
      { title: "Rechnungen", short: "Rechnungen", program: "Files" },
      { title: "Band – Lied", short: "Band – Lied", program: "Player" },
    ]);
    // A program's name alone is a title.
    expect(names(["Editor", "editor"])[0]).toEqual({ title: "Editor", short: "Editor", program: "Editor" });
  });

  it("know the program by an end that its windows share", () => {
    expect(names(["Plan – Notizen", "notepad"], ["Liste – Notizen", "notepad"]).map((n) => [n.title, n.program])).toEqual([["Plan", "Notizen"], ["Liste", "Notizen"]]);
    // The same end of another program is no name, nor is one window's own.
    expect(names(["Plan – Notizen", "notepad"], ["Liste – Notizen", "player"]).map((n) => n.title)).toEqual(["Plan – Notizen", "Liste – Notizen"]);
  });

  it("say what differs where windows of one program begin alike", () => {
    expect(names(["Projektplanung für das nächste Quartal – Editor", "editor"], ["Projektplanung für das nächste Jahr – Editor", "editor"], ["Einkaufsliste – Editor", "editor"]).map((n) => n.short))
      .toEqual(["Projektplanung … Quartal", "Projektplanung … Jahr", "Einkaufsliste"]);
    // One word the same, the same title twice, the same words in another program: whole.
    expect(names(["Plan A", "editor"], ["Plan B", "editor"], ["Plan A", "editor"]).map((n) => n.short)).toEqual(["Plan A", "Plan B", "Plan A"]);
    expect(names(["Plan for this year", "editor"], ["Plan for this week", "browser"]).map((n) => n.short)).toEqual(["Plan for this year", "Plan for this week"]);
    // The beginning of another title stays whole.
    expect(names(["Plan for this year", "editor"], ["Plan for this year again", "editor"]).map((n) => n.short)).toEqual(["Plan for this year", "Plan … again"]);
  });
});

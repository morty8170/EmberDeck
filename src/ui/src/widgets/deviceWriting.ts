// What a phone or tablet may write into its checklists and notes: widgets/NotesDirect.tsx provides it around the widget,
// for both of its looks (NotesWidgets.tsx). Null on the PC, whose panel changes the widget itself. The device only sends
// what was typed or tapped (commands.ts lists.add, lists.tick, notes.add); the PC writes it.
import { createContext } from "react";
import type { Checklist, ChecklistItem } from "../featureConfig";

export interface ListWriting {
  /** The device has the right „Bedienen“. */
  may: boolean;
  /** The lists with what is on its way to the PC. */
  lists: Checklist[];
  /** Ticks a task or takes its tick back; without the right it says where on the PC that is. */
  tick: (list: Checklist, item: ChecklistItem) => void;
  /** Opens the sheet with every list, this one first; `typing`: with the cursor in the field for a new task. */
  open: (list: Checklist | undefined, typing: boolean, opener: HTMLElement) => void;
  /** Tasks ticked a moment ago, with the state they are still sorted by. */
  stays: ReadonlyMap<string, boolean>;
  /** The task is on its way: it cannot be ticked yet. */
  waits: (item: ChecklistItem) => boolean;
  /** Something was added in the sheet that has just closed: the card's number jumps. */
  pop: boolean;
  /** What the last tap on the card said, for a screen reader. */
  said: string;
}
export interface NoteWriting {
  may: boolean;
  /** Opens the form for a new note; `added` gets the note's id. */
  open: (opener: HTMLElement, added: (id: string) => void) => void;
}
export const ListWritingContext = createContext<ListWriting | null>(null);
export const NoteWritingContext = createContext<NoteWriting | null>(null);

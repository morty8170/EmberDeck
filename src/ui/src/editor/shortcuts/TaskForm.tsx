// A task for an AI agent on this PC: what it should do, and in which folder. Both are needed before there is a button.
import "../../locales/en-editors";
import "../../locales/en-shortcut-editor";
import { useId, useState } from "react";
import { FolderOpen } from "lucide-react";
import { useDeckActions } from "../../DeckContext";
import { t } from "../../i18n";
import { plainLines } from "./StepValue";

/** Answers with "folder\ntask" (deeds.ts). */
export function TaskForm({ onAnswer, onBack }: { onAnswer: (value: string) => void; onBack: () => void }) {
  const { run } = useDeckActions(), id = useId(), [task, setTask] = useState(""), [folder, setFolder] = useState("");
  return <form className="we-form" onSubmit={(event) => { event.preventDefault(); if (task.trim() && folder) onAnswer(`${folder}\n${task.trim()}`); }}>
    <h3>{t("Welche Aufgabe?")}</h3>
    <div className="we-field"><label htmlFor={id}>{t("Diese Aufgabe bekommt die KI")}</label><textarea id={id} className="we-input" autoFocus rows={4} maxLength={2000} value={task} onChange={(event) => setTask(plainLines(event.target.value))} /></div>
    <div className="we-group"><h4>{t("In diesem Ordner")}</h4><button type="button" className="we-quiet" onClick={() => void run("project.pick").then((path) => { if (typeof path === "string" && path) setFolder(path); })}><FolderOpen size={19} aria-hidden="true" /><span className="we-path">{folder || t("Ordner wählen")}</span></button></div>
    <div className="we-starts"><button type="button" className="we-quiet" onClick={onBack}>{t("Zurück")}</button><button type="submit" className="we-quiet we-yes" disabled={!task.trim() || !folder}>{t("Hinzufügen")}</button></div>
  </form>;
}

// The question part of the approval dialog for Claude's multiple-choice questions (AskUserQuestion): every question
// with its short header, all options with their descriptions, and whether one or several answers may be chosen.
// Single choices are a radio group (one Tab stop, arrow keys), multiple choices a group of checkboxes; every option is
// a large touch target. Texts from Claude show invisible or direction-changing characters as markers.
import { useId } from "react";
import { Check } from "lucide-react";
import { t } from "./i18n";
import { useRadioGroup } from "./radioGroup";
import { revealHidden } from "./externalApproval";
import { toggleOption, type ClaudeQuestion } from "./claudeQuestions";

export function ClaudeQuestionForm({ questions, selections, onChange, disabled }: {
  questions: ClaudeQuestion[];
  selections: string[][];
  onChange: (selections: string[][]) => void;
  disabled?: boolean;
}) {
  const hidden = questions.some((q) => [q.question, q.header ?? "", ...q.options.flatMap((o) => [o.label, o.description ?? ""])].some((x) => revealHidden(x).hidden));
  return (
    <div className="claude-questions">
      {questions.map((question, index) => (
        <QuestionField key={index} question={question} chosen={selections[index] ?? []} disabled={disabled}
          onChange={(chosen) => onChange(questions.map((_, i) => (i === index ? chosen : selections[i] ?? [])))} />
      ))}
      {hidden && <p className="error-box">{t("Enthält unsichtbare oder richtungsändernde Zeichen; sie sind als ⟦U+…⟧ markiert. Im Zweifel ablehnen.")}</p>}
    </div>
  );
}

function QuestionField({ question, chosen, onChange, disabled }: {
  question: ClaudeQuestion; chosen: string[]; onChange: (chosen: string[]) => void; disabled?: boolean;
}) {
  const id = useId();
  const multi = question.multiSelect;
  const radios = useRadioGroup(question.options.map((o) => o.label), chosen[0]);
  return (
    <section className="field question claude-question" aria-labelledby={`${id}-text`}>
      <div className="claude-question-meta">
        {question.header && <span className="claude-question-header">{revealHidden(question.header).text}</span>}
        <small id={`${id}-hint`}>{multi ? t("Mehrere Antworten möglich") : t("Eine Antwort wählen")}</small>
      </div>
      <strong id={`${id}-text`} className="claude-question-text">{revealHidden(question.question).text}</strong>
      <div className="question-options" role={multi ? "group" : "radiogroup"} aria-labelledby={`${id}-text`} aria-describedby={`${id}-hint`}
        onKeyDown={multi ? undefined : radios.onKeyDown}>
        {question.options.map((option, index) => {
          const selected = chosen.includes(option.label);
          return (
            <button key={option.label} type="button" role={multi ? "checkbox" : "radio"} aria-checked={selected}
              tabIndex={multi ? undefined : radios.tabIndex(index)} disabled={disabled}
              className={`claude-option${selected ? " active" : ""}`} onClick={() => onChange(toggleOption(question, chosen, option.label))}>
              <span className="claude-option-mark" aria-hidden="true">{multi && selected && <Check size={15} strokeWidth={3} />}</span>
              <span className="claude-option-text">
                <strong>{revealHidden(option.label).text}</strong>
                {option.description && <span>{revealHidden(option.description).text}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

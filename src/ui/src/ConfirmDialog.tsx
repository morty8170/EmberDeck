// One way to confirm what cannot be taken back (DESIGN_SYSTEM.md, "Bestätigungen"): a small window that says what is
// lost, with Cancel focused and the confirmation armed only after a moment (ConfirmActions), so a double tap on the
// button that opened it cannot confirm. What can be taken back is not asked for; it gets a message with "Undo".
import { ConfirmActions, Dialog } from "./dialogs";

export function ConfirmDialog({ title, detail, label, danger = true, onCancel, onConfirm }: {
  /** The question, e.g. "Delete all notifications?". */
  title: string;
  /** What is lost (the dialog's description for screen readers). */
  detail?: string;
  /** The confirming button, e.g. "Delete all". */
  label: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return <Dialog title={title} subtitle={detail} onClose={onCancel}>
    <ConfirmActions danger={danger} label={label} onCancel={onCancel} onConfirm={onConfirm} />
  </Dialog>;
}

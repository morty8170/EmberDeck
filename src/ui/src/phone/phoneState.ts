// What the host says of phones for the card "Vom Handy": the state keys "phone" (PhoneInbox.cs, PhoneState.cs) and "files"
// (RemoteFilesView.cs). Both stay on this PC: no device and no report gets them. What a notification says was written by
// somebody nobody here knows, so it is shown as it is: never through t(), never in a log, a storage or a report.

/** Whether anything can come at all: no phone or tablet is paired; "Handy & Tablet" is switched off; none of them may send it;
 * one may. "app" (notifications alone): none of them runs the EmberDeck app for Android, and nothing else can send any. */
export type PhoneWay = "none" | "off" | "denied" | "app" | "ready";

/** A kind of notification a symbol exists for (host NotifyMessage.Kinds); any other word is "other". */
export type NoticeKind = "message" | "mail" | "missed" | "calendar" | "reminder" | "social" | "other";
export interface PhoneNotice {
  id: string; app: string; kind: string; title: string | null; text: string | null;
  /** When it came on the phone. */
  at: string;
  read: boolean;
  /** 0: no banner; else a number that grows with every change worth one. */
  alert: number;
}
/** `items`: newest first. While Windows is locked `apps` stands in their place: names and numbers alone. */
export interface PhoneNotices { way: PhoneWay; locked: boolean; count: number; items?: PhoneNotice[]; apps?: { app: string; count: number }[] }

export type FileKind = "photo" | "video" | "audio" | "document" | "archive" | "file";
/** `id`: the same as while it was on its way (`running`). */
export interface PhoneFile { id: string; name: string; kind: FileKind; size: number; at: string; /** There is a small picture (`phonePicture`). */ picture: boolean }
/** Why the folder takes nothing ("fine": it does; host RemoteFolderState). */
export type FolderWord = "fine" | "refused" | "missing" | "network" | "link" | "programs" | "noMark" | "unknown";
/** Only while a card shows it (demand "files"). `list`: the newest ones; the numbers count all that are still in the folder
 * (`more`: there are more than the host counts). */
export interface PhoneFiles {
  way: PhoneWay; folder: FolderWord;
  running: { id: string; name: string; kind: FileKind; size: number; received: number }[];
  list: PhoneFile[]; count: number; photos: number; videos: number; more: boolean;
}
/** Where received files go (host "phone.folder"); `refused`: why the folder that was just picked does not work, the one before stays. */
export interface PhoneFolder { path: string; standard: boolean; state: FolderWord; refused: FolderWord | null }

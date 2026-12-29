// What a file or a folder is called without the way to it: the shortcut editor names a button by it (editor/shortcuts/steps.ts), and
// a file for sharing knows such a name again by it (profileShare.ts).
export const fileName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
/** A program or a script without its ending. */
export const bareName = (path: string) => fileName(path).replace(/\.(exe|lnk|bat|cmd|ps1|vbs|ahk)$/i, "");
/** So long a name by itself is at most. */
export const longestName = 60;

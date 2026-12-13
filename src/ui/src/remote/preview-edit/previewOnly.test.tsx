// Rulings R35/R36: what only the device centre's preview needs to edit a layout (this folder) is never part of a phone's
// or tablet's page. The source check: no module outside this folder imports it, statically or dynamically, except the
// phone page's entry, and there only with a dynamic import inside the preview role's branch. The run check: the entry
// as a phone never loads it, as the preview it loads it once, before the interface starts. Because of exactly this the
// phone page's start budget may leave the folder out (bundleBudget.ts, list of R36).
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const src = join(__dirname, "..", "..");
const strip = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sources(join(dir, entry.name));
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : [];
  });
}
/** Every import of the folder in a source: `from "…preview-edit…"` or `import("…preview-edit…")`, type imports aside. */
function folderImports(code: string): { dynamic: boolean; text: string }[] {
  const found: { dynamic: boolean; text: string }[] = [];
  for (const match of strip(code).matchAll(/(import\s+type\b[^;]*?from\s*|export\s+type\b[^;]*?from\s*|from\s*|import\s*\(\s*)["'`]([^"'`]*preview-edit[^"'`]*)["'`]/g))
    if (!/^(import|export)\s+type\b/.test(match[1])) found.push({ dynamic: match[1].startsWith("import"), text: match[0] });
  return found;
}

describe("preview-only code (ruling R35)", () => {
  it("is imported only by the phone page's entry, dynamically, in the preview role", () => {
    const users = sources(src).filter((file) => !relative(src, file).replace(/\\/g, "/").startsWith("remote/preview-edit/"))
      .map((file) => ({ name: relative(src, file).replace(/\\/g, "/"), imports: folderImports(readFileSync(file, "utf8")) }))
      .filter((user) => user.imports.length);
    expect(users.map((user) => user.name)).toEqual(["remoteMain.tsx"]);
    expect(users[0].imports.every((found) => found.dynamic)).toBe(true);
    // The dynamic import sits in the branch of the preview role and nowhere else.
    const entry = strip(readFileSync(join(src, "remoteMain.tsx"), "utf8"));
    const branch = /if \(role === "preview"\) \{([\s\S]*?)\n\}/.exec(entry)?.[1] ?? "";
    expect(folderImports(branch)).toHaveLength(1);
    expect(folderImports(entry.replace(branch, ""))).toHaveLength(0);
  });

  it("notices each kind of import (the check itself)", () => {
    expect(folderImports('import { x } from "./remote/preview-edit/previewEditing";')).toEqual([{ dynamic: false, text: 'from "./remote/preview-edit/previewEditing"' }]);
    expect(folderImports('const m = await import("../preview-edit/previewEditing");')).toHaveLength(1);
    expect(folderImports('export { x } from "./preview-edit/a";')).toHaveLength(1);
    expect(folderImports('import type { X } from "./preview-edit/a";')).toEqual([]);
    expect(folderImports('// import("./preview-edit/a")\nconst a = 1;')).toEqual([]);
  });
});

const loaded = vi.hoisted(() => ({ edit: 0, attachedBeforeStart: false, started: [] as unknown[] }));
const role = vi.hoisted(() => ({ value: "remote" as "remote" | "preview" | "inert" }));
vi.mock("../pageRole", async (original) => ({ ...(await original<object>()), pageRole: () => role.value }));
vi.mock("./previewEditing", () => {
  loaded.edit++;
  return { attachPreviewEditing: () => { loaded.attachedBeforeStart = loaded.started.length === 0; return { marker: "editing" }; } };
});
vi.mock("../RemoteApp", () => ({ startRemote: (_root: unknown, _link: unknown, _secret: unknown, editing: unknown) => { loaded.started.push(editing ?? null); } }));
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); await new Promise((resolve) => setTimeout(resolve, 0)); };

describe("loading the phone page (ruling R35)", () => {
  beforeEach(() => { vi.resetModules(); loaded.edit = 0; loaded.attachedBeforeStart = false; loaded.started = []; document.body.innerHTML = '<div id="root"></div>'; });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("a phone never loads the preview's editing", async () => {
    role.value = "remote";
    (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL("http://192.0.2.10:47823/remote.html");
    await import("../../remoteMain");
    await flush();
    expect(loaded.started).toEqual([null]);
    expect(loaded.edit).toBe(0);
  });

  it("the preview loads it once, before the interface starts", async () => {
    role.value = "preview";
    (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL("https://emberdeck.local/remote.html#preview");
    await import("../../remoteMain");
    await flush();
    expect(loaded.edit).toBe(1);
    expect(loaded.attachedBeforeStart).toBe(true);
    expect(loaded.started).toEqual([{ marker: "editing" }]);
  });

  it("its loader is the guarded one of the R36 list: refused in the device role, allowed in the preview", async () => {
    const entry = readFileSync(join(src, "remoteMain.tsx"), "utf8");
    expect(entry).toContain('notOnPhone("remote/preview-edit/previewEditing.tsx", () => import("./remote/preview-edit/previewEditing"))');
    const { notOnPhoneModule } = await import("../../bundleBudget");
    expect(notOnPhoneModule("C:/x/src/ui/src/remote/preview-edit/previewEditing.tsx")).toBe(true);
    for (const [hostRole, allowed] of [["remote", false], ["preview", true]] as const) {
      vi.resetModules();
      (await import("../../transport")).setTransport({ kind: hostRole === "remote" ? "socket" : "preview", send: () => undefined, onMessage: () => undefined,
        ready: () => true, onState: () => () => undefined }, hostRole);
      const { notOnPhone } = await import("../../notOnPhone");
      const load = notOnPhone("remote/preview-edit/previewEditing.tsx", async () => "editor");
      if (allowed) await expect(load()).resolves.toBe("editor");
      else await expect(load()).rejects.toThrow("is not part of the phone page");
    }
  });
});

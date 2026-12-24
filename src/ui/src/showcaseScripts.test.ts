// Showcase, check and host UI test scripts (read as text, nothing is started): their test hosts run without the agents, their
// temporary data folder is deleted only after the WebView2 processes have ended, and "-Only clip-…" picks one clip.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const scripts = join(__dirname, "..", "..", "..", "scripts", "showcase");
const script = (name: string) => readFileSync(join(scripts, name), "utf8");
const hostScripts = ["Update-Showcase.ps1", "Test-Fit.ps1", "Test-Layout.ps1"];

describe("showcase scripts", () => {
  it("start the check hosts without the agents", () => {
    for (const name of ["Test-Fit.ps1", "Test-Layout.ps1"]) expect(script(name), name).toMatch(/Start-Process[^\n]*'--no-agents'/);
  });
  it("delete the temporary data folder through Remove-HostData.ps1, never right after closing the host", () => {
    for (const name of hostScripts) {
      const text = script(name);
      expect(text, name).toContain("'Remove-HostData.ps1') -Path $data");
      expect(text, name).not.toMatch(/Remove-Item[^\n]*\$data\b/);
    }
    const remove = script("Remove-HostData.ps1").split("\n").filter((line) => !line.trim().startsWith("#")).join("\n");
    expect(remove).toContain("msedgewebview2.exe");
    expect(remove).toMatch(/for \(\$attempt = 1; \$attempt -le \d+/);
    // Only the given folder: no wildcard clean-up of older EmberDeck-showcase-* folders.
    expect(remove).not.toMatch(/EmberDeck-(showcase|fit|qa)-\*|Get-ChildItem/);
  });
  it("close their hosts through Close-Host.ps1, by force only when a host does not answer", () => {
    // A host has no taskbar button, so CloseMainWindow never reached it and every host was killed. Each one left its frame
    // measurement running in Windows, until no EmberDeck on the PC could measure frames any more.
    for (const name of [...hostScripts, "Test-Studio.ps1", "../Test-UI.ps1", "../Test-Installer.ps1"]) {
      const text = script(name);
      expect(text, name).toMatch(/Close-Host\.ps1'\) -Process \$/);
      expect(text, name).not.toContain("CloseMainWindow");
      expect(text, name).not.toMatch(/Stop-Process -Id \$(hostProcess|h\.process|process)\b/);
    }
    const close = script("Close-Host.ps1");
    expect(close.indexOf("[EmberDeckHostWindow]::Close($Process.Id)")).toBeGreaterThan(0);
    expect(close.indexOf("[EmberDeckHostWindow]::Close($Process.Id)")).toBeLessThan(close.indexOf("Stop-Process -Id $Process.Id"));
    // Only a window of exactly this process; FindWindow would also return Explorer's stand-ins with the same title.
    expect(close).toContain("if (owner != id) return true;");
    expect(close).not.toMatch(/FindWindow\w*\(/);
  });
  it("captures the setup only in its preview mode: no engine embedded, only its own window closed", () => {
    const text = script("Capture-Installer.ps1").split("\n").filter((line) => !line.trim().startsWith("#")).join("\n");
    expect(text).toContain("--page=$($pages[$scene])");
    // Only payload.txt (the version shown) is embedded, never the engine: the picture's setup cannot install anything.
    expect(text).not.toMatch(/PayloadDir|engine\.exe/);
    expect(text).toContain('LogicalName=`"payload.txt`"');
    // Closes the process it started, nothing found by name.
    expect(text).toMatch(/\$process = Start-Process -FilePath \$setup[^\n]*-PassThru/);
    expect(text).not.toMatch(/Get-Process|Stop-Process -Name/);
    // Update-Showcase runs it for "-Only installer-…" without starting a host.
    const update = script("Update-Showcase.ps1");
    expect(update).toContain("'Capture-Installer.ps1') -Raw $raw -Language $Language -Scenes $installerScenes");
    expect(update).toMatch(/if \(\$hostWanted\) \{/);
  });
  it("lets -Only pick a single clip", () => {
    const capture = readFileSync(join(__dirname, "..", "showcase", "capture.showcase.ts"), "utf8");
    const clips = capture.slice(capture.indexOf('test("clips"'));
    expect(clips.split("\n")[2]).toContain('o.startsWith("clip-")');
  });
});

describe("host UI tests (scripts/Test-UI.ps1)", () => {
  it("start every host without the agents (automatic runs never ask an AI account)", () => {
    const starts = readFileSync(join(scripts, "..", "Test-UI.ps1"), "utf8").split("\n").filter((line) => line.includes("Start-Process -FilePath $hostPath"));
    expect(starts).toHaveLength(3);
    for (const line of starts) expect(line).toMatch(/'--no-agents'/);
    for (const port of ["9223", "9224"]) expect(starts.find((line) => line.includes(`'--inspect-ui=${port}'`))).toBeTruthy();
    // -Remote: its own temporary data folder and the Debug-only loopback switch, never the LAN.
    const remote = starts.find((line) => line.includes("--remote-loopback-test="));
    expect(remote).toMatch(/--data-dir=\$remoteData/);
  });
  it("run the phone and tablet tests only with -Remote", () => {
    const spec = readFileSync(join(__dirname, "..", "e2e", "remote.spec.ts"), "utf8");
    expect(spec).toContain("test.skip(!optIn, optInNote)");
    expect(spec).toContain("if (!info.app?.isolated) throw");
    const script = readFileSync(join(scripts, "..", "Test-UI.ps1"), "utf8");
    expect(script).toMatch(/Remove-Item Env:EMBERDECK_E2E_CODEX, Env:EMBERDECK_E2E_REMOTE_CDP, Env:EMBERDECK_E2E_REMOTE_PORT/);
  });
  it("run the real Codex tasks only on explicit request", () => {
    const spec = readFileSync(join(__dirname, "..", "e2e", "dashboard.spec.ts"), "utf8");
    const codex = spec.split("\ntest(").filter((block) => block.includes('"codex.start"') || block.includes("'codex.start'"));
    expect(codex).toHaveLength(2);
    for (const block of codex) expect(block.split("\n").slice(0, 3).join("\n")).toContain("test.skip(!codexOptIn, codexSkip)");
    expect(spec).toContain('process.env.EMBERDECK_E2E_CODEX === "1"');
  });
});

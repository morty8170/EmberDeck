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
  it("lets -Only pick a single clip", () => {
    const capture = readFileSync(join(__dirname, "..", "showcase", "capture.showcase.ts"), "utf8");
    const clips = capture.slice(capture.indexOf('test("clips"'));
    expect(clips.split("\n")[2]).toContain('o.startsWith("clip-")');
  });
});

describe("host UI tests (scripts/Test-UI.ps1)", () => {
  it("start the first-run host without the agents", () => {
    const starts = readFileSync(join(scripts, "..", "Test-UI.ps1"), "utf8").split("\n").filter((line) => line.includes("Start-Process -FilePath $hostPath"));
    expect(starts).toHaveLength(2);
    expect(starts.find((line) => line.includes("'--inspect-ui=9224'"))).toMatch(/'--no-agents'/);
  });
});

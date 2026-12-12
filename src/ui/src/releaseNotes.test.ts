import { describe, expect, it } from "vitest";
import { releaseNotesBlocks } from "./onboarding/updatePolicy";

// Release notes from GitHub are Markdown; the update card shows them as plain text, never as HTML.
describe("release notes", () => {
  it("keep headings, list items and paragraphs, drop link targets, images and marks", () => {
    const blocks = releaseNotesBlocks([
      "## What's new",
      "",
      "- **Automatic updates** wait a day, see [the guide](https://example.com/guide).",
      "  Continues on the next line.",
      "* Fixed `taskbar` handling",
      "1. Numbered item",
      "![screenshot](https://example.com/a.png)",
      "<!-- internal note -->",
      "---",
      "Plain <script>alert(1)</script> text",
    ].join("\n"));
    expect(blocks).toEqual([
      { kind: "heading", text: "What's new" },
      { kind: "item", text: "Automatic updates wait a day, see the guide. Continues on the next line." },
      { kind: "item", text: "Fixed taskbar handling" },
      { kind: "item", text: "Numbered item" },
      // Shown as text by React: the tag is visible characters, nothing runs.
      { kind: "text", text: "Plain <script>alert(1)</script> text" },
    ]);
  });

  it("return nothing for empty notes", () => {
    expect(releaseNotesBlocks("")).toEqual([]);
    expect(releaseNotesBlocks("\n\n<!-- a -->\n")).toEqual([]);
  });
});

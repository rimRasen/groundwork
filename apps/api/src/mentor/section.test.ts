import { readFileSync } from "node:fs";
import { parsePlaybookYaml } from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { readSection } from "./section.js";

const read = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");

describe("reading a section of a standard", () => {
  const standard =
    "# Email Standard (ES)\n\nIntro.\n\n## 2. Tone\n\n### 2.1 Polite\nBe polite.\n\n- Always\n\n### 2.10 Last\nEnd.\n\n## 3. Changes\nNone.\n";

  it("gives the document's name, the title and the text up to the next heading", () => {
    expect(readSection("ES", standard, "2.1")).toEqual({
      document: { id: "ES", name: "Email Standard" },
      section: "2.1",
      title: "Polite",
      text: "Be polite.\n\n- Always",
    });
    expect(readSection("ES", standard, "2.10")?.text).toBe("End.");
    expect(readSection("ES", standard, "3")?.title).toBe("Changes");
    expect(readSection("ES", standard, "9.9")).toBeUndefined();
  });

  it("finds the section of every rule in the firm's playbook", () => {
    const playbook = parsePlaybookYaml(read("data/firm/playbook.yaml"));
    for (const { id, source } of playbook.rules) {
      const markdown = read(playbook.documents[source.document] as string);
      const section = readSection(source.document, markdown, source.section);
      expect(section?.text.length, id).toBeGreaterThan(20);
      expect(section?.document.name).toMatch(/^(Client Communication|Workpaper) Standard$/);
    }
  });
});

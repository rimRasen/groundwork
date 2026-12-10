import { readFileSync } from "node:fs";
import { parsePlaybookYaml } from "@groundwork/core";
import { describe, expect, it } from "vitest";

const text = readFileSync(new URL("../../../../data/firm/playbook.yaml", import.meta.url), "utf8");
const docs = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");

describe("the fictional firm's playbook (data/firm/playbook.yaml)", () => {
  const playbook = parsePlaybookYaml(text);

  it("is valid and meets M1.2's size criteria", () => {
    const skills = new Set(playbook.rules.map((r) => r.skill));
    const deterministic = playbook.rules.filter((r) => r.check.type === "deterministic").length;
    expect(playbook.rules.length).toBeGreaterThanOrEqual(20);
    expect(skills.size).toBeGreaterThanOrEqual(6);
    expect(deterministic / playbook.rules.length).toBeGreaterThanOrEqual(1 / 3);
    expect((playbook.rules.length - deterministic) / playbook.rules.length).toBeGreaterThanOrEqual(
      1 / 4,
    );
  });

  it("points every rule to a section that exists in its document", () => {
    for (const rule of playbook.rules) {
      const document = docs(playbook.documents[rule.source.document] ?? "missing");
      const heading = new RegExp(`^#{2,3} ${rule.source.section.replace(".", "\\.")}[ .]`, "m");
      expect(document, rule.id).toMatch(heading);
    }
  });
});

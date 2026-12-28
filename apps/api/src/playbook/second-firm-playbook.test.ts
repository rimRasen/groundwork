/** The second firm's files (M17.1, data/second-firm): valid, in the format as it is. */
import { readFileSync } from "node:fs";
import { parsePlaybookYaml } from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { parseRegister } from "../firm/register.js";
import { readStandard } from "../mentor/section.js";

const file = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");
const playbook = parsePlaybookYaml(file("data/second-firm/playbook.yaml"));
const first = parsePlaybookYaml(file("data/firm/playbook.yaml"));

describe("the second firm's playbook (data/second-firm/playbook.yaml)", () => {
  it("is valid, has at least 12 rules, and shares no rule or skill id with the first firm", () => {
    expect(playbook.rules.length).toBeGreaterThanOrEqual(12);
    const idsOf = ({ rules, skills }: typeof first) => [...rules, ...skills].map(({ id }) => id);
    expect(idsOf(playbook).filter((id) => idsOf(first).includes(id))).toEqual([]);
  });

  it("points every rule to a section that exists in its document", () => {
    for (const rule of playbook.rules) {
      const { document, section } = rule.source;
      const standard = readStandard(document, file(playbook.documents[document] ?? "missing"));
      expect(
        standard.sections.map((one) => one.section),
        rule.id,
      ).toContain(section);
    }
  });

  it("asks no question that a person hasn't approved: it has none (D-023)", () => {
    expect(playbook.rules.filter((rule) => rule.questions)).toEqual([]);
  });

  it("quotes its two fixed lines as the guide has them", () => {
    const guide = file("data/second-firm/client-email-guide.md");
    for (const id of ["EM-PORTAL-01", "EM-PREL-01"]) {
      const check = playbook.rules.find((rule) => rule.id === id)?.check;
      expect(guide).toContain(`> ${check?.type === "deterministic" && check.params.text}`);
    }
  });
});

it("has a register that shares no client, engagement or initials with the first firm", () => {
  const facts = (path: string) => {
    const { clients, engagements, staff } = parseRegister(file(path));
    const names = clients.flatMap(({ code, name }) => [code, name]);
    return [...names, ...engagements.map(({ code }) => code), ...Object.entries(staff).flat()];
  };
  const known = facts("data/firm/register.yaml");
  const own = facts("data/second-firm/register.yaml");
  expect(own.length).toBeGreaterThan(10);
  expect(own.filter((one) => known.includes(one))).toEqual([]);
});

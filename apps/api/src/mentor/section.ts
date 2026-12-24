/** The sections of a firm's standard, read from its Markdown. Shown to the junior at level 2. */
export type Section = {
  document: { id: string; name: string };
  section: string;
  title: string;
  /** Markdown, as written. */
  text: string;
};
export type Standard = { name: string; sections: Omit<Section, "document">[] };

const HEADING = /^#{2,3} /;

/** The document's name and its numbered sections, each up to the next heading. */
export function readStandard(id: string, markdown: string): Standard {
  const lines = markdown.split(/\r?\n/);
  // "# Client Communication Standard (CCS)": the short name is for people who write rules.
  const name = lines[0]?.replace(/^#\s*/, "").replace(/\s*\([^)]*\)\s*$/, "") || id;
  const sections = new Map<string, Standard["sections"][number]>();
  lines.forEach((line, start) => {
    const [, section, title] = line.match(/^#{2,3} +(\d+(?:\.\d+)*)\.?(?:\s+(.*))?$/) ?? [];
    if (!section || sections.has(section)) return;
    const rest = lines.slice(start + 1);
    const length = rest.findIndex((next) => HEADING.test(next));
    const text = rest
      .slice(0, length < 0 ? undefined : length)
      .join("\n")
      .trim();
    sections.set(section, { section, title: title ?? "", text });
  });
  return { name, sections: [...sections.values()] };
}

/** Undefined when the document has no section with that number. */
export function readSection(id: string, markdown: string, number: string): Section | undefined {
  const { name, sections } = readStandard(id, markdown);
  const found = sections.find((section) => section.section === number);
  return found && { document: { id, name }, ...found };
}

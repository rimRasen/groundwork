/** One section of a firm's standard, read from its Markdown. Shown to the junior at level 2. */
export type Section = {
  document: { id: string; name: string };
  section: string;
  title: string;
  /** Markdown, as written. */
  text: string;
};

/** Undefined when the document has no section with that number. */
export function readSection(id: string, markdown: string, number: string): Section | undefined {
  const lines = markdown.split(/\r?\n/);
  // "# Client Communication Standard (CCS)": the short name is for people who write rules.
  const name = lines[0]?.replace(/^#\s*/, "").replace(/\s*\([^)]*\)\s*$/, "") || id;
  const isHeading = (line: string) => /^#{2,3} /.test(line);
  const start = lines.findIndex(
    (line) => isHeading(line) && line.replace(/^#+ /, "").split(/\.?\s/)[0] === number,
  );
  if (start < 0) return undefined;
  const length = lines.slice(start + 1).findIndex(isHeading);
  return {
    document: { id, name },
    section: number,
    title: (lines[start] as string).replace(/^#+ \S+\s*/, ""),
    text: lines
      .slice(start + 1, length < 0 ? undefined : start + 1 + length)
      .join("\n")
      .trim(),
  };
}

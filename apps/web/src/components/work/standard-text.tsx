/** The text of a section of the firm's standard: the little Markdown that standards use. */
import type { ReactNode } from "react";

/** Blocks have an empty line between them, except inside a fence. */
const BLOCKS = /```[^\n]*\n[\s\S]*?\n```|\S[\s\S]*?(?=\n\s*\n|\n```|\s*$)/g;
const cellsOf = (row: string) =>
  row
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

/** `code` and **bold**. */
function inline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/).map((part, i) => {
    const key = `${i} ${part}`;
    if (/^`.+`$/.test(part)) return <code key={key}>{part.slice(1, -1)}</code>;
    if (/^\*\*.+\*\*$/.test(part)) return <strong key={key}>{part.slice(2, -2)}</strong>;
    return part;
  });
}

function Block({ text }: { text: string }) {
  const lines = text.split("\n");
  if (text.startsWith("```")) {
    return <p className="whitespace-pre-wrap">{lines.slice(1, -1).join("\n")}</p>;
  }
  if (lines.every((line) => line.startsWith(">"))) {
    const quote = lines.map((line) => line.replace(/^>\s?/, "")).join(" ");
    return <blockquote className="border-l-2 pl-3">{inline(quote)}</blockquote>;
  }
  if (lines.every((line) => line.startsWith("|"))) {
    const [head = "", , ...rows] = lines;
    return (
      <table className="w-full text-left">
        <thead>
          <tr>
            {cellsOf(head).map((cell) => (
              <th key={cell} className="pr-2 font-medium">
                {inline(cell)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row} className="border-t align-top">
              {cellsOf(row).map((cell, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the text never changes, and cells can be alike
                <td key={i} className="pr-2">
                  {inline(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (lines.every((line) => /^(-|\d+\.) /.test(line))) {
    return (
      <ul className="list-disc pl-5">
        {lines.map((line) => (
          <li key={line}>{inline(line.replace(/^(-|\d+\.) (\[.\] )?/, ""))}</li>
        ))}
      </ul>
    );
  }
  return <p>{inline(lines.join(" "))}</p>;
}

export function StandardText({ text }: { text: string }) {
  return [...text.matchAll(BLOCKS)].map(({ index, 0: block }) => (
    <Block key={index} text={block} />
  ));
}

import type { ReactNode } from "react";
import { CodeBlock } from "@/components/ui/code";

const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|\*[^*\s][^*\n]*\*)/g;
const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const FENCE = /^\s*```\s*([\w+-]*)\s*$/;
const HEADING = /^(#{1,6})\s+(.+?)\s*#*$/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, index) => {
    if (index % 2 === 0) return part;
    if (part.startsWith("`")) return <code key={index}>{part.slice(1, -1)}</code>;
    if (part.startsWith("**")) return <strong key={index}>{inline(part.slice(2, -2))}</strong>;
    if (part.startsWith("[")) {
      const [, label, href] = /^\[(.+)\]\((.+)\)$/.exec(part)!;
      return <a key={index} href={href} target="_blank" rel="noreferrer noopener">{label}</a>;
    }
    return <em key={index}>{inline(part.slice(1, -1))}</em>;
  });
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll("\\|", "|"));

/** Reads one list, including lists nested inside its items. Returns the line it stopped at. */
function list(lines: string[], start: number, key: number): [ReactNode, number] {
  const [, space, marker] = ITEM.exec(lines[start])!;
  const ordered = /\d/.test(marker);
  const items: ReactNode[] = [];
  let at = start;
  while (at < lines.length) {
    const match = ITEM.exec(lines[at]);
    if (!match || match[1].length < space.length || (match[1].length === space.length && /\d/.test(match[2]) !== ordered)) break;
    let body = match[3];
    at++;
    while (at < lines.length && /^\s+\S/.test(lines[at]) && !ITEM.test(lines[at]) && !FENCE.test(lines[at])) body += " " + lines[at++].trim();
    let nested: ReactNode = null;
    const next = at < lines.length ? ITEM.exec(lines[at]) : null;
    if (next && next[1].length > space.length) [nested, at] = list(lines, at, 0);
    items.push(<li key={items.length}>{inline(body)}{nested}</li>);
  }
  return [ordered ? <ol key={key} start={parseInt(marker, 10)}>{items}</ol> : <ul key={key}>{items}</ul>, at];
}

/**
 * Markdown as language models write it: headings, lists, tables, quotes and code.
 * Everything becomes React text, so nothing in an answer can add markup. An unfinished code fence
 * renders as code, which keeps the layout steady while an answer streams in.
 */
export function Markdown({ text, codeActions }: { text: string; codeActions?: (code: string, language: string) => ReactNode }) {
  const lines = text.split(/\r?\n/);
  const out: ReactNode[] = [];
  let at = 0;
  while (at < lines.length) {
    const line = lines[at], key = at;
    if (!line.trim()) { at++; continue; }
    const fence = FENCE.exec(line);
    if (fence) {
      const body: string[] = [];
      at++;
      while (at < lines.length && !/^\s*```\s*$/.test(lines[at])) body.push(lines[at++]);
      const closed = at < lines.length;
      at++;
      const code = body.join("\n"), language = fence[1].toLowerCase();
      out.push(<CodeBlock key={key} code={code} language={language || "text"} actions={closed ? codeActions?.(code, language) : undefined} />);
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const Heading = heading[1].length < 3 ? "h3" : "h4";
      out.push(<Heading key={key}>{inline(heading[2])}</Heading>);
      at++;
      continue;
    }
    if (ITEM.test(line)) {
      const [node, end] = list(lines, at, key);
      out.push(node);
      at = end;
      continue;
    }
    if (line.includes("|") && at + 1 < lines.length && TABLE_RULE.test(lines[at + 1])) {
      const head = cells(line), rows: string[][] = [];
      at += 2;
      while (at < lines.length && lines[at].includes("|") && lines[at].trim()) rows.push(cells(lines[at++]));
      out.push(<div key={key} className="table-wrap" tabIndex={0} role="group" aria-label="Table"><table>
        <thead><tr>{head.map((cell, index) => <th key={index} scope="col">{inline(cell)}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>{head.map((_, column) => <td key={column}>{inline(row[column] ?? "")}</td>)}</tr>)}</tbody>
      </table></div>);
      continue;
    }
    if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (at < lines.length && /^\s*>/.test(lines[at])) quote.push(lines[at++].replace(/^\s*>\s?/, ""));
      out.push(<blockquote key={key}>{inline(quote.join(" "))}</blockquote>);
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push(<hr key={key} />); at++; continue; }
    const paragraph = [line];
    at++;
    while (at < lines.length && lines[at].trim() && !FENCE.test(lines[at]) && !HEADING.test(lines[at]) && !ITEM.test(lines[at]) && !/^\s*>/.test(lines[at])
      && !(lines[at].includes("|") && TABLE_RULE.test(lines[at + 1] ?? ""))) paragraph.push(lines[at++]);
    out.push(<p key={key}>{inline(paragraph.join("\n"))}</p>);
  }
  return <div className="prose">{out}</div>;
}

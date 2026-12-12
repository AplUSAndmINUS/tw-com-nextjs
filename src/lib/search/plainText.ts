/**
 * Markdown/MDX to plain text for the ecosystem search index. Search-only: it
 * is a lossy reduction (good enough to match words), not a renderer.
 */

/** First `max` code points of `text`, never splitting a surrogate pair. */
export function truncateCodePoints(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : chars.slice(0, max).join('').trimEnd();
}

function stripInline(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lines of `markdown` outside fenced code blocks, with CRLF normalised. */
function proseLines(markdown: string): string[] {
  const lines: string[] = [];
  let fence: string | null = null;
  for (const line of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    const marker = /^\s*(```+|~~~+)/.exec(line)?.[1];
    if (marker) {
      if (fence === null) fence = marker[0];
      else if (marker[0] === fence) fence = null;
      continue;
    }
    if (fence === null) lines.push(line);
  }
  return lines;
}

/** Heading text in document order (ATX `#` headings). */
export function extractHeadings(markdown: string): string[] {
  const headings: string[] = [];
  for (const line of proseLines(markdown)) {
    const match = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (match) {
      const text = stripInline(match[1]);
      if (text) headings.push(text);
    }
  }
  return headings;
}

/** Plain text of a Markdown/MDX body: no markup, whitespace collapsed. */
export function markdownToPlainText(markdown: string): string {
  const cleaned = proseLines(markdown)
    .filter((line) => !/^\s*(import|export)\s.+/.test(line))
    .filter((line) => !/^\s*([-*_]\s*){3,}$/.test(line))
    .map((line) =>
      line
        .replace(/^\s{0,3}#{1,6}\s+/, '')
        .replace(/^\s*>+\s?/, '')
        .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
    )
    .map(stripInline)
    .filter(Boolean);
  return cleaned.join(' ').replace(/\s+/g, ' ').trim();
}

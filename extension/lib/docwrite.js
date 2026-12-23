// Turns the text Bodi writes for a Google Doc into lines with a style, so an essay gets real headings
// and spaced paragraphs instead of one run-on block. lib/browser-tools.js does the typing.

const INLINE = /(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g;
const plain = (s) => s.replace(INLINE, '$2').replace(/`([^`]+)`/g, '$1').trim();
const same = (a, b) => a.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '') === b.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** "Introduction" on its own line above a paragraph is a heading even when the model didn't mark it. */
const looksLikeHeading = (line, next) => line.length <= 70 && next.length > 80 && /^[\p{Lu}\p{N}]/u.test(line) && !/[.,;:!?]$/.test(line) && line.split(/\s+/).length <= 10;

/**
 * @param {string} text   plain text with optional "#", "##", "###" headings and "- " bullets
 * @param {string} title  when given, the page starts with it as the top heading, once
 * @returns {{ level: 0|1|2|3, text: string }[]} level 0 is body text; an empty body line is a gap between paragraphs
 */
export function docLines(text, title = '') {
  const raw = String(text ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
  const lines = raw.map((l, i) => {
    const h = /^(#{1,6})\s+(.+?)\s*#*$/.exec(l);
    if (h) return { level: Math.min(3, h[1].length), text: plain(h[2]) };
    const bullet = /^[-*•]\s+(.+)$/.exec(l);
    if (bullet) return { level: 0, text: `• ${plain(bullet[1])}`, bullet: true };
    const bold = /^\*\*([^*]+)\*\*:?$/.exec(l);
    if (bold && bold[1].length <= 70) return { level: 2, text: bold[1].trim() };
    return { level: looksLikeHeading(l, raw[i + 1] || '') ? 2 : 0, text: plain(l) };
  });
  if (title) {
    if (lines[0] && same(lines[0].text, title)) lines.shift();
    // One top heading: the title. Everything the text marked as a top heading becomes a section.
    for (const l of lines) if (l.level === 1) l.level = 2;
    lines.unshift({ level: 1, text: title });
  }
  return lines.flatMap((l, i) => {
    const prev = lines[i - 1];
    const gap = prev && !prev.level && !l.level && !(prev.bullet && l.bullet);
    return [...(gap ? [{ level: 0, text: '' }] : []), { level: l.level, text: l.text }];
  });
}

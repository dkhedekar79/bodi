// Turns "MLA or APA header + outline" into Google Docs batchUpdate requests. Pure functions, unit tested.
// Docs indexes are UTF-16 code units, which is what JS string length gives us.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dateText = (d = new Date()) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
export const lastName = (full) => String(full || '').trim().split(/\s+/).slice(-1)[0] || '';

// The page content as paragraphs: {text, kind}. kinds: center, title, plain, thesis, heading, bullet
export function paragraphs({ style, title, author, instructor, course, date, outline }) {
  const P = [];
  if (style === 'APA') {
    P.push({ text: title, kind: 'title' });
    [author, course, instructor, date].filter(Boolean).forEach((t) => P.push({ text: t, kind: 'center' }));
  } else { // MLA
    [author, instructor, course, date].filter(Boolean).forEach((t) => P.push({ text: t, kind: 'plain' }));
    P.push({ text: title, kind: 'center' });
  }
  if (outline) {
    P.push({ text: `Working thesis: ${outline.thesis}`, kind: 'thesis' });
    for (const s of outline.sections) {
      P.push({ text: s.heading, kind: 'heading' });
      for (const b of s.points) P.push({ text: b, kind: 'bullet' });
    }
  }
  return P;
}

// Requests for the body. Order matters: paragraph styles first, then the font over everything so headings keep Times New Roman.
export function bodyRequests(paras) {
  const text = paras.map((p) => p.text + '\n').join('');
  const reqs = [{ insertText: { location: { index: 1 }, text } }];
  let i = 1;
  const spans = paras.map((p) => { const a = i; i += p.text.length + 1; return { ...p, start: a, end: i }; });
  const range = (a, b) => ({ startIndex: a, endIndex: b });
  const end = i;
  // double spacing, no extra gaps, everything
  reqs.push({ updateParagraphStyle: { range: range(1, end), paragraphStyle: { lineSpacing: 200, spaceAbove: { magnitude: 0, unit: 'PT' }, spaceBelow: { magnitude: 0, unit: 'PT' } }, fields: 'lineSpacing,spaceAbove,spaceBelow' } });
  for (const s of spans) {
    if (s.kind === 'center' || s.kind === 'title') reqs.push({ updateParagraphStyle: { range: range(s.start, s.end), paragraphStyle: { alignment: 'CENTER' }, fields: 'alignment' } });
    if (s.kind === 'heading') reqs.push({ updateParagraphStyle: { range: range(s.start, s.end), paragraphStyle: { namedStyleType: 'HEADING_2' }, fields: 'namedStyleType' } });
  }
  // font last, so named styles don't override it
  reqs.push({ updateTextStyle: { range: range(1, end), textStyle: { weightedFontFamily: { fontFamily: 'Times New Roman' }, fontSize: { magnitude: 12, unit: 'PT' }, bold: false, foregroundColor: { color: { rgbColor: { red: 0, green: 0, blue: 0 } } } }, fields: 'weightedFontFamily,fontSize,bold,foregroundColor' } });
  for (const s of spans) {
    if (s.kind === 'heading' || s.kind === 'title') reqs.push({ updateTextStyle: { range: range(s.start, s.end - 1), textStyle: { bold: true }, fields: 'bold' } });
  }
  // bullets: one request per run of consecutive bullet paragraphs
  let run = null;
  const flush = () => { if (run) reqs.push({ createParagraphBullets: { range: range(run[0], run[1]), bulletPreset: 'BULLET_DISC_CIRCLE_SQUARE' } }); run = null; };
  for (const s of spans) { if (s.kind === 'bullet') run = run ? [run[0], s.end] : [s.start, s.end]; else flush(); }
  flush();
  return { requests: reqs, text, spans };
}

// The running head: "Lastname" for MLA, the short title in capitals for APA. Right-aligned in the page header.
// (The Docs API can't insert a page-number field, so the number isn't included. Add it with Insert > Page numbers.)
export function headerText({ style, title, author }) {
  return style === 'APA' ? String(title).toUpperCase().slice(0, 50) : lastName(author);
}
export function headerRequests(headerId, text) {
  return [
    { insertText: { location: { segmentId: headerId, index: 0 }, text } },
    { updateParagraphStyle: { range: { segmentId: headerId, startIndex: 0, endIndex: text.length + 1 }, paragraphStyle: { alignment: 'END' }, fields: 'alignment' } },
    { updateTextStyle: { range: { segmentId: headerId, startIndex: 0, endIndex: text.length }, textStyle: { weightedFontFamily: { fontFamily: 'Times New Roman' }, fontSize: { magnitude: 12, unit: 'PT' } }, fields: 'weightedFontFamily,fontSize' } },
  ];
}

// First heading's id, so the doc can be opened right at it: .../edit#heading=<id>
export function firstHeadingId(doc) {
  for (const el of (doc && doc.body && doc.body.content) || []) {
    const p = el.paragraph;
    if (p && p.paragraphStyle && p.paragraphStyle.namedStyleType === 'HEADING_2' && p.paragraphStyle.headingId) return p.paragraphStyle.headingId;
  }
  return null;
}

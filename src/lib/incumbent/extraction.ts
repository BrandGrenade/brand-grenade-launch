// Word-for-word extraction of the existing strategy from the uploaded document.
// The model only POINTS at passages; code keeps a passage only when it appears in the document
// word for word, and code (not the model) works out the page or section reference.
// Nothing is paraphrased, completed or filled in: a missing element stays empty and is flagged.
import { z } from 'zod';

export const EXTRACTION_ELEMENTS = ['proposition', 'territory', 'positioning_statement'] as const;
export type ExtractionElement = (typeof EXTRACTION_ELEMENTS)[number];
export const ELEMENT_LABEL: Record<ExtractionElement, string> = { proposition: 'Proposition', territory: 'Territory', positioning_statement: 'Positioning statement' };
export type Extraction = { elements: Record<ExtractionElement, { text: string; reference: string } | null>; flags: string[] };

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
/** True when the passage appears in the document word for word (only whitespace may differ). */
export function isWordForWord(passage: string, documentText: string): boolean { const p = norm(passage); return p.length > 0 && norm(documentText).includes(p); }

/** Page for PDFs (pages are separated by a blank line when read); otherwise the section, counted by blank-line blocks, with its nearest heading. */
export function referenceFor(documentText: string, passage: string, fileName: string): string {
  const blocks = documentText.replace(/\r\n?/g, '\n').split(/\n{2,}/);
  const target = norm(passage); let seen = '';
  const pdf = /\.pdf$/i.test(fileName);
  for (let i = 0; i < blocks.length; i++) {
    seen = norm(`${seen} ${blocks[i]}`);
    if (!seen.includes(target)) continue;
    if (pdf) return `page ${i + 1}`;
    const heading = blocks.slice(0, i + 1).reverse().map((b) => b.trim().split('\n')[0] ?? '').find((l) => l.length > 0 && l.length <= 80 && !/[.:;,]$/.test(l) && norm(l) !== target);
    return heading ? `section ${i + 1} (“${heading}”)` : `section ${i + 1}`;
  }
  return 'reference not found';
}

export const EXTRACTION_SYSTEM = `You locate a brand owner's existing strategy inside their own document. You COPY; you never write.
Find, if present: the proposition (the single statement of what the brand stands for), the territory, and the positioning statement.
Rules:
- Copy each passage character for character from the document. Never paraphrase, improve, complete, shorten, merge or summarise.
- If an element is not stated in the document, return null for it. Never fill a gap.
- If more than one passage could be the element, or the wording is ambiguous, return the one the document itself presents as the strategy and add a flag saying what is ambiguous. If you cannot tell, return null and flag it.
- Campaign lines and taglines are not the proposition; if that is all the document has, return null and flag it.
Return ONLY JSON: {"proposition":"<copied passage>"|null,"territory":"<copied passage>"|null,"positioning_statement":"<copied passage>"|null,"flags":["<ambiguity or gap, one sentence>"]}`;
export const buildExtractionMessage = (documentText: string) => `DOCUMENT (as read):\n${documentText}`;

const Raw = z.object({ proposition: z.string().nullable(), territory: z.string().nullable(), positioning_statement: z.string().nullable(), flags: z.array(z.string()).default([]) });
/** Keeps only passages found word for word; anything else is dropped and flagged, never repaired. */
export function parseExtraction(raw: string, documentText: string, fileName: string): Extraction {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('INCUMBENT_EXTRACTION_UNREADABLE');
  let parsed: z.infer<typeof Raw>;
  try { parsed = Raw.parse(JSON.parse(m[0])); } catch { throw new Error('INCUMBENT_EXTRACTION_UNREADABLE'); }
  const flags = parsed.flags.map((f) => f.trim()).filter(Boolean);
  const elements = {} as Extraction['elements'];
  for (const k of EXTRACTION_ELEMENTS) {
    const text = parsed[k]?.trim() ?? '';
    if (!text) { elements[k] = null; flags.push(`${ELEMENT_LABEL[k]}: not stated in the document. Left empty.`); continue; }
    if (!isWordForWord(text, documentText)) { elements[k] = null; flags.push(`${ELEMENT_LABEL[k]}: the passage found was not word for word from the document, so it was discarded. Copy it from the source by hand.`); continue; }
    elements[k] = { text, reference: referenceFor(documentText, text, fileName) };
  }
  return { elements, flags: [...new Set(flags)] };
}

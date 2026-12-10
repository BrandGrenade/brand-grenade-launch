// Import of in-market items and the search record from a BG research pack.
// Pure: parses pack rows (a Markdown table, CSV, tab-separated or JSON) into the same shape as manual entry.
// Pack item columns: ID | Heading | Claim | Label | Evidence type | Source | Published | Period covered | Retrieved | Market | Limitations | Feeds.
// The pack never says which channel an item belongs to or what it supports or contradicts:
// the channel is set per row at import, and the reading is set by BG afterwards (adapter or reviewer).
// Nothing is guessed: a row with a missing or unreadable field is refused by name, and the whole import
// is refused when any row fails, so a pack is never half-imported.
import { REQUIRED_CHANNELS, SEARCH_PERIOD_MONTHS, type Channel } from './rules';

export const PACK_ITEM_COLUMNS = ['ID', 'Heading', 'Claim', 'Label', 'Evidence type', 'Source', 'Published', 'Period covered', 'Retrieved', 'Market', 'Limitations', 'Feeds'] as const;
export const PACK_SEARCH_COLUMNS = ['market', 'channel', 'searched_date', 'query', 'items_found', 'completed', 'period_months'] as const;
export const ITEM_LABELS = ['verified', 'unverified', 'contradicted', 'not_checked'] as const;
export type PackRow = { ref: string; heading: string | null; claim: string; label: (typeof ITEM_LABELS)[number]; evidence_type: string; source: string; url: string; published_on: string; published_text: string; period_covered: string | null; retrieved_on: string; market: string; limitations: string | null; feeds: string | null };
/** A pack row once its channel has been set at import. It carries no reading against the strategy. */
export type PackItem = PackRow & { channel: Channel; element: ''; stance: 'not_assessed'; origin: 'pack' };
export type PackSearch = { market: string; channel: string; searched_on: string; query: string; items_found: number; completed: boolean; period_months: number; origin: 'pack' };
/** A pack row labelled "not checked": it records a gap in the search, so it goes to the search log and is never an item. */
export type PackGap = { ref: string; claim: string; market: string; retrieved_on: string; limitations: string | null };
export type PackItemsResult = { ok: true; rows: PackRow[]; gaps: PackGap[] } | { ok: false; errors: string[] };
export type ImportResult<T> = { ok: true; rows: T[] } | { ok: false; errors: string[] };

const ALIASES: Record<string, string> = {
  id: 'id', heading: 'heading', claim: 'claim', label: 'label', evidence_type: 'evidence_type', source: 'source', published: 'published', period_covered: 'period_covered', retrieved: 'retrieved', market: 'market', limitations: 'limitations', feeds: 'feeds',
  channel: 'channel', searched_date: 'searched_date', searched: 'searched_date', date_searched: 'searched_date', query: 'query', search_query: 'query', items_found: 'items_found', found: 'items_found',
  completed: 'completed', complete: 'completed', period_months: 'period_months', period: 'period_months',
};
const key = (h: string) => ALIASES[h.trim().toLowerCase().replace(/[*_`]/g, ' ').trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')] ?? null;

/** Minimal RFC 4180 reader; the delimiter is a tab when the header has one, otherwise a comma. */
export function readTable(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const delim = (src.split('\n')[0] ?? '').includes('\t') ? '\t' : ',';
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) { if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch; continue; }
    if (ch === '"' && cell === '') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}
const pipeCells = (line: string) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').trim());
const isPipeRow = (line: string) => /^\s*\|.*\|\s*$/.test(line) || (line.split('|').length >= 6 && !line.includes('\t'));
const isRule = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

/** Every pipe table in a pack document, with the heading it sits under (for example "C4"). */
export function packTables(text: string): { section: string | null; rows: string[][] }[] {
  const out: { section: string | null; rows: string[][] }[] = []; let section: string | null = null, current: string[][] | null = null;
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (isPipeRow(line)) { if (isRule(line)) continue; if (!current) { current = []; out.push({ section, rows: current }); } current.push(pipeCells(line)); continue; }
    current = null;
    const h = line.trim().replace(/^#+\s*/, '').replace(/\*\*/g, '').trim();
    if (h && (/^#+\s/.test(line.trim()) || /^(section\s+)?[A-Z]\d+\b/i.test(h))) section = h;
  }
  return out;
}
const sectionMatches = (heading: string | null, wanted: string) => !!heading && new RegExp(`^(section\\s+)?${wanted.replace(/[^a-z0-9]/gi, '')}\\b`, 'i').test(heading.trim());

function records(text: string, section?: string): Record<string, string>[] | string {
  const t = text.trim();
  if (!t) return 'The pack is empty.';
  if (t.startsWith('[')) {
    let parsed: unknown;
    try { parsed = JSON.parse(t); } catch { return 'The pack is not readable JSON.'; }
    if (!Array.isArray(parsed)) return 'The pack must be a list of rows.';
    return parsed.map((r) => Object.fromEntries(Object.entries((r ?? {}) as Record<string, unknown>).flatMap(([k, v]) => { const kk = key(k); return kk ? [[kk, v == null ? '' : String(v)]] : []; })));
  }
  let table: string[][];
  const tables = packTables(t).filter((x) => x.rows.length >= 1);
  if (tables.length) {
    const wanted = section?.trim() ? tables.filter((x) => sectionMatches(x.section, section)) : tables;
    if (section?.trim() && !wanted.length) return `Section ${section} was not found in the pack.`;
    // Tables under the chosen section that share the first table's header are read as one.
    const head = wanted[0]!.rows[0]!;
    table = [head, ...wanted.flatMap((x) => (x.rows[0]!.map(key).join() === head.map(key).join() ? x.rows.slice(1) : []))];
  } else table = readTable(t);
  if (table.length < 2) return 'The pack needs a header row and at least one row.';
  const head = table[0]!.map(key);
  return table.slice(1).map((r) => Object.fromEntries(head.flatMap((h, i) => (h ? [[h, (r[i] ?? '').trim()]] : []))));
}
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const pad = (n: number) => String(n).padStart(2, '0');
const valid = (y: number, m: number, d: number) => { const dt = new Date(Date.UTC(y, m - 1, d)); return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null; };
/** Reads the date forms packs use. A month or a year alone is read as its first day; anything else is refused, never guessed. */
export function packDate(v: string): string | null {
  const s = v.trim().replace(/(\d)(st|nd|rd|th)\b/gi, '$1').replace(/,/g, ' ').replace(/\s+/g, ' ');
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); if (m) return valid(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{4})-(\d{2})$/.exec(s); if (m) return valid(+m[1]!, +m[2]!, 1);
  m = /^(\d{4})$/.exec(s); if (m) return valid(+m[1]!, 1, 1);
  const mon = (w: string) => { const i = MONTHS.findIndex((x) => x === w.toLowerCase() || x.slice(0, 3) === w.toLowerCase().replace(/\.$/, '')); return i < 0 ? null : i + 1; };
  m = /^(\d{1,2}) ([A-Za-z.]+) (\d{4})$/.exec(s); if (m && mon(m[2]!)) return valid(+m[3]!, mon(m[2]!)!, +m[1]!);
  m = /^([A-Za-z.]+) (\d{1,2}) (\d{4})$/.exec(s); if (m && mon(m[1]!)) return valid(+m[3]!, mon(m[1]!)!, +m[2]!);
  m = /^([A-Za-z.]+) (\d{4})$/.exec(s); if (m && mon(m[1]!)) return valid(+m[2]!, mon(m[1]!)!, 1);
  return null;
}
const channelOf = (v: string) => { const c = v.trim().toLowerCase(); const hit = REQUIRED_CHANNELS.find((r) => r === c || r === `${c}s` || `${r}s` === c); return hit ?? (c === 'pr' ? 'press' : c === 'web' ? 'website' : null); };
const opt = (v: string | undefined) => (v?.trim() ? v.trim() : null);

/** Reads the pack rows. No channel and no reading against the strategy comes from the pack. */
export function parsePackItems(text: string, options: { section?: string } = {}): PackItemsResult {
  const recs = records(text, options.section);
  if (typeof recs === 'string') return { ok: false, errors: [recs] };
  const errors: string[] = [], rows: PackRow[] = [], gaps: PackGap[] = [], seen = new Set<string>();
  recs.forEach((r, i) => {
    const n = `Row ${i + 1}${r['id'] ? ` (${r['id']})` : ''}`, bad = (m: string) => errors.push(`${n}: ${m}`), before = errors.length;
    const ref = (r['id'] ?? '').trim(); if (!ref) bad('ID is missing'); else if (seen.has(ref)) bad('ID is repeated'); seen.add(ref);
    const claim = (r['claim'] ?? '').trim(); if (!claim) bad('Claim is missing');
    if ((r['label'] ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_') === 'not_checked') {
      // A gap has nothing published to point at: only what was not checked, where and when.
      const when = packDate(r['retrieved'] ?? ''); if (!when) bad('Retrieved is missing or not a readable date');
      const where = (r['market'] ?? '').trim(); if (!where) bad('Market is missing');
      if (errors.length === before) gaps.push({ ref, claim, market: where, retrieved_on: when!, limitations: opt(r['limitations']) });
      return;
    }
    const label = (r['label'] ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_') as PackRow['label']; if (!ITEM_LABELS.includes(label)) bad(`Label must be one of ${ITEM_LABELS.join(', ')}`);
    const evidence_type = (r['evidence_type'] ?? '').trim(); if (!evidence_type) bad('Evidence type is missing');
    const source = (r['source'] ?? '').trim(); const url = /https?:\/\/[^\s)>\]|]+/i.exec(source)?.[0]?.replace(/[.,;]+$/, '') ?? '';
    if (!source) bad('Source is missing'); else if (!url) bad('Source has no web address');
    const published_text = (r['published'] ?? '').trim(); const published_on = packDate(published_text); if (!published_on) bad('Published is missing or not a readable date');
    const retrieved_on = packDate(r['retrieved'] ?? ''); if (!retrieved_on) bad('Retrieved is missing or not a readable date');
    const market = (r['market'] ?? '').trim(); if (!market) bad('Market is missing');
    if (errors.length === before) rows.push({ ref, heading: opt(r['heading']), claim, label, evidence_type, source, url, published_on: published_on!, published_text, period_covered: opt(r['period_covered']), retrieved_on: retrieved_on!, market, limitations: opt(r['limitations']), feeds: opt(r['feeds']) });
  });
  return errors.length ? { ok: false, errors } : rows.length || gaps.length ? { ok: true, rows, gaps } : { ok: false, errors: ['The pack has no rows.'] };
}
/** Turns the pack's gap rows into search-log entries: nothing found, search not completed. The channel is set per row at import. */
export function gapsToSearchLog(gaps: PackGap[], channels: Record<string, string>): ImportResult<PackSearch> {
  const errors: string[] = [], out: PackSearch[] = [];
  for (const g of gaps) { const c = channelOf(channels[g.ref] ?? ''); if (!c) errors.push(`${g.ref}: choose a channel (${REQUIRED_CHANNELS.join(', ')})`); else out.push({ market: g.market, channel: c, searched_on: g.retrieved_on, query: `Gap recorded in the pack (${g.ref}): ${g.claim}${g.limitations ? ` Limitations: ${g.limitations}` : ''}`, items_found: 0, completed: false, period_months: SEARCH_PERIOD_MONTHS, origin: 'pack' }); }
  return errors.length ? { ok: false, errors } : { ok: true, rows: out };
}
/** Sets the channel chosen for each row at import. Every row needs one; the import is refused otherwise. */
export function withChannels(rows: PackRow[], channels: Record<string, string>): ImportResult<PackItem> {
  const errors: string[] = [], out: PackItem[] = [];
  for (const r of rows) { const c = channelOf(channels[r.ref] ?? ''); if (!c) errors.push(`${r.ref}: choose a channel (${REQUIRED_CHANNELS.join(', ')})`); else out.push({ ...r, channel: c, element: '', stance: 'not_assessed', origin: 'pack' }); }
  return errors.length ? { ok: false, errors } : { ok: true, rows: out };
}

export function parsePackSearchRecord(text: string): ImportResult<PackSearch> {
  const recs = records(text);
  if (typeof recs === 'string') return { ok: false, errors: [recs] };
  const errors: string[] = [], rows: PackSearch[] = [];
  recs.forEach((r, i) => {
    const n = `Search row ${i + 1}`, bad = (m: string) => errors.push(`${n}: ${m}`), before = errors.length;
    const market = (r['market'] ?? '').trim(); if (!market) bad('market is missing');
    const channel = channelOf(r['channel'] ?? ''); if (!channel) bad(`channel must be one of ${REQUIRED_CHANNELS.join(', ')}`);
    const searched_on = packDate(r['searched_date'] ?? ''); if (!searched_on) bad('searched date is missing or not a readable date');
    const query = (r['query'] ?? '').trim(); if (!query) bad('query is missing');
    const found = (r['items_found'] ?? '').trim(); if (!/^\d+$/.test(found)) bad('items found must be a whole number');
    const c = (r['completed'] ?? '').trim().toLowerCase(); const completed = ['yes', 'true', 'y', '1'].includes(c) ? true : ['no', 'false', 'n', '0'].includes(c) ? false : null; if (completed === null) bad('completed must be yes or no');
    const months = (r['period_months'] ?? '').trim(); if (!/^[1-9]\d*$/.test(months)) bad('period in months must be a whole number');
    if (errors.length === before) rows.push({ market, channel: channel!, searched_on: searched_on!, query, items_found: Number(found), completed: completed!, period_months: Number(months), origin: 'pack' });
  });
  return errors.length ? { ok: false, errors } : rows.length ? { ok: true, rows } : { ok: false, errors: ['The search record has no rows.'] };
}

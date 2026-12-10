// Import of in-market items and the search record from a BG research pack.
// Pure: parses pasted rows (CSV, tab-separated or JSON) into the same shape as manual entry.
// Nothing is guessed: a row with a missing or unreadable field is refused by name, and the
// whole import is refused when any row fails, so a pack is never half-imported.
import { REQUIRED_CHANNELS } from './rules';

export const PACK_ITEM_COLUMNS = ['id', 'claim', 'label', 'evidence_type', 'source_url', 'published_date', 'retrieved_date', 'market', 'channel', 'element', 'stance'] as const;
export const PACK_SEARCH_COLUMNS = ['market', 'channel', 'searched_date', 'query', 'items_found', 'completed', 'period_months'] as const;
export const ITEM_LABELS = ['verified', 'unverified', 'contradicted', 'not_checked'] as const;
export type PackItem = { ref: string; claim: string; label: (typeof ITEM_LABELS)[number]; evidence_type: string; url: string; published_on: string; retrieved_on: string; market: string; channel: string; element: string; stance: 'supports' | 'contradicts'; origin: 'pack' };
export type PackSearch = { market: string; channel: string; searched_on: string; query: string; items_found: number; completed: boolean; period_months: number; origin: 'pack' };
export type ImportResult<T> = { ok: true; rows: T[] } | { ok: false; errors: string[] };

const ALIASES: Record<string, string> = {
  id: 'id', item_id: 'id', ref: 'id', claim: 'claim', label: 'label', evidence_type: 'evidence_type', type: 'evidence_type', source_url: 'source_url', url: 'source_url', source: 'source_url',
  published_date: 'published_date', published: 'published_date', date_published: 'published_date', retrieved_date: 'retrieved_date', retrieved: 'retrieved_date', date_retrieved: 'retrieved_date',
  market: 'market', channel: 'channel', element: 'element', supports_or_contradicts: 'stance', stance: 'stance', relation: 'stance',
  searched_date: 'searched_date', searched: 'searched_date', date_searched: 'searched_date', query: 'query', search_query: 'query', items_found: 'items_found', found: 'items_found',
  completed: 'completed', complete: 'completed', period_months: 'period_months', period: 'period_months',
};
const key = (h: string) => ALIASES[h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')] ?? null;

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
function records(text: string): Record<string, string>[] | string {
  const t = text.trim();
  if (!t) return 'The pack is empty.';
  if (t.startsWith('[')) {
    let parsed: unknown;
    try { parsed = JSON.parse(t); } catch { return 'The pack is not readable JSON.'; }
    if (!Array.isArray(parsed)) return 'The pack must be a list of rows.';
    return parsed.map((r) => Object.fromEntries(Object.entries((r ?? {}) as Record<string, unknown>).flatMap(([k, v]) => { const kk = key(k); return kk ? [[kk, v == null ? '' : String(v)]] : []; })));
  }
  const table = readTable(t);
  if (table.length < 2) return 'The pack needs a header row and at least one row.';
  const head = table[0]!.map(key);
  return table.slice(1).map((r) => Object.fromEntries(head.flatMap((h, i) => (h ? [[h, (r[i] ?? '').trim()]] : []))));
}
const isoDate = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
const channelOf = (v: string) => { const c = v.trim().toLowerCase(); const hit = REQUIRED_CHANNELS.find((r) => r === c || r === `${c}s` || `${r}s` === c); return hit ?? (c === 'pr' ? 'press' : c === 'web' ? 'website' : null); };

export function parsePackItems(text: string): ImportResult<PackItem> {
  const recs = records(text);
  if (typeof recs === 'string') return { ok: false, errors: [recs] };
  const errors: string[] = [], rows: PackItem[] = [], seen = new Set<string>();
  recs.forEach((r, i) => {
    const n = `Row ${i + 1}${r['id'] ? ` (${r['id']})` : ''}`, bad = (m: string) => errors.push(`${n}: ${m}`), before = errors.length;
    const ref = (r['id'] ?? '').trim(); if (!ref) bad('ID is missing'); else if (seen.has(ref)) bad('ID is repeated'); seen.add(ref);
    const claim = (r['claim'] ?? '').trim(); if (!claim) bad('claim is missing');
    const label = (r['label'] ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_') as PackItem['label']; if (!ITEM_LABELS.includes(label)) bad(`label must be one of ${ITEM_LABELS.join(', ')}`);
    const evidence_type = (r['evidence_type'] ?? '').trim(); if (!evidence_type) bad('evidence type is missing');
    const url = (r['source_url'] ?? '').trim(); if (!/^https?:\/\/\S+$/i.test(url)) bad('source URL is missing or not a web address');
    const published_on = isoDate(r['published_date'] ?? ''); if (!published_on) bad('published date must be YYYY-MM-DD');
    const retrieved_on = isoDate(r['retrieved_date'] ?? ''); if (!retrieved_on) bad('retrieved date must be YYYY-MM-DD');
    const market = (r['market'] ?? '').trim(); if (!market) bad('market is missing');
    const channel = channelOf(r['channel'] ?? ''); if (!channel) bad(`channel must be one of ${REQUIRED_CHANNELS.join(', ')}`);
    // "supports: proposition" in one column, or element and stance in two.
    let element = (r['element'] ?? '').trim(), stance = (r['stance'] ?? '').trim().toLowerCase();
    const m = /^(supports?|contradicts?)\s*[:\-–]?\s*(.+)$/i.exec(element);
    if (m && !stance) { stance = m[1]!.toLowerCase(); element = m[2]!.trim(); }
    const st = stance.startsWith('support') ? 'supports' : stance.startsWith('contradict') ? 'contradicts' : null;
    if (!element) bad('the element of the existing strategy is missing'); if (!st) bad('must say whether it supports or contradicts');
    if (errors.length === before) rows.push({ ref, claim, label, evidence_type, url, published_on: published_on!, retrieved_on: retrieved_on!, market, channel: channel!, element, stance: st!, origin: 'pack' });
  });
  return errors.length ? { ok: false, errors } : rows.length ? { ok: true, rows } : { ok: false, errors: ['The pack has no rows.'] };
}

export function parsePackSearchRecord(text: string): ImportResult<PackSearch> {
  const recs = records(text);
  if (typeof recs === 'string') return { ok: false, errors: [recs] };
  const errors: string[] = [], rows: PackSearch[] = [];
  recs.forEach((r, i) => {
    const n = `Search row ${i + 1}`, bad = (m: string) => errors.push(`${n}: ${m}`), before = errors.length;
    const market = (r['market'] ?? '').trim(); if (!market) bad('market is missing');
    const channel = channelOf(r['channel'] ?? ''); if (!channel) bad(`channel must be one of ${REQUIRED_CHANNELS.join(', ')}`);
    const searched_on = isoDate(r['searched_date'] ?? ''); if (!searched_on) bad('searched date must be YYYY-MM-DD');
    const query = (r['query'] ?? '').trim(); if (!query) bad('query is missing');
    const found = (r['items_found'] ?? '').trim(); if (!/^\d+$/.test(found)) bad('items found must be a whole number');
    const c = (r['completed'] ?? '').trim().toLowerCase(); const completed = ['yes', 'true', 'y', '1'].includes(c) ? true : ['no', 'false', 'n', '0'].includes(c) ? false : null; if (completed === null) bad('completed must be yes or no');
    const months = (r['period_months'] ?? '').trim(); if (!/^[1-9]\d*$/.test(months)) bad('period in months must be a whole number');
    if (errors.length === before) rows.push({ market, channel: channel!, searched_on: searched_on!, query, items_found: Number(found), completed: completed!, period_months: Number(months), origin: 'pack' });
  });
  return errors.length ? { ok: false, errors } : rows.length ? { ok: true, rows } : { ok: false, errors: ['The search record has no rows.'] };
}

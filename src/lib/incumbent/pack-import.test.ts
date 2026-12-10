import { describe, it, expect } from 'vitest';
import { parsePackItems, parsePackSearchRecord, readTable } from './pack-import';
import { executionRating } from './rules';

const HEAD = 'ID,Claim,Label,Evidence type,Source URL,Published date,Retrieved date,Market,Channel,Element';
const row = (i: number, ch: string, date: string, el = 'supports: proposition') => `P-${i},"Line ${i}, with a comma",Verified,press article,https://example.com/${i},${date},2026-12-01,UK,${ch},${el}`;
const good = [HEAD, row(1, 'Campaign', '2025-01-10'), row(2, 'website', '2025-05-10'), row(3, 'Social', '2025-09-10', 'Contradicts - territory'), row(4, 'PR', '2026-01-10'), row(5, 'campaigns', '2026-04-10'), row(6, 'website', '2026-08-10')].join('\n');
const search = ['market\tchannel\tsearched date\tquery\titems found\tcompleted\tperiod months', ...['campaigns', 'website', 'social', 'press'].map((c) => `UK\t${c}\t2026-12-01\tbrand ${c}\t2\tyes\t24`)].join('\n');

describe('research pack import', () => {
  it('reads quoted cells and both delimiters', () => { expect(readTable('a,b\n"x, ""y""",z')).toEqual([['a', 'b'], ['x, "y"', 'z']]); expect(readTable('a\tb\n1\t2')[1]).toEqual(['1', '2']); });
  it('imports every pack column, marked as coming from the pack', () => {
    const r = parsePackItems(good); if (!r.ok) throw new Error(r.errors.join('; '));
    expect(r.rows).toHaveLength(6);
    expect(r.rows[0]).toEqual({ ref: 'P-1', claim: 'Line 1, with a comma', label: 'verified', evidence_type: 'press article', url: 'https://example.com/1', published_on: '2025-01-10', retrieved_on: '2026-12-01', market: 'UK', channel: 'campaigns', element: 'proposition', stance: 'supports', origin: 'pack' });
    expect(r.rows[2]).toMatchObject({ channel: 'social', element: 'territory', stance: 'contradicts' });
    expect(r.rows[3]!.channel).toBe('press');
  });
  it('accepts the same rows as JSON', () => { const r = parsePackItems(JSON.stringify([{ id: 'J-1', claim: 'c', label: 'not checked', evidence_type: 'web page', source_url: 'https://example.com', published_date: '2025-01-01', retrieved_date: '2026-12-01', market: 'UK', channel: 'website', element: 'proposition', stance: 'supports' }])); expect(r).toMatchObject({ ok: true, rows: [{ ref: 'J-1', label: 'not_checked' }] }); });
  it('refuses the whole pack, naming each bad row, rather than guessing', () => {
    const r = parsePackItems([HEAD, row(1, 'campaigns', '2025-01-10'), 'P-2,Claim,maybe,,example.com,10/01/2025,2026-12-01,,radio,proposition', row(1, 'website', '2025-02-10')].join('\n'));
    expect(r.ok).toBe(false); if (r.ok) return;
    const all = r.errors.join(' | ');
    for (const m of ['Row 2 (P-2): label must be one of', 'evidence type is missing', 'source URL is missing', 'published date must be YYYY-MM-DD', 'market is missing', 'channel must be one of', 'must say whether it supports or contradicts', 'Row 3 (P-1): ID is repeated']) expect(all).toContain(m);
  });
  it('the search log comes from the pack search record', () => { const r = parsePackSearchRecord(search); expect(r).toMatchObject({ ok: true }); if (r.ok) expect(r.rows[0]).toEqual({ market: 'UK', channel: 'campaigns', searched_on: '2026-12-01', query: 'brand campaigns', items_found: 2, completed: true, period_months: 24, origin: 'pack' }); expect(parsePackSearchRecord('market,channel\nUK,website').ok).toBe(false); });
  it('imported rows feed the same execution rating as manual entry', () => {
    const items = parsePackItems(good), log = parsePackSearchRecord(search); if (!items.ok || !log.ok) throw new Error('fixture');
    const e = executionRating({ market: 'UK', log: log.rows, items: items.rows.map((i) => ({ id: i.ref, ...i })), checks: [{ check: 'VOICE CONSISTENCY AUDIT', result: 'pass', finding: 'ok', item_ids: ['P-1'] }], declared: 'Unknown' });
    expect(e).toMatchObject({ rating: 'Strong', search_complete: true, spread: { items: 6, channels: 4 } });
  });
});

import { describe, it, expect } from 'vitest';
import { packDate, packTables, parsePackItems, parsePackSearchRecord, readTable, withChannels, PACK_ITEM_COLUMNS } from './pack-import';
import { executionRating } from './rules';

// Fixture in the real pack row format (ID | Heading | Claim | Label | Evidence type | Source | Published | Period covered | Retrieved | Market | Limitations | Feeds).
// It is a stand-in written for this test: the General Pants Run 1 pack itself is not in the project.
const row = (i: number, published: string) => `| C4-0${i} | In-market expression | Line ${i} with a \\| pipe | Verified | Campaign film | Brand site, https://example.com/c4/${i} | ${published} | FY25 | 2 December 2026 | Australia | Public sources only | Room 00 |`;
const PACK = ['# Research pack: test brand, Run 1', '', '## C3 Category', '', `| ${PACK_ITEM_COLUMNS.join(' | ')} |`, '|---|---|---|---|---|---|---|---|---|---|---|---|', '| C3-01 | Category | Other section | Verified | Report | https://example.com/c3 | 2025 | FY25 | 2026-12-02 | Australia | None | Room 00 |', '',
  '## C4 In-market expression', '', `| ${PACK_ITEM_COLUMNS.join(' | ')} |`, '|---|---|---|---|---|---|---|---|---|---|---|---|', row(1, '2025-01-10'), row(2, 'May 2025'), row(3, '10 September 2025'), row(4, '2026-01'), row(5, 'March 3, 2026'), row(6, '2026-10-10')].join('\n');
const search = ['market\tchannel\tsearched date\tquery\titems found\tcompleted\tperiod months', ...['campaigns', 'website', 'social', 'press'].map((c) => `Australia\t${c}\t2026-12-01\tbrand ${c}\t2\tyes\t24`)].join('\n');
const CH = ['campaigns', 'website', 'social', 'press', 'campaigns', 'website'];

describe('research pack import', () => {
  it('reads quoted cells and both delimiters', () => { expect(readTable('a,b\n"x, ""y""",z')).toEqual([['a', 'b'], ['x, "y"', 'z']]); expect(readTable('a\tb\n1\t2')[1]).toEqual(['1', '2']); });
  it('finds each table under its section heading', () => expect(packTables(PACK).map((t) => [t.section, t.rows.length])).toEqual([['C3 Category', 2], ['C4 In-market expression', 7]]));
  it('reads the date forms packs use and refuses the rest', () => { expect([packDate('2025-01-10'), packDate('May 2025'), packDate('10 September 2025'), packDate('2026-01'), packDate('March 3, 2026'), packDate('2025')]).toEqual(['2025-01-10', '2025-05-01', '2025-09-10', '2026-01-01', '2026-03-03', '2025-01-01']); expect(packDate('n.d.')).toBeNull(); expect(packDate('2025-02-30')).toBeNull(); });
  it('imports section C4 only, mapping every real pack column', () => {
    const r = parsePackItems(PACK, { section: 'C4' });
    if (!r.ok) throw new Error(r.errors.join('; '));
    expect(r.rows).toHaveLength(6);
    expect(r.rows[0]).toEqual({ ref: 'C4-01', heading: 'In-market expression', claim: 'Line 1 with a | pipe', label: 'verified', evidence_type: 'Campaign film', source: 'Brand site, https://example.com/c4/1', url: 'https://example.com/c4/1', published_on: '2025-01-10', published_text: '2025-01-10', period_covered: 'FY25', retrieved_on: '2026-12-02', market: 'Australia', limitations: 'Public sources only', feeds: 'Room 00' });
    expect(r.rows.every((x) => !('channel' in x) && !('stance' in x) && !('element' in x))).toBe(true);
  });
  it('a section that is not in the pack is refused by name', () => expect(parsePackItems(PACK, { section: 'C9' })).toEqual({ ok: false, errors: ['Section C9 was not found in the pack.'] }));
  it('the channel is set per row at import, and the pack never supplies a reading', () => {
    const r = parsePackItems(PACK, { section: 'C4' }); if (!r.ok) throw new Error('fixture');
    expect(withChannels(r.rows, { 'C4-01': 'campaigns' })).toMatchObject({ ok: false, errors: expect.arrayContaining(['C4-02: choose a channel (campaigns, website, social, press)']) });
    const set = withChannels(r.rows, Object.fromEntries(r.rows.map((x, i) => [x.ref, CH[i]!])));
    if (!set.ok) throw new Error(set.errors.join('; '));
    expect(set.rows.map((x) => x.channel)).toEqual(CH);
    expect(set.rows.every((x) => x.stance === 'not_assessed' && x.element === '' && x.origin === 'pack')).toBe(true);
  });
  it('a channel or reading column in a pack is ignored, never imported', () => {
    const r = parsePackItems(`ID,Claim,Label,Evidence type,Source,Published,Retrieved,Market,Channel,Supports or contradicts\nA-1,Claim,Verified,press,https://example.com/a,2025-01-01,2026-12-01,UK,press,supports: proposition`);
    if (!r.ok) throw new Error(r.errors.join('; '));
    expect(Object.keys(r.rows[0]!)).not.toEqual(expect.arrayContaining(['channel', 'stance', 'element']));
  });
  it('refuses the whole pack and names each bad row', () => {
    const bad = PACK.replace('| 2025-01-10 |', '| last spring |').replace('Brand site, https://example.com/c4/2', 'Brand site');
    const r = parsePackItems(bad, { section: 'C4' });
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.errors).toEqual(['Row 1 (C4-01): Published is missing or not a readable date', 'Row 2 (C4-02): Source has no web address']);
  });
  it('the search log comes from the pack search record', () => { const r = parsePackSearchRecord(search); expect(r.ok && r.rows).toHaveLength(4); expect(r.ok && r.rows[0]).toMatchObject({ channel: 'campaigns', completed: true, period_months: 24, origin: 'pack' }); });
  it('imported items stay unrated until BG has read them against the strategy, then rate like manual ones', () => {
    const p = parsePackItems(PACK, { section: 'C4' }), log = parsePackSearchRecord(search); if (!p.ok || !log.ok) throw new Error('fixture');
    const set = withChannels(p.rows, Object.fromEntries(p.rows.map((x, i) => [x.ref, CH[i]!]))); if (!set.ok) throw new Error('fixture');
    const items = set.rows.map((x) => ({ ...x, id: x.ref }));
    const checks = [{ check: 'VOICE CONSISTENCY AUDIT', result: 'pass' as const, finding: 'ok', item_ids: [] }];
    expect(executionRating({ market: 'Australia', log: log.rows, items, checks, declared: 'Unknown' })).toMatchObject({ rating: 'Insufficient evidence', basis: 'Some items have not yet been read against the confirmed strategy.' });
    const read = items.map((i) => ({ ...i, element: 'proposition', stance: 'supports' as const }));
    expect(executionRating({ market: 'Australia', log: log.rows, items: read, checks, declared: 'Unknown' }).rating).toBe('Strong');
  });
});

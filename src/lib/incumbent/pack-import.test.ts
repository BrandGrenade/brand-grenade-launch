import { describe, it, expect } from 'vitest';
import { gapsToSearchLog, packDate, packTables, parsePackItems, parsePackSearchRecord, readTable, withChannels, PACK_ITEM_COLUMNS } from './pack-import';
import { executionRating } from './rules';

// Fixture in the real pack row format (ID | Heading | Claim | Label | Evidence type | Source | Published | Period covered | Retrieved | Market | Limitations | Feeds).
// Test data only, for the practice client Marlowe Motor Company. No real client pack is used in any test.
const row = (i: number, published: string) => `| C4-0${i} | In-market expression | Marlowe line ${i} with a \\| pipe | Verified | Campaign film | Brand site, https://example.com/c4/${i} | ${published} | FY25 | 2 December 2026 | Australia | Public sources only | Room 00 |`;
const PACK = ['# Research pack: Marlowe Motor Company (TEST DATA), Run 1', '', '## C3 Category', '', `| ${PACK_ITEM_COLUMNS.join(' | ')} |`, '|---|---|---|---|---|---|---|---|---|---|---|---|', '| C3-01 | Category | Other section | Verified | Report | https://example.com/c3 | 2025 | FY25 | 2026-12-02 | Australia | None | Room 00 |', '',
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
    expect(r.rows[0]).toEqual({ ref: 'C4-01', heading: 'In-market expression', claim: 'Marlowe line 1 with a | pipe', label: 'verified', evidence_type: 'Campaign film', source: 'Brand site, https://example.com/c4/1', url: 'https://example.com/c4/1', published_on: '2025-01-10', published_text: '2025-01-10', period_covered: 'FY25', retrieved_on: '2026-12-02', market: 'Australia', limitations: 'Public sources only', feeds: 'Room 00' });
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

  // Marlowe Motor Company test pack: gaps, items older than the 24-month period, and a thin market.
  const HEAD = [`| ${PACK_ITEM_COLUMNS.join(' | ')} |`, '|---|---|---|---|---|---|---|---|---|---|---|---|'];
  const m = (id: string, label: string, published: string, market: string, claim = `Marlowe Motor Company test item ${id}`, source = `Marlowe test source, https://example.com/marlowe/${id}`) => `| ${id} | In-market expression | ${claim} | ${label} | Campaign film | ${source} | ${published} | Last 24 months | 2026-12-10 | ${market} | Test data only | Room 00 |`;
  const MARLOWE = ['# Research pack: Marlowe Motor Company (TEST DATA)', '', '## C4 In-market expression', '', ...HEAD,
    m('C4-01', 'Verified', '2025-01-15', 'Australia'), m('C4-02', 'Verified', 'March 2025', 'Australia'), m('C4-03', 'Unverified', '10 July 2025', 'Australia'), m('C4-04', 'Verified', '2025-11-02', 'Australia'), m('C4-05', 'Verified', '2026-03', 'Australia'), m('C4-06', 'Verified', '2026-08-20', 'Australia'),
    m('C4-07', 'Verified', '2023-05-01', 'Australia'), m('C4-08', 'Verified', '2024-11-30', 'Australia'),
    '| C4-09 | In-market expression | Marlowe trade press coverage was not searched | Not checked | | | | | 2026-12-10 | Australia | Trade titles sit behind a paywall | Room 00 |',
    m('C4-10', 'Verified', '2025-02-01', 'New Zealand'), m('C4-11', 'Verified', '2026-06-01', 'New Zealand'), m('C4-12', 'Verified', '2022-01-01', 'New Zealand'),
    '| C4-13 | In-market expression | Marlowe New Zealand social accounts were not checked | not checked | | | | | 10 December 2026 | New Zealand | | Room 00 |'].join('\n');
  const CHANNELS: Record<string, string> = { 'C4-01': 'campaigns', 'C4-02': 'website', 'C4-03': 'social', 'C4-04': 'press', 'C4-05': 'campaigns', 'C4-06': 'website', 'C4-07': 'campaigns', 'C4-08': 'press', 'C4-09': 'press', 'C4-10': 'campaigns', 'C4-11': 'website', 'C4-12': 'social', 'C4-13': 'social' };
  const searchFor = (market: string) => ['campaigns', 'website', 'social', 'press'].map((channel) => ({ market, channel, searched_on: '2026-12-10', query: `Marlowe ${channel}`, items_found: 2, completed: true, period_months: 24 }));
  const load = () => { const p = parsePackItems(MARLOWE, { section: 'C4' }); if (!p.ok) throw new Error(p.errors.join('; ')); const items = withChannels(p.rows, CHANNELS), gaps = gapsToSearchLog(p.gaps, CHANNELS); if (!items.ok || !gaps.ok) throw new Error('fixture'); return { p, items: items.rows.map((x) => ({ ...x, id: x.ref, element: 'proposition', stance: 'supports' as const })), gaps: gaps.rows }; };
  const pass = [{ check: 'VOICE CONSISTENCY AUDIT', result: 'pass' as const, finding: 'ok', item_ids: [] }];

  it('rows labelled "not checked" record a gap: they go to the search log, never to the items', () => {
    const { p, items, gaps } = load();
    expect(p.gaps.map((g) => g.ref)).toEqual(['C4-09', 'C4-13']);
    expect(items.map((i) => i.ref)).not.toEqual(expect.arrayContaining(['C4-09', 'C4-13']));
    expect(items).toHaveLength(11);
    expect(gaps).toEqual([
      { market: 'Australia', channel: 'press', searched_on: '2026-12-10', query: 'Gap recorded in the pack (C4-09): Marlowe trade press coverage was not searched Limitations: Trade titles sit behind a paywall', items_found: 0, completed: false, period_months: 24, origin: 'pack' },
      { market: 'New Zealand', channel: 'social', searched_on: '2026-12-10', query: 'Gap recorded in the pack (C4-13): Marlowe New Zealand social accounts were not checked', items_found: 0, completed: false, period_months: 24, origin: 'pack' },
    ]);
  });
  it('a gap row needs a channel at import like any other row', () => { const { p } = load(); expect(gapsToSearchLog(p.gaps, { 'C4-09': 'press' })).toEqual({ ok: false, errors: ['C4-13: choose a channel (campaigns, website, social, press)'] }); });
  it('a gap alone leaves that channel unsearched, so the market returns Insufficient evidence', () => {
    const { items, gaps } = load();
    const log = [...searchFor('Australia').filter((e) => e.channel !== 'press'), ...gaps];
    expect(executionRating({ market: 'Australia', log, items, checks: pass, declared: 'Unknown' })).toMatchObject({ rating: 'Insufficient evidence', search_complete: false, basis: 'The search was not completed across every required channel and the full period.' });
  });
  it('items outside the 24-month window are imported but not counted towards the rating', () => {
    const { items, gaps } = load();
    expect(items.filter((i) => i.market === 'Australia').map((i) => i.ref)).toEqual(expect.arrayContaining(['C4-07', 'C4-08']));
    const r = executionRating({ market: 'Australia', log: [...searchFor('Australia'), ...gaps], items, checks: pass, declared: 'Unknown' });
    expect(r).toMatchObject({ rating: 'Strong', outside_window: 2, spread: { items: 6, channels: 4 } });
    expect(r.counted_item_ids).toEqual(['C4-01', 'C4-02', 'C4-03', 'C4-04', 'C4-05', 'C4-06']);
    // Without the two older items being set aside the count would be eight; with only five in the window the market is thin.
    const five = items.filter((i) => i.ref !== 'C4-06');
    expect(executionRating({ market: 'Australia', log: searchFor('Australia'), items: five, checks: pass, declared: 'Unknown' })).toMatchObject({ rating: 'Insufficient evidence', outside_window: 2, spread: { items: 5 } });
  });
  it('a market with too few in-window items returns Insufficient evidence', () => {
    const { items, gaps } = load();
    const r = executionRating({ market: 'New Zealand', log: [...searchFor('New Zealand'), ...gaps], items, checks: pass, declared: 'Unknown' });
    expect(r).toMatchObject({ rating: 'Insufficient evidence', search_complete: true, outside_window: 1, spread: { items: 2, channels: 2 } });
    expect(r.basis).toBe('Items found are below the minimum spread (6 items, 3 channels, 12 months). 1 older item is on file from before the 24-month period and not counted.');
  });
  it('no test fixture names a real client', () => expect(`${PACK}${MARLOWE}`).not.toMatch(/general\s+pants/i));
});

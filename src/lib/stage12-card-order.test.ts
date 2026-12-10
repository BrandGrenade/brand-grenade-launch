import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { applyCardOrder, cardKeys } from './stage12-card-order';

const cards = [
  { cardNumber: 1, smpLine: 'Alpha', source: 'CORE' },
  { cardNumber: 2, smpLine: 'Beta', source: 'CORE' },
  { cardNumber: 3, smpLine: 'Gamma', source: 'LOC — The Moment', engineKey: 'the_moment' },
  { cardNumber: 4, smpLine: 'Alpha', source: 'CORE' },
];
describe('Stage 12 card order', () => {
  it('gives every card a distinct key, even with a repeated line', () => { const k = cardKeys(cards); expect(new Set(k).size).toBe(4); expect(k[2]).toBe('LOC:the_moment|Gamma'); });
  it('applies the recorded order and renumbers by position, keeping every card', () => {
    const k = cardKeys(cards), order = [k[2]!, k[0]!, k[3]!, k[1]!];
    const out = applyCardOrder(cards, order)!;
    expect(out.map((c) => c.smpLine)).toEqual(['Gamma', 'Alpha', 'Alpha', 'Beta']);
    expect(out.map((c) => c.cardNumber)).toEqual([1, 2, 3, 4]);
  });
  it('refuses an order recorded for a different card set rather than guessing', () => {
    const k = cardKeys(cards);
    expect(applyCardOrder(cards, null)).toBeNull();
    expect(applyCardOrder(cards, k.slice(0, 3))).toBeNull();
    expect(applyCardOrder(cards, [k[0]!, k[0]!, k[1]!, k[2]!])).toBeNull();
    expect(applyCardOrder(cards, [...k.slice(0, 3), 'CORE|Other'])).toBeNull();
  });
  it('never chooses an order in the browser: the order comes only from the recorded database draw', () => {
    const src = readFileSync('src/lib/stage12-card-order.ts', 'utf8') + readFileSync('src/components/SMPSelection.tsx', 'utf8');
    expect(src).not.toMatch(/Math\.random|\.sort\(\s*\(\)\s*=>/);
    expect(readFileSync('src/components/SMPSelection.tsx', 'utf8')).toContain('bg_stage12_card_order');
  });
});

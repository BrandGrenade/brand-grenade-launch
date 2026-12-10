// Stage 12 card order (all runs): the order is drawn at random once per run and
// card set by the database (bg_stage12_card_order) and recorded; this file only
// names the cards and applies a recorded order. It never chooses an order itself.
export type OrderableCard = { cardNumber: number; smpLine: string; source?: string; engineKey?: string };

/** Stable, distinct key per card: where it came from plus its exact line. */
export function cardKeys(cards: OrderableCard[]): string[] {
  const seen = new Map<string, number>();
  return cards.map((c) => {
    const base = `${c.source && c.source !== 'CORE' ? `LOC:${c.engineKey ?? c.source}` : 'CORE'}|${c.smpLine.trim()}`;
    const n = (seen.get(base) ?? 0) + 1; seen.set(base, n);
    return n === 1 ? base : `${base}#${n}`;
  });
}

/** Applies a recorded order and renumbers cards by position. Returns null when the order is for a different card set. */
export function applyCardOrder<T extends OrderableCard>(cards: T[], order: readonly string[] | null | undefined): T[] | null {
  if (!order) return null;
  const keys = cardKeys(cards);
  if (order.length !== keys.length || new Set(order).size !== order.length) return null;
  const byKey = new Map(keys.map((k, i) => [k, cards[i]!] as const));
  const out: T[] = [];
  for (const k of order) { const c = byKey.get(k); if (!c) return null; out.push({ ...c, cardNumber: out.length + 1 }); }
  return out;
}

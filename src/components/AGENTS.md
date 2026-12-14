- Stage 12 card order (SMPSelection) is drawn at random once per run and card set by `bg_stage12_card_order`, recorded in `stage12_card_orders`, and only applied via src/lib/stage12-card-order.ts; the browser never chooses an order; why: the screen states the order is randomised, so the draw must be real and recorded.

- SavedBriefModeDialog sits above TopNav and ignores implicit dismissal; only Cancel or a successful save closes it, so navigation cannot intercept field clicks or discard a mode draft.

/** Permanent provider/account failures stop the durable job; validation failures use its bounded budget. */
export function terminalExplorationError(message: string): boolean {
  return /Claude API (?:400|401|402|403|404)\b|credit|balance|billing|unauthorized|invalid.*key|refus(?:al|ed)|denied|not.available.in.region|retention.consent|vendor.not.enabled/i.test(message);
}
export async function explorationRetryCooldown(): Promise<void> {
  await new Promise<void>(resolve => setTimeout(resolve, 5000));
}
/** An explicit restart keeps the saved answers of the same generation so they are re-read without a new model call.
 *  Only when the last attempt ended on an account or provider refusal (no usable answer exists) does it open a new generation with a full attempt budget. */
export function restartPlan(generation: number, lastError: string | null): { generation: number; fresh: boolean } {
  const fresh = !!lastError && terminalExplorationError(lastError);
  return { generation: fresh ? generation + 1 : generation, fresh };
}

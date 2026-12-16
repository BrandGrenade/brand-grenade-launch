// Which amendment note a Stage 9 retry runs with.
//
// A note is consumed when the model call it was sent with finishes. If the
// stage then fails before its output is saved, the note has been used up but
// nothing was produced with it. A retry of that unfinished stage must run with
// the same note again; a retry of a finished stage with no new note runs clean.
export type AmendmentEntry = { feedback?: string; previousOutput?: string | null; ts?: string };
export type AmendmentMap = Record<string, AmendmentEntry | undefined>;

/** Where the note sent with the latest Stage 9 attempt is kept until the stage is saved. */
export const appliedKey = (stageId: string) => `${stageId}:applied`;

/** Stages whose unfinished retries keep their note. */
export const NOTE_KEEPING_STAGES: readonly string[] = ["9"];

const hasNote = (e: AmendmentEntry | undefined): e is AmendmentEntry => !!e?.feedback?.trim();

export function nextAmendments(args: {
  map: AmendmentMap;
  stageId: string;
  newNote?: { feedback: string; previousOutput: string | null; ts: string } | null;
  /** True when the stage being retried never reached its completed save. */
  unfinished: boolean;
}): AmendmentMap {
  const { stageId } = args;
  const map: AmendmentMap = { ...args.map };
  const applied = map[appliedKey(stageId)];
  delete map[appliedKey(stageId)];
  if (args.newNote) {
    map[stageId] = args.newNote;
    return map;
  }
  if (NOTE_KEEPING_STAGES.includes(stageId) && args.unfinished) {
    const current = hasNote(map[stageId]) ? map[stageId] : hasNote(applied) ? applied : undefined;
    if (current) map[stageId] = current;
    else delete map[stageId];
    return map;
  }
  // No new note on a finished stage: an old note must not silently re-apply.
  delete map[stageId];
  return map;
}

/** After a call consumed the note: keep a copy until the stage is saved. */
export function consumeAmendment(map: AmendmentMap, key: string): AmendmentMap {
  const next: AmendmentMap = { ...map };
  const entry = next[key];
  delete next[key];
  if (NOTE_KEEPING_STAGES.includes(key) && hasNote(entry)) next[appliedKey(key)] = entry;
  return next;
}

/**
 * A newer attempt owns the stage when the start stamp on the row is no longer
 * ours: a retry clears the stamp, and the attempt that follows writes its own.
 */
export function attemptSuperseded(ownStart: string, rowStart: string | null | undefined): boolean {
  if (!rowStart) return true;
  return Date.parse(rowStart) !== Date.parse(ownStart);
}

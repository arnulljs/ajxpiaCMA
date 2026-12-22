// Review-scheduling defaults (spec §11.2). Starting values to tune, not a validated learning algorithm.
import type { Confidence } from '../engine/session.ts'

export const REVIEW = {
  initialDays: {
    correct: { very: 7, somewhat: 3, guess: 1 } as Record<Confidence, number>,
    // "very sure but wrong" is due again immediately (same session where possible), then 1 day.
    incorrect: { very: 0, somewhat: 1, guess: 1 } as Record<Confidence, number>,
  },
  unknownConfidence: 'somewhat' as Confidence, // used when no confidence was given (e.g. exam answers)
  growth: [2, 2.5], // multiplier after the 1st successful review, then after the 2nd and later
  maxDays: 60,
  resetDays: 1, // an incorrect review resets to this
}

// Single source of truth for exam-simulation rules. Every rule records how sure we are of it.
// status: 'ima' = read on an IMA page; 'ima-excerpt' = IMA wording seen only in a search excerpt;
// 'third-party' = prep-provider sources only; 'unverified' = no source found (placeholder value);
// 'app-policy' = a decision of this app, not an IMA rule.

export type RuleStatus = 'ima' | 'ima-excerpt' | 'third-party' | 'unverified' | 'app-policy'
export interface Rule<T> { value: T; status: RuleStatus; source: string; checked: string }

const rule = <T,>(value: T, status: RuleStatus, source: string, checked = '2026-12-23'): Rule<T> => ({ value, status, source, checked })

const IMA_CBQ = 'imanet.org/cma-case-based-questions'
const THIRD = 'Becker, HOCK International, LearnSignal (2026 articles)'

export const EXAM = {
  version: '2026-cbq-1',
  totalMinutes: rule(240, 'third-party', THIRD),
  mcq: {
    questions: rule(100, 'third-party', `${THIRD}; also stated in older IMA material`),
    minutes: rule(180, 'third-party', THIRD),
    weight: rule(75, 'third-party', `${THIRD}; IMA Kochi chapter page`),
    thresholdToProceed: rule(0.5, 'ima-excerpt', `${IMA_CBQ}; help.imanet.org "How is my CMA exam graded"`),
    wrongAnswerPenalty: rule(false, 'ima-excerpt', IMA_CBQ),
  },
  cbq: {
    cases: rule(2, 'ima-excerpt', IMA_CBQ),
    minutes: rule(60, 'third-party', THIRD),
    weight: rule(25, 'ima-excerpt', `${IMA_CBQ} ("same weight as the essay section"); 25 from ${THIRD}`),
    questionsPerCase: rule({ min: 6, max: 7 }, 'third-party', `${THIRD} — sources conflict (6, 6–7, ≤7)`),
    scenarioWords: rule(250, 'ima-excerpt', IMA_CBQ),
    formats: rule(['drag-and-drop', 'fill-in-the-blank', 'select-from-list', 'calculation'], 'ima-excerpt', IMA_CBQ),
    partialCredit: rule(false, 'unverified', 'none found; all-or-nothing until the handbook says otherwise'),
    replacesEssaysFrom: rule('Sep/Oct 2026 (choice of format in May/Jun 2026)', 'ima-excerpt', IMA_CBQ),
  },
  navigation: {
    returnToMcqAfterProceeding: rule(false, 'unverified', 'none found'),
    freeNavigationWithinSection: rule(true, 'unverified', 'none found'),
    flagForReview: rule(true, 'unverified', 'none found'),
  },
  scoring: {
    scaleMax: rule(500, 'ima-excerpt', 'help.imanet.org'),
    passingScore: rule(360, 'ima-excerpt', 'help.imanet.org'),
    // ponytail: linear raw→scaled mapping; IMA's scaling is not public. Label simulated scores as estimates.
    scaledScoreMethod: rule('linear estimate', 'app-policy', 'IMA scaling method is not published'),
  },
  calculator: rule('on-screen basic calculator', 'unverified', 'none found'),
  referenceMaterials: rule('none', 'unverified', 'none found'),
  interruption: {
    // App policy: a browser cannot stop the candidate leaving, so leaving is recorded, not prevented.
    hiddenSecondsBeforeFlag: rule(30, 'app-policy', 'app decision'),
    explicitExitInvalidates: rule(true, 'app-policy', 'app decision'),
    resumeAfterCrashMinutes: rule(10, 'app-policy', 'app decision: reload within this window resumes and records the gap'),
  },
}

/** Rules that should not be presented as official until confirmed against the IMA handbook. */
export function unconfirmedRules(node: unknown = EXAM, path = ''): string[] {
  if (node && typeof node === 'object' && 'status' in node && 'value' in node) {
    const s = (node as Rule<unknown>).status
    return s === 'third-party' || s === 'unverified' ? [path] : []
  }
  if (node && typeof node === 'object') {
    return Object.entries(node).flatMap(([k, v]) => unconfirmedRules(v, path ? `${path}.${k}` : k))
  }
  return []
}

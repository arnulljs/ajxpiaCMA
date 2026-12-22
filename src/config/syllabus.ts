// CMA syllabus: parts → sections (with weights) → subtopics. Stable ids are the outline codes (1A, 1A1, ...).
// Update weights/names here only; everything else reads from this file.

export const SYLLABUS_META = {
  version: '2024-outline/user-weights-1',
  weightsSource: 'User-supplied coverage outline (2 screenshots, received 2026-12-22)',
  subtopicsSource: 'Matches the IMA 2024 CMA Content Specification Outline numbering',
  verifiedAgainstOfficial: null as string | null, // date once checked against the current IMA outline
  note: 'Part 2 weights differ from the IMA 2024 outline (FSA 20 / Corp Finance 20 / Decision Analysis 25). User weights are used until verified.',
}

export interface Section { id: string; part: 1 | 2; name: string; weight: number; subtopics: Record<string, string> }

export const SECTIONS: Section[] = [
  { id: '1A', part: 1, name: 'External Financial Reporting Decisions', weight: 15, subtopics: {
    '1A1': 'Financial statements', '1A2': 'Recognition, measurement, and valuation' } },
  { id: '1B', part: 1, name: 'Planning, Budgeting, and Forecasting', weight: 20, subtopics: {
    '1B1': 'Strategic planning', '1B2': 'Budgeting concepts', '1B3': 'Forecasting techniques', '1B4': 'Budgeting methodologies',
    '1B5': 'Annual profit plan and supporting schedules', '1B6': 'Top-level planning and analysis' } },
  { id: '1C', part: 1, name: 'Performance Management', weight: 20, subtopics: {
    '1C1': 'Cost and variance measures', '1C2': 'Responsibility centers and reporting segments', '1C3': 'Performance measures' } },
  { id: '1D', part: 1, name: 'Cost Management', weight: 15, subtopics: {
    '1D1': 'Measurement concepts', '1D2': 'Costing systems', '1D3': 'Overhead costs', '1D4': 'Supply chain management',
    '1D5': 'Business process improvement' } },
  { id: '1E', part: 1, name: 'Internal Controls', weight: 15, subtopics: {
    '1E1': 'Governance, risk, and compliance', '1E2': 'System controls and security measures' } },
  { id: '1F', part: 1, name: 'Technology and Analytics', weight: 15, subtopics: {
    '1F1': 'Information systems', '1F2': 'Data governance', '1F3': 'Technology-enabled finance transformation', '1F4': 'Data analytics' } },
  { id: '2A', part: 2, name: 'Financial Statement Analysis', weight: 18, subtopics: {
    '2A1': 'Comparative financial statement analysis', '2A2': 'Financial ratios', '2A3': 'Profitability analysis', '2A4': 'Special issues' } },
  { id: '2B', part: 2, name: 'Corporate Finance', weight: 25, subtopics: {
    '2B1': 'Financial risk and return', '2B2': 'Long-term financial management', '2B3': 'Raising capital',
    '2B4': 'Working capital management', '2B5': 'Corporate restructuring', '2B6': 'International finance' } },
  { id: '2C', part: 2, name: 'Business Decision Analysis', weight: 22, subtopics: {
    '2C1': 'Cost/volume/profit analysis', '2C2': 'Marginal analysis', '2C3': 'Pricing' } },
  { id: '2D', part: 2, name: 'Enterprise Risk Management', weight: 10, subtopics: { '2D1': 'Enterprise risk' } },
  { id: '2E', part: 2, name: 'Capital Investment Decisions', weight: 10, subtopics: {
    '2E1': 'Capital budgeting process', '2E2': 'Capital investment analysis methods' } },
  { id: '2F', part: 2, name: 'Professional Ethics', weight: 15, subtopics: {
    '2F1': 'Business ethics', '2F2': 'Ethical considerations for management accounting and financial management professionals',
    '2F3': 'Ethical considerations for the organization' } },
]

export const PART_NAMES = { 1: 'Financial Planning, Performance, and Analytics', 2: 'Strategic Financial Management' } as const

export const sectionById = new Map(SECTIONS.map(s => [s.id, s]))
export const subtopicName = (code: string) => sectionById.get(code.slice(0, 2))?.subtopics[code]

/**
 * Payloads of the governance-service supervision API (`/api/governance/*`).
 *
 * Case detail and resolution follow `app/api/review_cases.py` (ADR 0003, D6
 * amendment, ADR 0007, ADR 0014). The `rag` section follows `docs/contracts/rag-ask.v1.md`
 * and the case list follows ADR 0011; see `docs/admin-review.md`.
 */

export type CaseType = 'qa' | 'recommendation' | 'rag';
export type CaseStatus = 'pending' | 'expired' | 'approve' | 'modify' | 'reject';
export type ReviewOutcome = 'approve' | 'modify' | 'reject';

export interface PolicyRef {
  policy_id: string;
  version: string;
}

export interface QaPair {
  question: string;
  answer: string;
}

/** Text of a source as the requester sent it: nobody checked it against the corpus (ADR 0014). */
export interface SubmittedDocument {
  article_id: string;
  title: string;
  text: string;
}

/** Rubric codes for one pair or paragraph of the retained answer, counted from 1 (ADR 0014). */
export interface RubricLabel {
  position: number;
  claim: string | null;
  question: string | null;
  defect: string | null;
}

export interface RecommendedProfile {
  rank: number;
  author_id?: string;
  institution: string;
  low_visibility?: boolean;
  selection_reason?: string;
  relevance_norm?: number;
  institution_novelty?: number;
  final_score?: number;
  [key: string]: unknown;
}

export interface RecommendationDocument {
  recommendations: RecommendedProfile[];
  fairness_metrics?: Record<string, unknown>;
  diagnostics?: Record<string, unknown>;
  parameters?: { rerank?: Record<string, unknown> };
  [key: string]: unknown;
}

export interface ReviewPlan {
  outcome: ReviewOutcome;
  retained_ranks: number[];
}

export interface RagBlock {
  cite_id: string;
  title?: string | null;
  authors_mention?: string | null;
  authors_raw?: string | null;
  year?: number | string | null;
  doi_raw?: string | null;
  text: string;
}

export interface RagSection {
  query: string;
  answer_text: string;
  blocks: RagBlock[];
  cited_positions: number[];
  /** Decimal strings, so an arbitrarily large position stays representable. */
  unresolved_positions?: string[];
}

export interface ResolutionView {
  resolution_id: string;
  outcome: ReviewOutcome | 'expired';
  resolved_at: string;
  supervisor: { identity_id: string; display_name: string } | null;
  justification: string | null;
  proposed_outcome?: ReviewOutcome;
  departed_from_plan?: boolean;
  rubric_labels?: RubricLabel[];
}

export interface ReviewCase {
  case_id: string;
  assessment_id: string;
  created_at: string;
  expires_at: string;
  status: CaseStatus;
  policy: PolicyRef;
  reason_codes: string[];
  qa_pairs?: QaPair[];
  source_article_ids?: string[];
  /** Q&A only: null, or absent in an older service, when the case does not keep it. */
  query?: string | null;
  submitted_documents?: SubmittedDocument[];
  recommendation?: RecommendationDocument;
  review_plan?: ReviewPlan;
  rag?: RagSection;
  resolution: ResolutionView | null;
}

export interface ReviewCaseSummary {
  case_id: string;
  case_type: CaseType;
  created_at: string;
  expires_at: string;
  status: CaseStatus;
  policy: PolicyRef;
  reason_codes: string[];
}

export interface ReviewCasePage {
  items: ReviewCaseSummary[];
  next_cursor: string | null;
}

export interface ReviewCaseQuery {
  status?: CaseStatus;
  caseType?: CaseType;
  cursor?: string | null;
  limit?: number;
}

export interface ResolutionRequest {
  outcome: ReviewOutcome;
  justification?: string;
  qa_pairs?: QaPair[];
  retained_ranks?: number[];
  answer_text?: string;
  rubric_labels?: RubricLabel[];
}

export interface ResolutionResponse extends ResolutionView {
  case_id: string;
}

/** Body of every governance error: a code and a trace ID, never the input. */
export interface GovernanceError {
  status: number;
  code: string;
  traceId: string | null;
}

export function caseTypeOf(reviewCase: ReviewCase): CaseType {
  if (reviewCase.recommendation) {
    return 'recommendation';
  }
  return reviewCase.rag ? 'rag' : 'qa';
}

/** governance-service `decision-explanation.v1.md` (761815a): why the policy decided as it did. */
export type Verdict = 'allow' | 'suspend' | 'deny';

export interface ExplanationRankingRow {
  rank: number;
  baseline_rank?: number | null;
  relevance_norm?: number | null;
  institution_novelty?: number | null;
  final_score?: number | null;
  selection_reason?: string | null;
}

export interface ExplanationEvidence {
  pair_count?: number;
  source_article_ids?: string[];
  ranking?: ExplanationRankingRow[];
  cited_positions?: number[];
  unresolved_positions?: string[];
  sources?: { position: number; cite_id: string; title?: string | null }[];
}

export type ScalarMap = Record<string, string | number | boolean | null>;

export interface DecisionExplanation {
  assessment_id: string;
  review_case_id: string | null;
  created_at: string;
  case_type: CaseType;
  verdict: Verdict;
  reason_codes: string[];
  policy: PolicyRef & { parameters: ScalarMap };
  applied_parameters: ScalarMap | null;
  evidence: ExplanationEvidence | null;
}

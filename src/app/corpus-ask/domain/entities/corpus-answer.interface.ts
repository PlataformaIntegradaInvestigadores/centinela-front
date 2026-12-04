/**
 * Governed RAG `/ask` (governance-service `docs/contracts/rag-ask.v1.md`). The gateway sends
 * POST /api/rag/ask to governance-service, which answers 200 with this body, 202 with a review
 * ticket or 403 `RAG_DENIED`. Fragment text stays on the protected side.
 */
export interface CorpusSource {
  cite_id: string;
  title: string;
  authors_mention: string | null;
  authors_raw: string | null;
  year: string | null;
  doi_raw: string | null;
}

export interface CorpusAnswer {
  query: string;
  /** Cites sources as `[n]`, the n-th entry of `blocks`. */
  answer_text: string;
  blocks: CorpusSource[];
  used_refs_report: string;
  timing_ms: { search: number; rerank: number; generate: number; total: number };
}

/** 202: the answer awaits a supervisor. The token grants access to this review only. */
export interface CorpusReviewTicket {
  review_id: string;
  review_token: string;
}

export function isCorpusReviewTicket(
  result: CorpusAnswer | CorpusReviewTicket,
): result is CorpusReviewTicket {
  return 'review_token' in result;
}

export type CorpusAskErrorKind = 'denied' | 'unavailable' | 'unexpected';

export interface CorpusAskError {
  kind: CorpusAskErrorKind;
  message: string;
}

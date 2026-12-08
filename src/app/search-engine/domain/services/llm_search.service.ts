import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from 'src/environments/environment';
import { ArticleResult, PaginationArticleResult } from '../../../shared/interfaces/article.interface';

export interface QaPair {
  question: string;
  answer: string;
}

export interface GenerateQaRequestDocument {
  scopus_id?: string;
  title?: string;
  abstract?: string;
}

export interface GenerateQaResponse {
  /** Absent when governance-service delivers the output. */
  query?: string;
  status: string;
  error?: string;
  qa_pairs: QaPair[];
  raw_response?: string;
  intentos_utilizados?: number;
  latency?: {
    compression_ms: number;
    generation_ms: number;
    total_generator_ms: number;
  };
  source_docs?: { article_id?: string; title?: string }[];
  expected_pairs?: number;
}

/**
 * 202 from governance-service (search-generate-qa.v1): the output awaits human review.
 * The token grants access to this review only.
 */
export interface QaReviewTicket {
  review_id: string;
  review_token: string;
}

export function isQaReviewTicket(
  result: GenerateQaResponse | QaReviewTicket,
): result is QaReviewTicket {
  return 'review_token' in result;
}

@Injectable({
  providedIn: 'root',
})
export class LLMSearchService {
  private apiUrl = environment.apiSearch;
  private governanceUrl = environment.apiGovernance;

  constructor(private http: HttpClient) {}

  semanticSearch(query: string, topK: number = 10): Observable<PaginationArticleResult> {
    return this.http.post<PaginationArticleResult>(`${this.apiUrl}/v2/search`, {
      query,
      page: 1,
      page_size: topK,
      filters: {},
    });
  }

  /**
   * Independent from search. Pass the original query + top search hits.
   * The gateway routes it to search-service or, when governed, to governance-service,
   * which answers 200 with the pairs, 202 with a review ticket or 403 (an HTTP error).
   */
  generateQa(
    query: string,
    documents: GenerateQaRequestDocument[],
    options?: { use_compression?: boolean; use_iterative?: boolean },
  ): Observable<GenerateQaResponse | QaReviewTicket> {
    return this.http
      .post<GenerateQaResponse | QaReviewTicket>(
        `${this.apiUrl}/v1/llm-search/generate-qa/`,
        {
          query,
          documents,
          use_compression: options?.use_compression ?? false,
          use_iterative: options?.use_iterative ?? true,
        },
        { observe: 'response' },
      )
      .pipe(
        map((response) => {
          const body = response.body as GenerateQaResponse | QaReviewTicket;
          if (response.status === 202 && !isQaReviewTicket(body)) {
            throw new Error('202 without a review ticket');
          }
          return body;
        }),
      );
  }

  /**
   * Polls a held review. Emits the released pairs (200) or null while the review is
   * pending (202). Rejection, expiry and invalid tickets arrive as a 403 error.
   */
  pollQaReview(ticket: QaReviewTicket): Observable<GenerateQaResponse | null> {
    return this.http
      .get<GenerateQaResponse | { review_id: string }>(
        `${this.governanceUrl}/governed/qa/reviews/${encodeURIComponent(ticket.review_id)}`,
        {
          headers: new HttpHeaders({ Authorization: `Bearer ${ticket.review_token}` }),
          observe: 'response',
        },
      )
      .pipe(
        map((response) =>
          response.status === 202 ? null : (response.body as GenerateQaResponse),
        ),
      );
  }

  /** Convenience: build generate-qa payload from ranked article hits. */
  documentsFromArticles(articles: ArticleResult[], limit = 3): GenerateQaRequestDocument[] {
    return (articles || []).slice(0, limit).map((article) => ({
      scopus_id: article.scopus_id,
      title: article.title,
      abstract: article.abstract || '',
    }));
  }
}

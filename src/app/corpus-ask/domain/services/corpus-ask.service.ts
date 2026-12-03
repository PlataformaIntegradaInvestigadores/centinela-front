import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from 'src/environments/environment';

import {
  CorpusAnswer,
  CorpusAskError,
  CorpusReviewTicket,
  isCorpusReviewTicket,
} from '../entities/corpus-answer.interface';

const UNAVAILABLE_STATUSES = [0, 502, 503, 504];

/**
 * Client of the governed RAG. POST /api/rag/ask goes through governance-service (gateway C4),
 * and held answers are polled under /api/governance/governed/rag/reviews/{id} with the
 * review token, which AuthInterceptor keeps on governed routes.
 */
@Injectable({
  providedIn: 'root',
})
export class CorpusAskService {
  private ragUrl = environment.apiRag;
  private governanceUrl = environment.apiGovernance;

  constructor(private http: HttpClient) {}

  /** Emits the released answer (200) or a review ticket (202); 403 arrives as an error. */
  ask(query: string): Observable<CorpusAnswer | CorpusReviewTicket> {
    return this.http
      .post<CorpusAnswer | CorpusReviewTicket>(
        `${this.ragUrl}/ask`,
        { query },
        { observe: 'response' },
      )
      .pipe(
        map((response) => {
          const body = response.body as CorpusAnswer | CorpusReviewTicket;
          if (response.status === 202 && !isCorpusReviewTicket(body)) {
            throw new Error('202 without a review ticket');
          }
          return body;
        }),
      );
  }

  /** Emits the released answer (200) or null while the review is pending (202). */
  pollReview(ticket: CorpusReviewTicket): Observable<CorpusAnswer | null> {
    return this.http
      .get<CorpusAnswer | { review_id: string }>(
        `${this.governanceUrl}/governed/rag/reviews/${encodeURIComponent(ticket.review_id)}`,
        {
          headers: new HttpHeaders({ Authorization: `Bearer ${ticket.review_token}` }),
          observe: 'response',
        },
      )
      .pipe(map((response) => (response.status === 202 ? null : (response.body as CorpusAnswer))));
  }

  toError(error: unknown): CorpusAskError {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 403 && error.error?.code === 'RAG_DENIED') {
        return {
          kind: 'denied',
          message:
            'The governance policy withheld this answer, or a reviewer rejected it. ' +
            'Rephrase the question or try again later.',
        };
      }
      if (UNAVAILABLE_STATUSES.includes(error.status)) {
        return {
          kind: 'unavailable',
          message: 'Could not reach the document service. Try again in a few minutes.',
        };
      }
    }
    return { kind: 'unexpected', message: 'An unexpected error occurred.' };
  }
}

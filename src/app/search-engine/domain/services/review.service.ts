import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, Subject, catchError, tap, throwError } from 'rxjs';
import { environment } from 'src/environments/environment';
import {
  DecisionExplanation,
  GovernanceError,
  ResolutionRequest,
  ResolutionResponse,
  ReviewCase,
  ReviewCasePage,
  ReviewCaseQuery,
} from '../entities/review.interface';

/**
 * Supervision API of governance-service. The `AuthInterceptor` adds `X-Admin-Token`
 * (ADR 0005); responses are `no-store`, so nothing here caches protected content.
 */
@Injectable({ providedIn: 'root' })
export class ReviewService {
  private readonly root = `${environment.apiGovernance}/review-cases`;

  /** Emits after each recorded resolution, so counters of pending files can refresh. */
  readonly resolved$ = new Subject<void>();

  constructor(private http: HttpClient) {}

  /** `GET /review-cases/`: metadata only, ordered by deadline (governance-service ADR 0011). */
  listCases(query: ReviewCaseQuery = {}): Observable<ReviewCasePage> {
    let params = new HttpParams();
    if (query.status) {
      params = params.set('status', query.status);
    }
    if (query.caseType) {
      params = params.set('case_type', query.caseType);
    }
    if (query.cursor) {
      params = params.set('cursor', query.cursor);
    }
    if (query.limit) {
      params = params.set('limit', query.limit);
    }
    return this.http
      .get<ReviewCasePage>(`${this.root}/`, { params })
      .pipe(catchError((error) => throwError(() => toGovernanceError(error))));
  }

  getCase(caseId: string): Observable<ReviewCase> {
    return this.http
      .get<ReviewCase>(`${this.root}/${encodeURIComponent(caseId)}`)
      .pipe(catchError((error) => throwError(() => toGovernanceError(error))));
  }

  /** decision-explanation v1: the policy snapshot, reasons and evidence recorded with the decision. */
  getExplanation(assessmentId: string): Observable<DecisionExplanation> {
    return this.http
      .get<DecisionExplanation>(
        `${environment.apiGovernance}/assessments/${encodeURIComponent(assessmentId)}/explanation`,
      )
      .pipe(catchError((error) => throwError(() => toGovernanceError(error))));
  }

  resolve(caseId: string, request: ResolutionRequest): Observable<ResolutionResponse> {
    return this.http
      .post<ResolutionResponse>(`${this.root}/${encodeURIComponent(caseId)}/resolution`, request)
      .pipe(
        tap(() => this.resolved$.next()),
        catchError((error) => throwError(() => toGovernanceError(error))),
      );
  }
}

export function toGovernanceError(error: HttpErrorResponse): GovernanceError {
  const body = error.error;
  const code = typeof body?.code === 'string' ? body.code : null;
  const traceId = typeof body?.trace_id === 'string' ? body.trace_id : null;
  if (code) {
    return { status: error.status, code, traceId };
  }
  if (error.status === 0) {
    return { status: 0, code: 'NETWORK_ERROR', traceId };
  }
  return { status: error.status, code: 'UNEXPECTED', traceId };
}

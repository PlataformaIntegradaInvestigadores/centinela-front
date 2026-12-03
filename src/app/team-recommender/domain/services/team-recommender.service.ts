import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from 'src/environments/environment';
import {
  AuthorSearchResult,
  AuthorSearchResponse,
  RecommendRequest,
  RecommendResponse,
  RecommendReviewTicket,
  RecommenderError,
  RecommenderHealth,
  isRecommendReviewTicket,
} from '../entities/team-recommendation.interface';

/** Estados HTTP con los que el proxy (ng serve / gateway) indica que el backend no responde. */
const UNAVAILABLE_STATUSES = [0, 502, 503, 504];

/**
 * Cliente de ethical-recommender-service. Usa el path relativo environment.apiRecommender
 * (mismo origen, convención del repo). Igual que /api/predictive, gateway-service reescribe
 * /api/recommender/<ruta> a /api/v1/<ruta> del servicio (y /api/recommender/health a /health);
 * en local, proxy.conf.json replica esa reescritura contra uvicorn en http://localhost:8000.
 *
 * Los endpoints son públicos: si no hay sesión, AuthInterceptor deja pasar la petición sin
 * cabecera Authorization; si la hay, el backend la ignora (nunca responde 401).
 */
@Injectable({
  providedIn: 'root',
})
export class TeamRecommenderService {
  private readonly baseUrl = environment.apiRecommender;
  private readonly governanceUrl = environment.apiGovernance;

  constructor(private http: HttpClient) {}

  health(): Observable<RecommenderHealth> {
    return this.http.get<RecommenderHealth>(`${this.baseUrl}/health`);
  }

  searchAuthors(query: string, limit: number = 8): Observable<AuthorSearchResult[]> {
    const params = new HttpParams().set('q', query.trim()).set('limit', limit.toString());
    return this.http
      .get<AuthorSearchResponse>(`${this.baseUrl}/authors`, { params })
      .pipe(map((response) => response.results ?? []));
  }

  /**
   * Con el gateway enrutando /recommend por governance-service, la respuesta puede ser la
   * lista (200) o un ticket de revisión (202). Una denegación llega como error 403.
   */
  recommend(request: RecommendRequest): Observable<RecommendResponse | RecommendReviewTicket> {
    return this.http
      .post<RecommendResponse | RecommendReviewTicket>(`${this.baseUrl}/recommend`, request, {
        observe: 'response',
      })
      .pipe(
        map((response) => {
          const body = response.body as RecommendResponse | RecommendReviewTicket;
          if (response.status === 202 && !isRecommendReviewTicket(body)) {
            throw new Error('202 without a review ticket');
          }
          return body;
        }),
      );
  }

  /**
   * Consulta una revisión pendiente. Emite la lista liberada (200) o null mientras sigue
   * pendiente (202). El rechazo, el vencimiento y un ticket inválido llegan como 403.
   */
  pollReview(ticket: RecommendReviewTicket): Observable<RecommendResponse | null> {
    return this.http
      .get<RecommendResponse | { review_id: string }>(
        `${this.governanceUrl}/governed/recommender/reviews/${encodeURIComponent(ticket.review_id)}`,
        {
          headers: new HttpHeaders({ Authorization: `Bearer ${ticket.review_token}` }),
          observe: 'response',
        },
      )
      .pipe(
        map((response) => (response.status === 202 ? null : (response.body as RecommendResponse))),
      );
  }

  /** Traduce un error HTTP del recomendador a un mensaje en inglés para la UI. */
  toRecommenderError(error: unknown): RecommenderError {
    if (!(error instanceof HttpErrorResponse)) {
      return { kind: 'unexpected', message: 'An unexpected error occurred.', unknownIds: [] };
    }
    if (UNAVAILABLE_STATUSES.includes(error.status) || this.isProxyError(error)) {
      return {
        kind: 'unavailable',
        message:
          'Could not connect to the recommendation service. Try again in a few minutes; if ' +
          'the problem persists, check that ethical-recommender-service is running.',
        unknownIds: [],
      };
    }
    if (error.status === 403 && error.error?.code === 'RECOMMENDATION_DENIED') {
      return {
        kind: 'denied',
        message:
          'The governance policy withheld this recommendation, or a reviewer rejected it. ' +
          'Adjust the team or try again later.',
        unknownIds: [],
      };
    }
    const detail = error.error?.detail;
    if (error.status === 404 && Array.isArray(detail?.unknown_author_ids)) {
      const unknownIds: string[] = detail.unknown_author_ids.map(String);
      return {
        kind: 'unknown_ids',
        message: `These researchers are not in the model corpus: ${unknownIds.join(', ')}.`,
        unknownIds,
      };
    }
    if (error.status === 422) {
      return {
        kind: 'invalid',
        message: `Invalid request: ${this.detailText(detail)}`,
        unknownIds: [],
      };
    }
    return {
      kind: 'unexpected',
      message: `The service responded with an error (${error.status}).`,
      unknownIds: [],
    };
  }

  /** El proxy de ng serve responde 500 con texto plano cuando el backend rechaza la conexión. */
  private isProxyError(error: HttpErrorResponse): boolean {
    return (
      error.status === 500 &&
      typeof error.error === 'string' &&
      /ECONNREFUSED|proxy/i.test(error.error)
    );
  }

  private detailText(detail: unknown): string {
    if (typeof detail === 'string') {
      return detail;
    }
    if (Array.isArray(detail)) {
      return detail.map((d) => d?.msg ?? String(d)).join('; ');
    }
    return 'parameters out of range.';
  }
}

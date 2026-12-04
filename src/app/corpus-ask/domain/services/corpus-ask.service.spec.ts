import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { environment } from 'src/environments/environment';

import { CorpusAskService } from './corpus-ask.service';
import { CorpusAnswer, CorpusReviewTicket } from '../entities/corpus-answer.interface';

const answer: CorpusAnswer = {
  query: 'q',
  answer_text: 'Synthetic answer [1].',
  blocks: [
    {
      cite_id: 'SYN-1',
      title: 'Synthetic title',
      authors_mention: null,
      authors_raw: null,
      year: null,
      doi_raw: null,
    },
  ],
  used_refs_report: '[1] Synthetic title',
  timing_ms: { search: 1, rerank: 1, generate: 1, total: 3 },
};
const ticket: CorpusReviewTicket = { review_id: 'r 1', review_token: 'tok' };

describe('CorpusAskService', () => {
  let service: CorpusAskService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(CorpusAskService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('posts only the query to /api/rag/ask and emits the released answer', () => {
    let result: unknown;
    service.ask('q').subscribe((r) => (result = r));
    const request = httpMock.expectOne(`${environment.apiRag}/ask`);
    expect(environment.apiRag).toBe('/api/rag');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ query: 'q' });
    request.flush(answer);
    expect(result).toEqual(answer);
  });

  it('emits the review ticket of a 202', () => {
    let result: unknown;
    service.ask('q').subscribe((r) => (result = r));
    httpMock
      .expectOne(`${environment.apiRag}/ask`)
      .flush(ticket, { status: 202, statusText: 'Accepted' });
    expect(result).toEqual(ticket);
  });

  it('fails on a 202 without a ticket', () => {
    let failure: unknown;
    service.ask('q').subscribe({ error: (e) => (failure = e) });
    httpMock
      .expectOne(`${environment.apiRag}/ask`)
      .flush({ review_id: 'r' }, { status: 202, statusText: 'Accepted' });
    expect(failure).toEqual(jasmine.any(Error));
  });

  it('polls the review with the token as Bearer credential', () => {
    const results: unknown[] = [];
    service.pollReview(ticket).subscribe((r) => results.push(r));
    service.pollReview(ticket).subscribe((r) => results.push(r));
    const [pending, released] = httpMock.match(
      `${environment.apiGovernance}/governed/rag/reviews/r%201`,
    );
    expect(pending.request.headers.get('Authorization')).toBe('Bearer tok');
    pending.flush({ review_id: 'r 1' }, { status: 202, statusText: 'Accepted' });
    released.flush(answer);
    expect(results).toEqual([null, answer]);
  });

  it('maps errors to denied, unavailable or unexpected', () => {
    const error = (status: number, body: unknown) =>
      new HttpErrorResponse({ status, error: body, url: '/api/rag/ask' });
    expect(service.toError(error(403, { code: 'RAG_DENIED' })).kind).toBe('denied');
    expect(service.toError(error(403, { detail: 'x' })).kind).toBe('unexpected');
    expect(service.toError(error(503, null)).kind).toBe('unavailable');
    expect(service.toError(error(0, null)).kind).toBe('unavailable');
    expect(service.toError(new Error('x')).kind).toBe('unexpected');
  });
});

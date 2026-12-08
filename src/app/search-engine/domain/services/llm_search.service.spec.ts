import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { isQaReviewTicket, LLMSearchService } from './llm_search.service';
import { environment } from 'src/environments/environment';

describe('LLMSearchService', () => {
  let service: LLMSearchService;
  let httpMock: HttpTestingController;
  const apiUrl = environment.apiSearch;
  const governanceUrl = environment.apiGovernance;
  const ticket = { review_id: 'r-1', review_token: 'tok' };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [LLMSearchService],
    });
    service = TestBed.inject(LLMSearchService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('semanticSearch defaults topK to 10', () => {
    service.semanticSearch('ai').subscribe();
    const req = httpMock.expectOne(`${apiUrl}/v2/search`);
    expect(req.request.body).toEqual({ query: 'ai', page: 1, page_size: 10, filters: {} });
    req.flush({});
  });

  it('semanticSearch respects a custom topK', () => {
    service.semanticSearch('ai', 5).subscribe();
    const req = httpMock.expectOne(`${apiUrl}/v2/search`);
    expect(req.request.body.page_size).toBe(5);
    req.flush({});
  });

  it('generateQa posts to v1 llm-search endpoint', () => {
    const docs = [{ scopus_id: '1', title: 'T', abstract: 'A' }];
    service.generateQa('ai', docs).subscribe();
    const req = httpMock.expectOne(`${apiUrl}/v1/llm-search/generate-qa/`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      query: 'ai',
      documents: docs,
      use_compression: false,
      use_iterative: true,
    });
    req.flush({ query: 'ai', status: 'success', qa_pairs: [] });
  });

  it('generateQa respects explicit compression and iterative flags', () => {
    service.generateQa('ai', [], { use_compression: true, use_iterative: false }).subscribe();
    const req = httpMock.expectOne(`${apiUrl}/v1/llm-search/generate-qa/`);
    expect(req.request.body.use_compression).toBeTrue();
    expect(req.request.body.use_iterative).toBeFalse();
    req.flush({ query: 'ai', status: 'success', qa_pairs: [] });
  });

  it('generateQa returns the review ticket from a governed 202', () => {
    let result: unknown;
    service.generateQa('ai', []).subscribe((r) => (result = r));
    httpMock
      .expectOne(`${apiUrl}/v1/llm-search/generate-qa/`)
      .flush(ticket, { status: 202, statusText: 'Accepted' });
    expect(result).toEqual(ticket);
    expect(isQaReviewTicket(result as any)).toBeTrue();
  });

  it('generateQa fails on a 202 without a review ticket', () => {
    let error: unknown;
    service.generateQa('ai', []).subscribe({ error: (e) => (error = e) });
    httpMock
      .expectOne(`${apiUrl}/v1/llm-search/generate-qa/`)
      .flush({ status: 'success' }, { status: 202, statusText: 'Accepted' });
    expect(error).toBeTruthy();
  });

  it('generateQa propagates a governed 403 as an error', () => {
    let status = 0;
    service.generateQa('ai', []).subscribe({ error: (e) => (status = e.status) });
    httpMock
      .expectOne(`${apiUrl}/v1/llm-search/generate-qa/`)
      .flush({ code: 'QA_DENIED', trace_id: 't' }, { status: 403, statusText: 'Forbidden' });
    expect(status).toBe(403);
  });

  it('pollQaReview sends the review token and emits null while pending', () => {
    let result: unknown = 'unset';
    service.pollQaReview(ticket).subscribe((r) => (result = r));
    const req = httpMock.expectOne(`${governanceUrl}/governed/qa/reviews/r-1`);
    expect(req.request.method).toBe('GET');
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok');
    req.flush({ review_id: 'r-1' }, { status: 202, statusText: 'Accepted' });
    expect(result).toBeNull();
  });

  it('pollQaReview emits the released pairs', () => {
    const released = { status: 'success', qa_pairs: [{ question: 'Q', answer: 'A' }] };
    let result: unknown;
    service.pollQaReview(ticket).subscribe((r) => (result = r));
    httpMock.expectOne(`${governanceUrl}/governed/qa/reviews/r-1`).flush(released);
    expect(result).toEqual(released);
  });

  it('documentsFromArticles takes top N hits', () => {
    const docs = service.documentsFromArticles(
      [
        { title: 'A', abstract: 'a1', scopus_id: '1' },
        { title: 'B', abstract: 'a2', scopus_id: '2' },
        { title: 'C', abstract: 'a3', scopus_id: '3' },
        { title: 'D', abstract: 'a4', scopus_id: '4' },
      ],
      3,
    );
    expect(docs.length).toBe(3);
    expect(docs[0]).toEqual({ scopus_id: '1', title: 'A', abstract: 'a1' });
  });

  it('documentsFromArticles defaults missing abstracts and tolerates null input', () => {
    expect(service.documentsFromArticles(null as any)).toEqual([]);
    const docs = service.documentsFromArticles(
      [{ title: 'A', scopus_id: '1' } as any],
      1,
    );
    expect(docs[0]).toEqual({ scopus_id: '1', title: 'A', abstract: '' });
  });
});

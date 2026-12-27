import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { ChangeDetectorRef, ElementRef } from '@angular/core';
import { ActivatedRoute, convertToParamMap, Params, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { TopicMapPageComponent } from './topic-map-page.component';
import { TopicMapService } from '../../domain/services/topic-map.service';

describe('TopicMapPageComponent', () => {
  let service: jasmine.SpyObj<TopicMapService>;
  let page: TopicMapPageComponent;
  const map = {
    release_id: 'release',
    model_id: 'model',
    denominator: 3,
    unassigned: 0,
    nodes: [{ topic_id: 'topic-0', count: 3, share: 1, terms: ['term'] }],
    edges: [],
    coverage: 'snapshot',
    space: 'cosine',
  };
  beforeEach(() => {
    service = jasmine.createSpyObj('TopicMapService', ['map', 'terms', 'documents']);
    service.map.and.returnValue(of(map));
    service.terms.and.returnValue(
      of({
        release_id: 'release',
        model_id: 'model',
        topic_id: 'topic-0',
        denominator: 3,
        items: [{ term: 'term', article_count: 2, denominator: 3, share: 2 / 3, nmf_weight: 0.4 }],
      }),
    );
    service.documents.and.returnValue(of({ total: 25, items: [] }));
    page = new TopicMapPageComponent(service);
    page.ngOnInit();
  });
  afterEach(() => page.ngOnDestroy());
  it('suggests vocabulary with typing errors and preserves document navigation context', () => {
    page.search = 'ter';
    expect(page.suggestions).toContain('term');
    expect(page.suggestionKind('term')).toBe('Tema');
    page.search = 'x';
    expect(page.suggestions).toEqual([]);
    page.search = 'trm';
    expect(page.suggestions).toContain('term');
    page.selected = 'topic-0';
    page.term = 'term';
    page.appliedStart = '2015';
    page.appliedEnd = '2020';
    page.offset = 20;
    page.allDocuments = true;
    expect(page.documentLink('article-1')).toEqual(jasmine.objectContaining({
      article: 'article-1', mapTopic: 'topic-0', mapTerm: 'term',
      mapStart: '2015', mapEnd: '2020', mapOffset: 20, mapOrder: 'all',
    }));
    page.clearTopic();
    expect(page.documentLink('article-1').mapTopic).toBe('all');
  });
  it('filters relationships and vocabulary for a selected theme', () => {
    page.data = { ...map, edges: [
      { source: 'topic-0', target: 'topic-1', weight: 0.4 },
      { source: 'topic-1', target: 'topic-2', weight: 0.3 },
    ] } as typeof page.data;
    expect(page.visibleEdges.length).toBe(2);
    page.selected = 'topic-0';
    expect(page.visibleEdges.length).toBe(1);
    expect(page.visibleVocabulary.map((item) => item.term)).toEqual(['term']);
    page.selectEdge(page.visibleEdges[0]);
    expect(page.activeEdge?.target).toBe('topic-1');
  });
  it('keeps search suggestions useful for multiword labels, accents and absent data', () => {
    page.data = { ...map, nodes: [
      { topic_id: 'topic-0', count: 3, share: 1, terms: ['carbon', 'forest'], label: 'Tropical forests', search_terms: ['carbon storage', 'forest'] },
      { topic_id: 'topic-1', count: 1, share: 0.3, terms: ['island'], label: 'Island ecology' },
    ] };
    page.search = 'tropical forets';
    expect(page.suggestions).toContain('Tropical forests');
    page.search = 'car';
    expect(page.suggestions).toContain('carbon storage');
    expect(page.suggestionKind('carbon storage')).toBe('Término');
    page.search = 'is';
    expect(page.suggestions).toContain('Island ecology');
    page.search = 'fórest';
    expect(page.visibleNodes.map((node) => node.topic_id)).toEqual(['topic-0']);
    page.search = 'x'.repeat(81);
    expect(page.suggestions).toEqual([]);
    page.chooseSuggestion('carbon storage');
    expect(page.search).toBe('carbon storage');
    page.data = null;
    expect(page.suggestions).toEqual([]);
    expect(page.suggestionKind('missing')).toBe('Término');
    expect(page.visibleEdges).toEqual([]);
    page.terms = null;
    expect(page.visibleVocabulary).toEqual([]);
  });
  it('rejects invalid similarity and avoids redundant requests', () => {
    service.map.calls.reset();
    for (const value of [null, NaN, -1, 101]) page.setSimilarity(value);
    expect(service.map).not.toHaveBeenCalled();
    expect(page.rangeError).toContain('similitud');
    page.setSimilarity(10);
    expect(service.map).not.toHaveBeenCalled();
    expect(page.rangeError).toBe('');
  });
  it('keeps the selected sorting when expanding and paginating documents', () => {
    page.select('topic-0');
    expect(page.effectiveDocumentSort).toBe('affinity');
    page.showDocuments(true);
    expect(service.documents.calls.mostRecent().args[7]).toBe('affinity');
    page.setDocumentSort('year_desc');
    page.page(20);
    expect(service.documents.calls.mostRecent().args[7]).toBe('year_desc');
    expect(page.documentLink('article').mapSort).toBe('year_desc');
    page.setDocumentSort('year_asc');
    expect(page.offset).toBe(0);
    expect(service.documents.calls.mostRecent().args[7]).toBe('year_asc');
    page.reset();
    expect(page.documentSort).toBe('affinity');
    expect(page.effectiveDocumentSort).toBe('year_desc');
  });
  it('loads real contracts and uses square root radius for proportional areas', () => {
    expect(page.state).toBe('ready');
    expect(page.radius(3)).toBe(20);
    expect(page.radius(0)).toBe(0);
    expect(page.coordinate('topic-0', 'x')).toBeCloseTo(208.8);
  });
  it('updates only the map when similarity changes within the same interval', () => {
    service.terms.calls.reset();
    service.documents.calls.reset();
    page.setSimilarity(55);
    expect(service.map).toHaveBeenCalledWith('', '', 0.55, 'release');
    expect(service.terms).not.toHaveBeenCalled();
    expect(service.documents).not.toHaveBeenCalled();
    expect(page.terms?.denominator).toBe(3);
    expect(page.documents?.total).toBe(25);
  });
  it('resets search, filters, pagination and disclosures together', () => {
    page.start = '2015';
    page.end = '2018';
    page.search = 'term';
    page.selected = 'topic-0';
    page.term = 'term';
    page.offset = 20;
    page.termLimit = 30;
    page.allDocuments = true;
    page.evidenceOpen = page.relationsOpen = false;
    page.similarityHelpOpen = true;
    page.reset();
    expect(page.start).toBe('');
    expect(page.end).toBe('');
    expect(page.selected).toBe('');
    expect(page.term).toBe('');
    expect(page.search).toBe('');
    expect(page.offset).toBe(0);
    expect(page.termLimit).toBe(10);
    expect(page.threshold).toBe(0.1);
    expect(page.similarityDraft).toBe(10);
    expect(page.evidenceOpen && page.relationsOpen).toBeTrue();
    expect(page.similarityHelpOpen).toBeFalse();
  });
  it('pins document pagination to applied filters and release', () => {
    page.start = '2020';
    page.reload();
    page.start = '2021';
    page.select('topic-0');
    expect(service.documents).toHaveBeenCalledWith(map, 'topic-0', '2020', '', 0, '', false, 'affinity');
    page.showDocuments(true);
    page.page(20);
    expect(page.offset).toBe(20);
    page.page(-20);
    expect(page.offset).toBe(0);
  });
  it('cancels obsolete document requests when filters change', () => {
    const pending = new Subject<{ total: number; items: [] }>();
    service.documents.and.callFake((_map, topic) =>
      topic ? pending : of({ total: 25, items: [] }),
    );
    page.select('topic-0');
    page.clearTopic();
    page.reload();
    pending.next({ total: 10, items: [] });
    expect(page.selected).toBe('');
    expect(page.documents?.total).toBe(25);
  });
  it('keeps term ranking separate from paginated and filtered articles', () => {
    page.select('topic-0');
    page.termLimit = 20;
    service.documents.and.returnValue(of({ total: 25, items: [], term: 'term' }));
    page.selectTerm('term');
    expect(page.termLimit).toBe(20);
    expect(page.terms?.items[0].share).toBeCloseTo(2 / 3);
    expect(service.terms).toHaveBeenCalledTimes(2);
    expect(service.documents).toHaveBeenCalledWith(map, 'topic-0', '', '', 0, 'term', false, 'affinity');
    page.showDocuments(true);
    page.page(20);
    expect(service.documents).toHaveBeenCalledWith(map, 'topic-0', '', '', 20, 'term', true, 'affinity');
    page.selectTerm('term');
    expect(page.term).toBe('');
    expect(page.offset).toBe(0);
    expect(page.allDocuments).toBeFalse();
    page.clearTopic();
    expect(service.terms).toHaveBeenCalledWith(map, '', '', '');
  });
  it('preserves the selected topic and term when the range is applied', () => {
    page.select('topic-0');
    page.selectTerm('term');
    page.start = '2020';
    page.reload();
    expect(page.selected).toBe('topic-0');
    expect(service.terms).toHaveBeenCalledWith(map, 'topic-0', '2020', '');
    expect(service.documents).toHaveBeenCalledWith(map, 'topic-0', '2020', '', 0, 'term', false, 'affinity');
  });
  it('does not label unfiltered articles as a term result when an old service ignores the term', () => {
    page.select('topic-0');
    page.selectTerm('term');
    expect(page.documentState).toBe('El servicio no confirmó el filtro por término');
    expect(page.documents).toBeNull();
  });
  it('loads preview documents when the term endpoint is unavailable', () => {
    service.terms.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    page.select('topic-0');
    expect(page.termState).toBe('unavailable');
    expect(page.documents?.total).toBe(25);
  });
  it('restores the publication, topic, term and page from the URL and handles history', () => {
    page.ngOnDestroy();
    const params = new BehaviorSubject(
      convertToParamMap({
        release: 'release',
        topic: 'topic-0',
        term: 'term',
        start: '2020',
        end: '2021',
        threshold: '0.6',
        order: 'all',
        offset: '40',
      }),
    );
    const route = {
      queryParamMap: params,
      snapshot: {
        get queryParamMap() {
          return params.value;
        },
      },
    } as unknown as ActivatedRoute;
    const router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    router.navigate.and.callFake((_commands, extras) => {
      params.next(convertToParamMap(extras?.queryParams as Params));
      return Promise.resolve(true);
    });
    service.documents.and.callFake((_map, _topic, _start, _end, _offset, term) =>
      of({ total: 25, items: [], term }),
    );
    page = new TopicMapPageComponent(service, route, router);
    page.ngOnInit();
    expect(service.map).toHaveBeenCalledWith('2020', '2021', 0.6, 'release');
    expect(page.studyQuery).toEqual({
      release: 'release',
      topic: 'topic-0',
      from: '2020',
      to: '2021',
      similarity: 0.6,
      term: 'term',
      order: 'all',
      sort: 'affinity',
      offset: 20,
    });
    expect(params.value.get('offset')).toBe('20');
    expect(service.documents).toHaveBeenCalledWith(
      map,
      'topic-0',
      '2020',
      '2021',
      20,
      'term',
      true, 'affinity',
    );
    page.page(20);
    expect(page.offset).toBe(20);
    params.next(convertToParamMap({ topic: 'topic-0', release: 'release' }));
    expect(page.studyQuery).toEqual({
      release: 'release',
      topic: 'topic-0',
      from: '',
      to: '',
      similarity: 0.1,
      term: null,
      order: null,
      sort: 'affinity',
      offset: null,
    });
    expect(service.documents).toHaveBeenCalledWith(map, 'topic-0', '', '', 0, '', false, 'affinity');
    params.next(convertToParamMap({ start: '2022', end: '2020' }));
    expect(page.state).toBe('invalid');
    expect(page.data).toBeNull();
    page.reset();
    expect(page.state).toBe('ready');
    expect(page.rangeError).toBe('');
    expect(page.selectedNode).toBeUndefined();
  });
  it('validates edited boundaries without invalidating the applied result', () => {
    for (const value of ['1899', '2101', '2020.5']) {
      page.start = value;
      page.reload();
      expect(page.rangeError).toContain('intervalo');
      expect(page.data).toBe(map);
    }
    page.start = '2020';
    page.end = '2019';
    page.reload();
    expect(page.rangeError).toContain('intervalo');
    page.end = '2021';
    for (const value of [null, Number.NaN, -0.01, 1.01]) {
      page.threshold = value as number;
      page.reload();
      expect(page.rangeError).toContain('similitud');
    }
    expect(service.map).toHaveBeenCalledTimes(1);
  });
  it('shows the same topic labels through graph numbers, search and edge selection', () => {
    const node = { ...map.nodes[0], terms: ['seventeencharactersplus'] };
    const edge = { source: node.topic_id, target: 'topic-1', weight: 0.5 };
    const another = { topic_id: 'topic-1', terms: [], count: 0, share: 0 };
    service.map.and.returnValue(of({ ...map, nodes: [another, node], edges: [edge] }));
    page.reload();
    page.search = ' SEVENTEEN ';
    expect(page.visibleNodes).toEqual([node]);
    page.search = 'no match';
    expect(page.visibleNodes).toEqual([]);
    expect(page.nodeCaption(node)).toBe('seventeencharactersplus');
    expect(page.nodeOrdinal(node)).toBe('1.º');
    expect(page.nodeOrdinal(another)).toBe('2.º');
    expect(page.nodeCaption(another)).toBe('topic-1');
    expect(page.nodeName(edge.target)).toBe(another.topic_id);
    expect(page.nodeName('unknown')).toBe('unknown');
    page.previewEdge = edge;
    page.previewNode = node;
    page.selectEdge(edge);
    expect(page.activeEdge).toBe(edge);
    expect(page.selectedNode).toBe(node);
    page.select(edge.target);
    expect(page.activeEdge).toBe(edge);
    page.clearPreview();
    expect(page.previewEdge).toBeUndefined();
    expect(page.previewNode).toBeUndefined();
    page.width = 420;
    expect(page.nodeCaption(node)).toBe('1.º');
    page.width = 320;
    expect(page.nodeCaption(node)).toBe('1.º');
    expect(page.coordinate(edge.target, 'y')).toBeCloseTo(159);
    page.data = null;
    expect(page.visibleNodes).toEqual([]);
    expect(page.nodeNumber(node)).toBe(0);
    expect(page.radius(0)).toBe(0);
    expect(page.coordinate(edge.target, 'x')).toBeGreaterThan(0);
  });
  it('resizes the graph and moves focus to the matching document context', () => {
    page.ngOnDestroy();
    const view = jasmine.createSpyObj<ChangeDetectorRef>('ChangeDetectorRef', ['detectChanges']);
    const observer = jasmine.createSpyObj<ResizeObserver>('ResizeObserver', [
      'observe',
      'disconnect',
    ]);
    let resize: ResizeObserverCallback = () => {};
    spyOn(window, 'ResizeObserver').and.callFake(function (callback) {
      resize = callback;
      return observer;
    });
    page = new TopicMapPageComponent(service, undefined, undefined, view);
    page.ngOnInit();
    const heading = document.createElement('h3');
    const focus = spyOn(heading, 'focus');
    page.documentHeading = new ElementRef(heading);
    page.associated = new ElementRef(heading);
    spyOn(window, 'requestAnimationFrame').and.callFake((cb) => {
      cb(0);
      return 1;
    });
    page.graph = new ElementRef(document.createElement('div'));
    const reportWidth = (width: number) =>
      resize([{ contentRect: { width } } as ResizeObserverEntry], observer);
    reportWidth(720);
    expect(view.detectChanges).not.toHaveBeenCalled();
    reportWidth(315);
    expect(page.width).toBe(315);
    expect(view.detectChanges).toHaveBeenCalledTimes(1);
    expect(page.compactGraph).toBeTrue();
    page.graph = undefined;
    expect(observer.disconnect).toHaveBeenCalled();
    page.select('topic-0', true);
    expect(focus).toHaveBeenCalled();
    focus.calls.reset();
    page.selectTerm('term', true);
    expect(focus).toHaveBeenCalled();
    service.terms.and.returnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    page.retryTerms();
    expect(page.terms).toBeNull();
    expect(page.termState).toBe('Servicio no disponible');
  });
  it('distinguishes unauthenticated, forbidden and empty responses', () => {
    service.map.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    page.reload();
    expect(page.state).toBe('Sesión requerida');
    service.map.and.returnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    page.reload();
    expect(page.state).toBe('Acceso denegado');
    service.map.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    page.reload();
    expect(page.state).toBe('Versión, tema o término no disponible');
    service.map.and.returnValue(of({ ...map, denominator: 0 }));
    page.reload();
    expect(page.state).toBe('empty');
  });
  it('reports document request errors and recovers to an empty page', () => {
    service.documents.and.returnValue(throwError(() => new HttpErrorResponse({ status: 422 })));
    page.select('topic-0');
    expect(page.documentState).toBe('Filtros o artefactos inválidos');
    expect(page.documents).toBeNull();
    service.documents.and.returnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    page.retryDocuments();
    expect(page.documentState).toBe('Servicio no disponible');
    service.documents.and.returnValue(of({ total: 0, items: [] }));
    page.retryDocuments();
    expect(page.documentState).toBe('empty');
    page.select('');
    expect(page.documents?.total).toBe(0);
  });
  it('rejects invalid year ranges and thresholds without calling the service', () => {
    service.map.calls.reset();
    page.start = '1800';
    page.reload();
    expect(page.rangeError).toContain('intervalo de años');
    page.start = '2021';
    page.end = '2020';
    page.reload();
    expect(page.rangeError).toContain('intervalo de años');
    page.start = page.end = '';
    page.threshold = 1.5;
    page.reload();
    expect(page.rangeError).toContain('similitud');
    page.threshold = null as unknown as number;
    page.reload();
    expect(page.rangeError).toContain('similitud');
    expect(service.map).not.toHaveBeenCalled();
    page.reset();
    expect(page.rangeError).toBe('');
    expect(page.threshold).toBe(0.1);
    expect(page.state).toBe('ready');
  });
  it('maps a 422 on the topic map to an invalid-filter message', () => {
    service.map.and.returnValue(throwError(() => new HttpErrorResponse({ status: 422 })));
    page.reload();
    expect(page.state).toBe('Filtros o artefactos inválidos');
    expect(page.data).toBeNull();
  });
  it('moves an out-of-range offset back to the last page', () => {
    page.select('topic-0');
    service.documents.calls.reset();
    page.documents = null;
    page.offset = 40;
    page.page(0);
    expect(page.offset).toBe(20);
    expect(service.documents.calls.mostRecent().args[4]).toBe(20);
    expect(page.documentState).toBe('ready');
  });
  it('does not page past the last document', () => {
    page.select('topic-0');
    page.page(20);
    page.page(20);
    expect(page.offset).toBe(20);
  });
  it('focuses the associated documents after selecting with focus', () => {
    const focus = jasmine.createSpy('focus');
    page.associated = {
      nativeElement: { focus, scrollIntoView: jasmine.createSpy('scroll') },
    } as never;
    spyOn(window, 'requestAnimationFrame').and.callFake((cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
    page.select('topic-0', true);
    expect(focus).toHaveBeenCalled();
  });
  it('shortens captions and resizes the graph on narrow screens', () => {
    const node = { topic_id: 'topic-0', count: 3, share: 1, terms: ['a-very-long-topic-term'] };
    expect(page.nodeCaption(node)).toBe('a-very-long-topic-term');
    page.width = 420;
    expect(page.height).toBe(318);
    expect(page.nodeCaption(node)).toBe('1.º');
    expect(page.nodeCaption({ ...node, terms: [] })).toBe('1.º');
    page.width = 300;
    expect(page.compactGraph).toBeTrue();
    expect(page.height).toBe(318);
    page.width = 720;
    expect(page.height).toBe(210);
  });
  it('names topics and falls back to the identifier when unknown', () => {
    expect(page.nodeName('topic-0')).toBe('term');
    expect(page.nodeName('missing')).toBe('missing');
    page.select('topic-0');
    expect(page.selectedNode?.topic_id).toBe('topic-0');
  });
  it('places nodes and sizes circles without data', () => {
    page.data = null;
    expect(page.coordinate('topic-0', 'y')).toBe(27);
    expect(page.radius(1)).toBeCloseTo(20);
  });
  it('tracks the graph width with a resize observer', () => {
    let callback: ResizeObserverCallback = () => undefined;
    const observe = jasmine.createSpy('observe');
    const disconnect = jasmine.createSpy('disconnect');
    const globals = window as unknown as { ResizeObserver: unknown };
    const original = globals.ResizeObserver;
    globals.ResizeObserver = function (cb: ResizeObserverCallback) {
      callback = cb;
      return { observe, disconnect };
    };
    page.graph = { nativeElement: document.createElement('div') } as never;
    globals.ResizeObserver = original;
    expect(observe).toHaveBeenCalled();
    const resize = (width: number) =>
      callback([{ contentRect: { width } } as ResizeObserverEntry], {} as ResizeObserver);
    resize(100);
    expect(page.width).toBe(240);
    resize(100);
    expect(page.width).toBe(240);
    resize(2000);
    expect(page.width).toBe(1200);
    page.graph = undefined;
    expect(disconnect).toHaveBeenCalled();
  });
});

describe('TopicMapPageComponent with router state', () => {
  const map = {
    release_id: 'release',
    model_id: 'model',
    denominator: 3,
    unassigned: 0,
    nodes: [{ topic_id: 'topic-0', count: 3, share: 1, terms: ['term'] }],
    edges: [],
    coverage: 'snapshot',
    space: 'cosine',
  };
  const params = (values: Record<string, string>) => convertToParamMap(values);

  it('restores filters, topic and offset from the URL and writes them back', () => {
    const service = jasmine.createSpyObj<TopicMapService>('TopicMapService', [
      'map',
      'terms',
      'documents',
    ]);
    service.map.and.returnValue(of(map));
    service.terms.and.returnValue(
      of({
        release_id: 'release',
        model_id: 'model',
        topic_id: 'topic-0',
        denominator: 3,
        items: [],
      }),
    );
    service.documents.and.returnValue(of({ total: 50, items: [] }));
    // Only the full article list pages in steps of 20, so the offset is restored with order=all.
    const query = new BehaviorSubject(
      params({
        start: '2019',
        end: '2021',
        threshold: '0.4',
        release: 'r1',
        topic: 'topic-0',
        order: 'all',
        offset: '20',
      }),
    );
    const route = {
      queryParamMap: query,
      snapshot: { queryParamMap: params({}) },
    } as unknown as ActivatedRoute;
    const router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    router.navigate.and.resolveTo(true);
    const page = new TopicMapPageComponent(service, route, router);
    page.ngOnInit();
    expect(service.map).toHaveBeenCalledWith('2019', '2021', 0.4, 'r1');
    expect(page.selected).toBe('topic-0');
    expect(page.offset).toBe(20);
    expect(service.terms).toHaveBeenCalledWith(map, 'topic-0', '2019', '2021');
    expect(service.documents).toHaveBeenCalledWith(map, 'topic-0', '2019', '2021', 20, '', true, 'affinity');
    expect(router.navigate).toHaveBeenCalled();
    const written = router.navigate.calls.mostRecent().args[1]?.queryParams;
    expect(written).toEqual(
      jasmine.objectContaining({ topic: 'topic-0', threshold: '0.4', order: 'all', offset: '20' }),
    );
    query.next(params({ topic: 'other', offset: 'x' }));
    expect(page.threshold).toBe(0.1);
    expect(page.selected).toBe('');
    page.ngOnDestroy();
  });
});

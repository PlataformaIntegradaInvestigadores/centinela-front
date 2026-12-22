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
  it('loads real contracts and uses square root radius for proportional areas', () => {
    expect(page.state).toBe('ready');
    expect(page.radius(3)).toBe(38);
    expect(page.radius(0)).toBe(0);
    expect(page.coordinate('topic-0', 'x')).toBe(590);
  });
  it('pins document pagination to applied filters and release', () => {
    page.start = '2020';
    page.reload();
    page.start = '2021';
    page.select('topic-0');
    expect(service.documents).toHaveBeenCalledWith(map, 'topic-0', '2020', '', 0, '', false);
    page.showDocuments(true);
    page.page(20);
    expect(page.offset).toBe(20);
    page.page(-20);
    expect(page.offset).toBe(0);
  });
  it('cancels obsolete document requests when filters change', () => {
    const pending = new Subject<{ total: number; items: [] }>();
    service.documents.and.returnValue(pending);
    page.select('topic-0');
    page.clearTopic();
    page.reload();
    pending.next({ total: 10, items: [] });
    expect(page.selected).toBe('');
    expect(page.documents).toBeNull();
  });
  it('keeps term ranking separate from paginated and filtered articles', () => {
    page.select('topic-0');
    page.toggleTerms();
    service.documents.and.returnValue(of({ total: 25, items: [], term: 'term' }));
    page.selectTerm('term');
    expect(page.expanded).toBeTrue();
    expect(page.terms?.items[0].share).toBeCloseTo(2 / 3);
    expect(service.terms).toHaveBeenCalledTimes(1);
    expect(service.documents).toHaveBeenCalledWith(map, 'topic-0', '', '', 0, 'term', false);
    page.showDocuments(true);
    page.page(20);
    expect(service.documents).toHaveBeenCalledWith(map, 'topic-0', '', '', 20, 'term', true);
    page.selectTerm('term');
    expect(page.term).toBe('');
    expect(page.offset).toBe(0);
    expect(page.allDocuments).toBeFalse();
    page.clearTopic();
    expect(page.terms).toBeNull();
  });
  it('preserves the selected topic and term when the range is applied', () => {
    page.select('topic-0');
    page.selectTerm('term');
    page.start = '2020';
    page.reload();
    expect(page.selected).toBe('topic-0');
    expect(service.terms).toHaveBeenCalledWith(map, 'topic-0', '2020', '');
    expect(service.documents).toHaveBeenCalledWith(map, 'topic-0', '2020', '', 0, 'term', false);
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
        terms: 'open',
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
    service.documents.and.returnValues(
      of({ total: 25, items: [], term: 'term' }),
      of({ total: 25, items: [], term: 'term' }),
      of({ total: 25, items: [] }),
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
      terms: 'open',
      order: 'all',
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
      true,
    );
    page.page(20);
    expect(page.offset).toBe(20);
    params.next(convertToParamMap({ topic: 'topic-0', release: 'release' }));
    expect(page.studyQuery).toEqual({
      release: 'release',
      topic: 'topic-0',
      from: '',
      to: '',
      similarity: 0.2,
      term: null,
      terms: null,
      order: null,
      offset: null,
    });
    expect(service.documents).toHaveBeenCalledWith(map, 'topic-0', '', '', 0, '', false);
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
    service.map.and.returnValue(of({ ...map, nodes: [node, another], edges: [edge] }));
    page.reload();
    page.search = ' SEVENTEEN ';
    expect(page.visibleNodes).toEqual([node]);
    page.search = 'no match';
    expect(page.visibleNodes).toEqual([]);
    expect(page.nodeCaption(node)).toMatch(/…$/);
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
    expect(page.nodeCaption(node)).toBe('seventeench…');
    page.width = 320;
    expect(page.nodeCaption(node)).toBe('1');
    expect(page.coordinate(edge.target, 'y')).toBeCloseTo(185);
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
    reportWidth(850);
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
    expect(page.documents).toBeNull();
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
    expect(page.threshold).toBe(0.2);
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
    page.associated = { nativeElement: { focus } } as never;
    spyOn(window, 'requestAnimationFrame').and.callFake((cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
    page.select('topic-0', true);
    expect(focus).toHaveBeenCalled();
  });
  it('shortens captions and resizes the graph on narrow screens', () => {
    const node = { topic_id: 'topic-0', count: 3, share: 1, terms: ['a-very-long-topic-term'] };
    expect(page.nodeCaption(node)).toBe('a-very-long-topic-t…');
    page.width = 420;
    expect(page.height).toBe(370);
    expect(page.compactGraph).toBeFalse();
    expect(page.nodeCaption(node)).toBe('a-very-long…');
    page.width = 400;
    expect(page.nodeCaption(node)).toBe('1');
    expect(page.nodeCaption({ ...node, terms: [] })).toBe('1');
    page.width = 300;
    expect(page.compactGraph).toBeTrue();
    expect(page.height).toBe(370);
    page.width = 720;
    expect(page.height).toBe(460);
  });
  it('names topics and falls back to the identifier when unknown', () => {
    expect(page.nodeName('topic-0')).toBe('term');
    expect(page.nodeName('missing')).toBe('missing');
    page.select('topic-0');
    expect(page.selectedNode?.topic_id).toBe('topic-0');
  });
  it('places nodes and sizes circles without data', () => {
    page.data = null;
    expect(page.coordinate('topic-0', 'y')).toBe(230);
    expect(page.radius(1)).toBeCloseTo(38);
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
    expect(page.width).toBe(720);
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
    expect(service.documents).toHaveBeenCalledWith(map, 'topic-0', '2019', '2021', 20, '', true);
    expect(router.navigate).toHaveBeenCalled();
    const written = router.navigate.calls.mostRecent().args[1]?.queryParams;
    expect(written).toEqual(
      jasmine.objectContaining({ topic: 'topic-0', threshold: '0.4', order: 'all', offset: '20' }),
    );
    query.next(params({ topic: 'other', offset: 'x' }));
    expect(page.threshold).toBe(0.2);
    expect(page.selected).toBe('');
    page.ngOnDestroy();
  });
});

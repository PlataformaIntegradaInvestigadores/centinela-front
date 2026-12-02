import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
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
    service = jasmine.createSpyObj('TopicMapService', ['map', 'documents']);
    service.map.and.returnValue(of(map));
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
    expect(service.documents).toHaveBeenCalledWith(map, 'topic-0', '2020', '', 0);
    page.page(20);
    expect(page.offset).toBe(20);
    page.page(-20);
    expect(page.offset).toBe(0);
  });
  it('cancels obsolete document requests when filters change', () => {
    const pending = new Subject<{ total: number; items: [] }>();
    service.documents.and.returnValue(pending);
    page.select('topic-0');
    page.reload();
    pending.next({ total: 10, items: [] });
    expect(page.selected).toBe('');
    expect(page.documents).toBeNull();
  });
  it('distinguishes unauthenticated, forbidden and empty responses', () => {
    service.map.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    page.reload();
    expect(page.state).toBe('Sesión requerida');
    service.map.and.returnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    page.reload();
    expect(page.state).toBe('Acceso denegado');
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
    page.select('topic-0');
    expect(page.documentState).toBe('Servicio no disponible');
    service.documents.and.returnValue(of({ total: 0, items: [] }));
    page.select('topic-0');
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
    page.width = 300;
    expect(page.height).toBe(370);
    expect(page.nodeCaption(node)).toBe('a-very-long…');
    expect(page.nodeCaption({ ...node, terms: [] })).toBe('topic-0');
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
    const service = jasmine.createSpyObj<TopicMapService>('TopicMapService', ['map', 'documents']);
    service.map.and.returnValue(of(map));
    service.documents.and.returnValue(of({ total: 50, items: [] }));
    const query = new BehaviorSubject(
      params({
        start: '2019',
        end: '2021',
        threshold: '0.4',
        release: 'r1',
        topic: 'topic-0',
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
    expect(service.documents).toHaveBeenCalledWith(map, 'topic-0', '2019', '2021', 20);
    expect(router.navigate).toHaveBeenCalled();
    const written = router.navigate.calls.mostRecent().args[1]?.queryParams;
    expect(written).toEqual(
      jasmine.objectContaining({ topic: 'topic-0', threshold: '0.4', offset: '20' }),
    );
    query.next(params({ topic: 'other', offset: 'x' }));
    expect(page.threshold).toBe(0.2);
    expect(page.selected).toBe('');
    page.ngOnDestroy();
  });
});

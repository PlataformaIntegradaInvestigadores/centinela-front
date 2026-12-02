import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { integerParam, topicLabel, ViewState } from './view-state';

describe('ViewState', () => {
  let router: jasmine.SpyObj<Router>;

  beforeEach(() => {
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    router.navigate.and.resolveTo(true);
  });

  it('reads the snapshot when the route has no query stream', () => {
    const route = {
      snapshot: { queryParamMap: convertToParamMap({ topic: 'a' }) },
    } as unknown as ActivatedRoute;
    const restore = jasmine.createSpy('restore');
    new ViewState(route, router).listen(restore);
    expect(restore).toHaveBeenCalledTimes(1);
    expect(restore.calls.mostRecent().args[0].get('topic')).toBe('a');
  });

  it('ignores the echo of its own navigation but restores external entries', () => {
    const query = new Subject<ReturnType<typeof convertToParamMap>>();
    const route = {
      queryParamMap: query,
      snapshot: { queryParamMap: convertToParamMap({}) },
    } as unknown as ActivatedRoute;
    const restore = jasmine.createSpy('restore');
    const state = new ViewState(route, router);
    state.listen(restore);

    state.write({ topic: 'a', offset: 20, empty: '', none: null, missing: undefined }, true);
    expect(router.navigate).toHaveBeenCalledWith([], {
      relativeTo: route,
      queryParams: { topic: 'a', offset: '20' },
      replaceUrl: true,
    });
    query.next(convertToParamMap({ offset: '20', topic: 'a' }));
    expect(restore).not.toHaveBeenCalled();

    query.next(convertToParamMap({ topic: 'b' }));
    expect(restore).toHaveBeenCalledTimes(1);
    state.destroy();
    query.next(convertToParamMap({ topic: 'c' }));
    expect(restore).toHaveBeenCalledTimes(1);
  });

  it('does not navigate when the URL already holds the same values', () => {
    const route = {
      snapshot: { queryParamMap: convertToParamMap({ topic: 'a' }) },
    } as unknown as ActivatedRoute;
    new ViewState(route, router).write({ topic: 'a' });
    expect(router.navigate).not.toHaveBeenCalled();
  });
});

describe('view-state helpers', () => {
  it('labels topics by their leading terms or identifier', () => {
    expect(topicLabel({ terms: ['a', 'b', 'c', 'd'], topic_id: 't' })).toBe('a · b · c');
    expect(topicLabel({ terms: ['a', 'b'], topic_id: 't' }, 1)).toBe('a');
    expect(topicLabel({ terms: [], topic_id: 't' })).toBe('t');
  });

  it('accepts only safe integers inside the range', () => {
    expect(integerParam('20', 0, 100)).toBe(20);
    expect(integerParam(null, 0, 100)).toBeNull();
    expect(integerParam('', 0, 100)).toBeNull();
    expect(integerParam('-1', 0, 100)).toBeNull();
    expect(integerParam('1.5', 0, 100)).toBeNull();
    expect(integerParam('101', 0, 100)).toBeNull();
    expect(integerParam('99999999999999999999', 0, Number.MAX_VALUE)).toBeNull();
  });
});

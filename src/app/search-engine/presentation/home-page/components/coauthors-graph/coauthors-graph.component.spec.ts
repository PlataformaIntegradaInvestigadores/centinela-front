import { TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { of, throwError } from 'rxjs';
import * as d3 from 'd3';
import { CoauthorsGraphComponent } from './coauthors-graph.component';
import { AuthorService } from '../../../../domain/services/author.service';
import {
  Author,
  AuthorNode,
  CoauthorInfo,
} from '../../../../../shared/interfaces/author.interface';

describe('CoauthorsGraphComponent', () => {
  let component: CoauthorsGraphComponent;
  let authorServiceSpy: jasmine.SpyObj<AuthorService>;

  const author: Author = {
    scopus_id: 1,
    initials: 'AB',
    first_name: 'Ana',
    last_name: 'Bar',
  } as Author;

  const makeNode = (over: Partial<AuthorNode> = {}): AuthorNode =>
    ({
      scopus_id: '2',
      initials: 'CD',
      first_name: 'Carl',
      last_name: 'Diaz',
      ...over,
    }) as AuthorNode;

  const coauthors: CoauthorInfo = {
    data: {
      nodes: [makeNode()],
      links: [{ source: '1', target: '2', collabStrength: 2 } as any],
    },
  };

  beforeEach(() => {
    authorServiceSpy = jasmine.createSpyObj('AuthorService', ['getCoauthorsById']);
    authorServiceSpy.getCoauthorsById.and.returnValue(of(coauthors));

    TestBed.configureTestingModule({
      declarations: [CoauthorsGraphComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: AuthorService, useValue: authorServiceSpy },
        { provide: DOCUMENT, useValue: document },
      ],
    });
    component = TestBed.createComponent(CoauthorsGraphComponent).componentInstance;
    component.author = author;
    // downloadEl (@ViewChild) never resolves without a rendered template; several methods
    // dereference it directly, so stub it with a "no graph svg yet" DOM fake — mirrors the
    // pattern established for MostRelevantAuthorsGraphComponent in batch 22.
    const dlEl = document.createElement('div');
    dlEl.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
    (component as any).downloadEl = { nativeElement: dlEl };
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('ngOnInit', () => {
    it('builds nodes/links, marks the graph shown, and expands the root node', () => {
      component.ngOnInit();
      expect(component.d3Nodes.length).toBe(2); // author + 1 coauthor
      expect(component.showGraph).toBeTrue();
      expect(component.loading).toBeFalse();
      expect(component.expandedNodeIds.has('1')).toBeTrue();
      const root = component.d3Nodes.find((n) => String(n.id) === '1');
      expect(root?.isExpanded).toBeTrue();
    });

    it('adds a synthetic root node when the author is absent from the API nodes', () => {
      component.ngOnInit();
      expect(component.apiNodes.some((n) => String(n.scopus_id) === '1')).toBeTrue();
    });

    it('does not duplicate the root node when the author is already present', () => {
      const withSelf: CoauthorInfo = {
        data: { nodes: [makeNode({ scopus_id: '1' }), makeNode({ scopus_id: '2' })], links: [] },
      };
      authorServiceSpy.getCoauthorsById.and.returnValue(of(withSelf));
      component.ngOnInit();
      expect(component.apiNodes.filter((n) => String(n.scopus_id) === '1').length).toBe(1);
    });

    it('flags no graph shown when there are zero coauthors', () => {
      authorServiceSpy.getCoauthorsById.and.returnValue(of({ data: { nodes: [], links: [] } }));
      component.ngOnInit();
      expect(component.showGraph).toBeFalse();
    });

    it('hides the graph and clears loading instead of hanging when coauthors is null', () => {
      // Regresion: search-bff-service degrada con gracia a coauthors: null
      // cuando esa seccion del profile falla upstream (ver author_profile_
      // usecase.py). Antes de este fix, leer .data de null tiraba un
      // TypeError sincrono dentro de next() que RxJS nunca enrutaba a
      // error(), dejando loading=true para siempre (spinner infinito en
      // /profile/:id/network).
      authorServiceSpy.getCoauthorsById.and.returnValue(of(null as unknown as CoauthorInfo));
      component.ngOnInit();
      expect(component.showGraph).toBeFalse();
      expect(component.loading).toBeFalse();
    });

    it('hides the graph and clears loading on failure', () => {
      authorServiceSpy.getCoauthorsById.and.returnValue(throwError(() => new Error('boom')));
      component.ngOnInit();
      expect(component.showGraph).toBeFalse();
      expect(component.loading).toBeFalse();
    });

    it('falls back to the last name only when the first name is missing', () => {
      authorServiceSpy.getCoauthorsById.and.returnValue(
        of({ data: { nodes: [makeNode({ first_name: '', last_name: 'Solo' })], links: [] } }),
      );
      component.ngOnInit();
      const node = component.d3Nodes.find((n) => String(n.id) === '2');
      expect((node as any).popover.content).toBe('Solo');
    });

    it('falls back to an empty string when both names are missing', () => {
      authorServiceSpy.getCoauthorsById.and.returnValue(
        of({ data: { nodes: [makeNode({ first_name: '', last_name: '' })], links: [] } }),
      );
      component.ngOnInit();
      const node = component.d3Nodes.find((n) => String(n.id) === '2');
      expect((node as any).popover.content).toBe('');
    });
  });

  it('toggleLegend flips the flag', () => {
    component.showLegend = true;
    component.toggleLegend();
    expect(component.showLegend).toBeFalse();
  });

  describe('showNotification', () => {
    it('sets message/type and auto-clears after the timer', (done) => {
      component.showNotification('hi', 'warning');
      expect(component.notificationMessage).toBe('hi');
      expect(component.notificationType).toBe('warning');
      setTimeout(() => {
        expect(component.notificationMessage).toBeNull();
        done();
      }, 3250);
    }, 4000);

    it('defaults to type "info"', () => {
      component.showNotification('hi');
      expect(component.notificationType).toBe('info');
    });

    it('clears a pending timer before starting a new one', () => {
      const clearSpy = spyOn(window, 'clearTimeout').and.callThrough();
      component.showNotification('first');
      component.showNotification('second');
      expect(clearSpy).toHaveBeenCalled();
    });
  });

  it('getIndexByScopusId finds a matching node index', () => {
    component.ngOnInit();
    // apiNodes order is [coauthor '2' from the API, synthetic root '1' pushed last], so
    // setupNodes() builds d3Nodes in that same order: '2' at index 0, '1' at index 1.
    expect(component.getIndexByScopusId('2')).toBe(0);
    expect(component.getIndexByScopusId('1')).toBe(1);
    expect(component.getIndexByScopusId('missing')).toBe(-1);
  });

  describe('selectNode / closePanel / toggleShowAllCollaborators', () => {
    beforeEach(() => component.ngOnInit());

    it('does nothing while a region is being selected', () => {
      component.selectingRegion = true;
      component.selectNode('2');
      expect(component.selectedNode).toBeNull();
    });

    it('does nothing for an unknown node id', () => {
      component.selectNode('missing');
      expect(component.selectedNode).toBeNull();
    });

    it('selects the node, computes sorted collaborators, and marks it selected', () => {
      // Select the root node ('1', the author) — its one collaborator is coauthor '2'.
      component.selectNode('1');
      expect(component.selectedNode?.author.scopus_id).toBe(1);
      expect(component.selectedNode?.collaborators.length).toBe(1);
      expect(component.selectedNode?.collaborators[0].id).toBe('2');
      expect(component.d3Nodes.find((n) => String(n.id) === '1')?.isSelected).toBeTrue();
    });

    it('resets showAllCollaborators unless preserveShowAll is set', () => {
      component.showAllCollaborators = true;
      component.selectNode('1', true);
      expect(component.showAllCollaborators).toBeTrue();

      component.showAllCollaborators = true;
      component.selectNode('1');
      expect(component.showAllCollaborators).toBeFalse();
    });

    it('closePanel clears selection and deselects nodes', () => {
      component.selectNode('1');
      component.closePanel();
      expect(component.selectedNode).toBeNull();
      expect(component.d3Nodes.every((n) => !n.isSelected)).toBeTrue();
    });

    it('toggleShowAllCollaborators flips the flag', () => {
      component.showAllCollaborators = false;
      component.toggleShowAllCollaborators();
      expect(component.showAllCollaborators).toBeTrue();
    });

    it('lists collaborators whose links are hidden by the link filter', () => {
      component.setLinkMode('direct');
      component.selectNode('2');
      expect(component.selectedNode?.collaborators.map((c) => c.id)).toEqual(['1']);
    });

    it('skips a link whose collaborator node cannot be found', () => {
      component.allLinks.push({ source: '1', target: 'ghost', collabStrength: 1 });
      component.selectNode('1');
      expect(component.selectedNode?.collaborators.length).toBe(1); // only the real link '1'-'2'
    });
  });

  describe('isNodeExpanded', () => {
    it('reflects whether the id is in expandedNodeIds', () => {
      component.expandedNodeIds.add('5');
      expect(component.isNodeExpanded('5')).toBeTrue();
      expect(component.isNodeExpanded('6')).toBeFalse();
    });
  });

  describe('onPanelExpandNetwork', () => {
    it('expands the selected node author', () => {
      component.ngOnInit();
      component.selectNode('2');
      spyOn(component, 'expandGraph');
      component.onPanelExpandNetwork();
      expect(component.expandGraph).toHaveBeenCalledWith('2');
    });

    it('does nothing without a selected node', () => {
      spyOn(component, 'expandGraph');
      component.onPanelExpandNetwork();
      expect(component.expandGraph).not.toHaveBeenCalled();
    });
  });

  describe('expandGraph', () => {
    beforeEach(() => component.ngOnInit());

    it('does nothing when already expanded or already expanding', () => {
      component.expandedNodeIds.add('2');
      component.expandGraph('2');
      expect(authorServiceSpy.getCoauthorsById).toHaveBeenCalledTimes(1); // only from ngOnInit

      component.expanding = true;
      component.expandGraph('new-id');
      expect(authorServiceSpy.getCoauthorsById).toHaveBeenCalledTimes(1);
    });

    it('adds new nodes/links and shows a success notification', () => {
      const expandResponse: CoauthorInfo = {
        data: {
          nodes: [makeNode({ scopus_id: '3' })],
          links: [{ source: '2', target: '3', collabStrength: 1 } as any],
        },
      };
      authorServiceSpy.getCoauthorsById.and.returnValue(of(expandResponse));

      component.expandGraph('2');

      expect(component.d3Nodes.some((n) => String(n.id) === '3')).toBeTrue();
      expect(component.notificationType).toBe('success');
      expect(component.expanding).toBeFalse();
      expect(component.expandedNodeIds.has('2')).toBeTrue();
    });

    it('shows a warning notification when no new coauthors are found', () => {
      authorServiceSpy.getCoauthorsById.and.returnValue(
        of({ data: { nodes: [], links: [] } } as CoauthorInfo),
      );
      component.expandGraph('2');
      expect(component.notificationType).toBe('warning');
    });

    it('skips a node already present and a link with an unknown endpoint', () => {
      const expandResponse: CoauthorInfo = {
        data: {
          nodes: [makeNode({ scopus_id: '2' })], // already exists
          links: [{ source: '2', target: 'ghost', collabStrength: 1 } as any],
        },
      };
      authorServiceSpy.getCoauthorsById.and.returnValue(of(expandResponse));
      component.expandGraph('2');
      expect(component.notificationType).toBe('warning');
    });

    it('skips a duplicate link (either direction) between two existing nodes', () => {
      const expandResponse: CoauthorInfo = {
        data: {
          nodes: [makeNode({ scopus_id: '3' })],
          links: [
            { source: '1', target: '2', collabStrength: 9 } as any, // duplicate of ngOnInit's link
          ],
        },
      };
      authorServiceSpy.getCoauthorsById.and.returnValue(of(expandResponse));
      const linksBefore = component.d3Links.length;
      component.expandGraph('2');
      expect(component.d3Links.length).toBe(linksBefore);
    });

    it('re-selects the currently selected node after expanding, preserving showAllCollaborators', () => {
      component.selectNode('2');
      authorServiceSpy.getCoauthorsById.and.returnValue(
        of({ data: { nodes: [], links: [] } } as CoauthorInfo),
      );
      const selectSpy = spyOn(component, 'selectNode').and.callThrough();
      component.expandGraph('2');
      expect(selectSpy).toHaveBeenCalledWith('2', true);
    });

    it('reverts expanded state and shows an error notification on failure', () => {
      spyOn(console, 'error');
      authorServiceSpy.getCoauthorsById.and.returnValue(throwError(() => new Error('boom')));
      component.expandGraph('2');
      expect(component.expanding).toBeFalse();
      expect(component.expandedNodeIds.has('2')).toBeFalse();
      expect(component.notificationType).toBe('error');
    });

    it('defaults the new level via the fallback parent level when the parent node is unknown', () => {
      const expandResponse: CoauthorInfo = {
        data: { nodes: [makeNode({ scopus_id: '9' })], links: [] },
      };
      authorServiceSpy.getCoauthorsById.and.returnValue(of(expandResponse));
      expect(() => component.expandGraph('unknown-parent')).not.toThrow();
      const newNode = component.d3Nodes.find((n) => String(n.id) === '9');
      expect(newNode?.level).toBe(2); // (parentNode?.level ?? 1) + 1, with no parent found
    });

    it('skips a link whose source node is unknown', () => {
      const expandResponse: CoauthorInfo = {
        data: {
          nodes: [makeNode({ scopus_id: '3' })],
          links: [{ source: 'ghost', target: '3', collabStrength: 1 } as any],
        },
      };
      authorServiceSpy.getCoauthorsById.and.returnValue(of(expandResponse));
      const linksBefore = component.d3Links.length;
      component.expandGraph('2');
      expect(component.d3Links.length).toBe(linksBefore);
    });

    it('skips a duplicate link stored in the reverse direction', () => {
      const expandResponse: CoauthorInfo = {
        data: {
          nodes: [makeNode({ scopus_id: '3' })],
          links: [{ source: '2', target: '1', collabStrength: 9 } as any], // reverse of ngOnInit's 1->2 link
        },
      };
      authorServiceSpy.getCoauthorsById.and.returnValue(of(expandResponse));
      const linksBefore = component.d3Links.length;
      component.expandGraph('2');
      expect(component.d3Links.length).toBe(linksBefore);
    });

    it('pluralizes the notification when more than one coauthor is discovered', () => {
      const expandResponse: CoauthorInfo = {
        data: {
          nodes: [makeNode({ scopus_id: '3' }), makeNode({ scopus_id: '4' })],
          links: [],
        },
      };
      authorServiceSpy.getCoauthorsById.and.returnValue(of(expandResponse));
      component.expandGraph('2');
      expect(component.notificationMessage).toContain('2 new coauthors');
    });
  });

  describe('downloadDataUrl', () => {
    it('creates a temporary link, clicks it, and removes it', () => {
      const appendSpy = spyOn(document.body, 'appendChild').and.callThrough();
      const removeSpy = spyOn(document.body, 'removeChild').and.callThrough();
      component.downloadDataUrl('data:image/png;base64,x', 'graph.png');
      expect(appendSpy).toHaveBeenCalled();
      expect(removeSpy).toHaveBeenCalled();
    });
  });

  describe('region selection', () => {
    it('toggleRegionSelect flips state and clears region data', () => {
      component.regionStart = { x: 1, y: 1 };
      component.regionRect = { x: 1, y: 1, w: 5, h: 5 };
      component.toggleRegionSelect();
      expect(component.selectingRegion).toBeTrue();
      expect(component.regionStart).toBeNull();
      expect(component.regionRect).toBeNull();
    });

    it('onRegionMouseDown starts a zero-size rect at the click point', () => {
      const el = { getBoundingClientRect: () => ({ left: 10, top: 20 }) };
      component.onRegionMouseDown({ currentTarget: el, clientX: 30, clientY: 50 } as any);
      expect(component.regionStart).toEqual({ x: 20, y: 30 });
      expect(component.regionRect).toEqual({ x: 20, y: 30, w: 0, h: 0 });
    });

    it('onRegionMouseMove grows the rect from the start point', () => {
      const el = { getBoundingClientRect: () => ({ left: 0, top: 0 }) };
      component.onRegionMouseDown({ currentTarget: el, clientX: 10, clientY: 10 } as any);
      component.onRegionMouseMove({ currentTarget: el, clientX: 40, clientY: 60 } as any);
      expect(component.regionRect).toEqual({ x: 10, y: 10, w: 30, h: 50 });
    });

    it('onRegionMouseMove does nothing without a start point', () => {
      component.regionStart = null;
      const el = { getBoundingClientRect: () => ({ left: 0, top: 0 }) };
      component.onRegionMouseMove({ currentTarget: el, clientX: 40, clientY: 60 } as any);
      expect(component.regionRect).toBeNull();
    });

    it('onRegionMouseUp clears state without exporting a too-small region', () => {
      component.regionRect = { x: 0, y: 0, w: 2, h: 2 };
      component.selectingRegion = true;
      component.onRegionMouseUp();
      expect(component.selectingRegion).toBeTrue();
      expect(component.regionStart).toBeNull();
      expect(component.regionRect).toBeNull();
    });

    it('onRegionMouseUp exits selection mode for a large-enough region (export is a no-op without a graph svg)', () => {
      component.regionRect = { x: 0, y: 0, w: 20, h: 20 };
      component.selectingRegion = true;
      component.onRegionMouseUp();
      expect(component.selectingRegion).toBeFalse();
    });
  });

  describe('zoom controls without a bound graph element', () => {
    // onDownloadGraph is intentionally not exercised here: unlike zoomIn/zoomOut/resetZoom
    // (which all early-return via getSvgAndZoom's null checks), it unconditionally schedules
    // a real htmlToImage.toPng() call after a 450ms setTimeout regardless of downloadEl state,
    // which would reject asynchronously against whatever unrelated test happens to be running
    // by then — confirmed via a real "Unhandled promise rejection" polluting later tests.
    it('zoomIn/zoomOut/resetZoom are safe no-ops when there is no graph SVG', () => {
      expect(() => component.zoomIn()).not.toThrow();
      expect(() => component.zoomOut()).not.toThrow();
      expect(() => component.resetZoom()).not.toThrow();
    });

    it('are also safe no-ops when downloadEl itself is unset', () => {
      (component as any).downloadEl = undefined;
      expect(() => component.zoomIn()).not.toThrow();
      expect(() => component.zoomOut()).not.toThrow();
    });
  });

  describe('zoom controls with a bound graph SVG', () => {
    it('call the d3 zoom behaviour when a graph svg with __zoomBehavior is present', () => {
      const graphEl = document.createElement('graph');
      const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as any;
      svgEl.setAttribute('width', '800');
      svgEl.setAttribute('height', '600');
      svgEl.__zoomBehavior = d3.zoom();
      graphEl.appendChild(svgEl);
      const dlEl = document.createElement('div');
      dlEl.appendChild(graphEl);
      (component as any).downloadEl = { nativeElement: dlEl };

      expect(() => component.zoomIn()).not.toThrow();
      expect(() => component.zoomOut()).not.toThrow();
    });
  });

  describe('expandGraph with a bound GraphComponent', () => {
    const graphComponentStub = () => ({
      refreshView: jasmine.createSpy('refreshView'),
      graph: {
        initNodes: jasmine.createSpy('initNodes'),
        initLinks: jasmine.createSpy('initLinks'),
        simulation: {
          alpha: jasmine
            .createSpy('alpha')
            .and.returnValue({ restart: jasmine.createSpy('restart') }),
        },
      },
      onResize: jasmine.createSpy('onResize'),
    });

    it('re-initialises the simulation after adding new nodes', () => {
      (component as any).graphComponent = graphComponentStub();
      component.ngOnInit();
      component.selectNode('2');
      authorServiceSpy.getCoauthorsById.and.returnValue(
        of({
          data: {
            nodes: [makeNode({ scopus_id: '3' })],
            links: [],
          },
        } as any),
      );

      component.expandGraph('2');

      expect((component as any).graphComponent.graph.initNodes).toHaveBeenCalled();
      expect((component as any).graphComponent.graph.initLinks).toHaveBeenCalled();
      expect((component as any).graphComponent.graph.simulation.alpha).toHaveBeenCalledWith(0.3);
      expect((component as any).graphComponent.onResize).toHaveBeenCalled();
    });

    it('refreshView is invoked when selecting a node while a graph is bound', () => {
      const stub = graphComponentStub();
      (component as any).graphComponent = stub;
      component.ngOnInit();
      stub.refreshView.calls.reset();
      component.selectNode('1');
      expect(stub.refreshView).toHaveBeenCalled();
    });
  });

  describe('size-aware layout', () => {
    const net = (size: number, complete: boolean): CoauthorInfo => {
      const ids = Array.from({ length: size - 1 }, (_, i) => String(i + 2));
      const all = ['1', ...ids];
      const links: any[] = [];
      for (let i = 0; i < all.length; i++)
        for (let j = i + 1; j < all.length; j++)
          if (complete || i === 0)
            links.push({ source: all[i], target: all[j], collabStrength: 1 });
      return { data: { nodes: ids.map((id) => makeNode({ scopus_id: id })), links } };
    };
    const load = (info: CoauthorInfo) => {
      authorServiceSpy.getCoauthorsById.and.returnValue(of(info));
      component.ngOnInit();
    };

    it('shows every node label and every link in a small network', () => {
      load(net(5, true));
      expect(component.scale).toBe('small');
      expect(component.linkMode).toBe('all');
      expect(component.d3Links.length).toBe(10);
      expect(component.d3Nodes.every((n) => n.showLabel)).toBeTrue();
    });

    it('shrinks nodes, labels everyone on the rings and filters links in a large dense network', () => {
      load(net(100, true));
      expect(component.scale).toBe('large');
      expect(component.linkMode).toBe('top');
      expect(component.allLinks.length).toBe(4950);
      expect(component.d3Links.length).toBeLessThan(400);
      expect(component.d3Nodes.filter((n) => n.showLabel).length).toBe(100);
      expect(component.d3Nodes.every((n) => n.r >= 22 && n.r <= 40)).toBeTrue();
      expect(component.d3Nodes.find((n) => String(n.id) === '1')?.degree).toBe(99);
    });

    it('keeps the mode the user picked when an expansion changes the network', () => {
      load(net(100, true));
      component.setLinkMode('direct');
      expect(component.d3Links.length).toBe(99);
      authorServiceSpy.getCoauthorsById.and.returnValue(
        of({
          data: {
            nodes: [makeNode({ scopus_id: '500' })],
            links: [{ source: '2', target: '500', collabStrength: 1 }],
          },
        } as any),
      );
      component.expandGraph('2');
      expect(component.linkMode).toBe('direct');
    });

    it('moves to the large scale when expanding a small network past 60 nodes', () => {
      load(net(9, false));
      expect(component.scale).toBe('small');
      const extra = Array.from({ length: 61 }, (_, i) => String(1000 + i));
      authorServiceSpy.getCoauthorsById.and.returnValue(
        of({
          data: {
            nodes: extra.map((id) => makeNode({ scopus_id: id })),
            links: extra.map((id) => ({ source: '2', target: id, collabStrength: 1 })),
          },
        } as any),
      );
      component.expandGraph('2');
      expect(component.d3Nodes.length).toBe(70);
      expect(component.scale).toBe('large');
      expect(component.linkMode).toBe('top');
    });

    it('shows and highlights every link of the selected author, even in direct mode', () => {
      load(net(20, true));
      component.setLinkMode('direct');
      component.selectNode('5');
      const touching = component.d3Links.filter(
        (l: any) => String(l.source) === '5' || String(l.target) === '5',
      );
      expect(touching.length).toBe(19);
      expect(touching.every((l) => l.color === '#2563eb')).toBeTrue();
    });

    it('draws labelled nodes last so other circles do not cover their names', () => {
      load(net(100, true));
      const tail = component.d3Nodes.slice(-16);
      expect(tail.every((n) => n.showLabel)).toBeTrue();
    });

    it('keeps the labelled authors stable when an expansion adds a node', () => {
      load(net(100, true));
      const before = new Set(component.d3Nodes.filter((n) => n.showLabel).map((n) => String(n.id)));
      authorServiceSpy.getCoauthorsById.and.returnValue(
        of({
          data: {
            nodes: [makeNode({ scopus_id: '500' })],
            links: [{ source: '50', target: '500', collabStrength: 1 }],
          },
        } as any),
      );
      component.expandGraph('50');
      const after = component.d3Nodes.filter((n) => n.showLabel).map((n) => String(n.id));
      expect(after.filter((id) => before.has(id)).length).toBeGreaterThanOrEqual(14);
    });

    it('loads a 12k-link network without quadratic dedupe', () => {
      const t0 = performance.now();
      load(net(160, true));
      expect(component.allLinks.length).toBe(12720);
      expect(performance.now() - t0).toBeLessThan(1000);
    });

    it('reuses link objects and skips re-initialising links when only the selection changes', () => {
      const initLinks = jasmine.createSpy('initLinks');
      (component as any).graphComponent = {
        refreshView: () => undefined,
        graph: { initLinks, setForces: () => undefined },
      };
      load(net(5, true));
      const before = [...component.d3Links];
      initLinks.calls.reset();
      component.selectNode('3');
      expect(component.d3Links.every((l, i) => l === before[i])).toBeTrue();
      expect(initLinks).not.toHaveBeenCalled();
      expect(component.d3Links.some((l) => l.color === '#2563eb')).toBeTrue();
    });

    it('places every coauthor on a ring without overlapping', () => {
      load(net(100, true));
      const root = component.d3Nodes.find((n) => String(n.id) === '1')!;
      const others = component.d3Nodes.filter((n) => n !== root);
      expect(root.anchor).toBeUndefined();
      expect(others.every((n) => !!n.anchor)).toBeTrue();
      let min = Infinity;
      for (let i = 0; i < others.length; i++)
        for (let j = i + 1; j < others.length; j++)
          min = Math.min(
            min,
            Math.hypot(
              others[i].anchor!.x - others[j].anchor!.x,
              others[i].anchor!.y - others[j].anchor!.y,
            ),
          );
      expect(min).toBeGreaterThanOrEqual(2 * 28 + 4 - 1e-6);
    });

    it('bends links between coauthors through the central author', () => {
      load(net(5, true));
      const root = component.d3Nodes.find((n) => String(n.id) === '1');
      const touchesRoot = (l: any) => String(l.source) === '1' || String(l.target) === '1';
      expect(component.d3Links.filter(touchesRoot).every((l) => !l.curveVia)).toBeTrue();
      expect(
        component.d3Links.filter((l) => !touchesRoot(l)).every((l) => l.curveVia === root),
      ).toBeTrue();
    });

    it('puts authors found by expanding on an outer ring', () => {
      load(net(5, true));
      authorServiceSpy.getCoauthorsById.and.returnValue(
        of({
          data: {
            nodes: [makeNode({ scopus_id: '500' })],
            links: [{ source: '2', target: '500', collabStrength: 1 }],
          },
        } as any),
      );
      component.expandGraph('2');
      const r = (id: string) => {
        const a = component.d3Nodes.find((n) => String(n.id) === id)!.anchor!;
        return Math.hypot(a.x, a.y);
      };
      expect(r('500')).toBeGreaterThan(r('2'));
    });

    it('draws the link from an expanded author to its parent straight, not through the centre', () => {
      load(net(5, true));
      authorServiceSpy.getCoauthorsById.and.returnValue(
        of({
          data: {
            nodes: [makeNode({ scopus_id: '500' })],
            links: [{ source: '2', target: '500', collabStrength: 1 }],
          },
        } as any),
      );
      component.expandGraph('2');
      const toChild = component.d3Links.find(
        (l: any) => String(l.source) === '500' || String(l.target) === '500',
      )!;
      expect(toChild.curveVia).toBeUndefined();
    });

    it('uses readable names that keep surname particles', () => {
      load({
        data: { nodes: [makeNode({ first_name: 'Youszef', last_name: 'da Silva' })], links: [] },
      });
      expect(component.d3Nodes.find((n) => String(n.id) === '2')?.label).toBe('Youszef da Silva');
    });
  });

  describe('readability helpers', () => {
    it('draws every name inside its circle, fitted to two rows', () => {
      component.ngOnInit();
      expect(component.d3Nodes.every((n) => !n.labelBelow && !!n.labelLines?.length)).toBeTrue();
      const coauthor = component.d3Nodes.find((n) => String(n.id) === '2')!;
      expect(coauthor.labelLines).toEqual(['Carl', 'Diaz']);
    });

    it('fits the graph to the view shortly after the layout changes', () => {
      jasmine.clock().install();
      try {
        const fit = spyOn(component as any, 'fitGraphToView');
        component.ngOnInit();
        expect(fit).not.toHaveBeenCalled();
        jasmine.clock().tick(1000);
        expect(fit).toHaveBeenCalledTimes(1);
      } finally {
        jasmine.clock().uninstall();
      }
    });
  });
});

import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  Optional,
  ViewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { integerParam, termLabel, topicLabel, ViewState } from './view-state';
import { Subject, of } from 'rxjs';
import { catchError, switchMap, takeUntil } from 'rxjs/operators';
import {
  TopicDocuments,
  TopicMap,
  TopicMapService,
  TopicNode,
  TopicTerms,
} from '../../domain/services/topic-map.service';

@Component({
  selector: 'app-topic-map-page',
  templateUrl: './topic-map-page.component.html',
  styleUrls: ['./topic-map-page.component.css'],
})
export class TopicMapPageComponent implements OnInit, OnDestroy {
  data: TopicMap | null = null;
  documents: TopicDocuments | null = null;
  terms: TopicTerms | null = null;
  termState = '';
  term = '';
  allDocuments = false;
  expanded = false;
  search = '';
  previewNode?: TopicNode;
  previewEdge?: TopicMap['edges'][number];
  activeEdge?: TopicMap['edges'][number];
  private readonly termRequests = new Subject<void>();
  start = '';
  end = '';
  threshold = 0.2;
  selected = '';
  offset = 0;
  state = 'loading';
  documentState = '';
  appliedStart = '';
  appliedEnd = '';
  private readonly refresh = new Subject<void>();
  private readonly selection = new Subject<void>();
  private readonly destroyed = new Subject<void>();
  readonly label = topicLabel;
  readonly termLabel = termLabel;
  appliedThreshold = 0.2;
  rangeError = '';
  width = 720;
  release?: string;
  private restoreTopic = '';
  private restoreOffset = 0;
  private restoreTerm = '';
  private restoreAll = false;
  private restoreExpanded = false;
  private observer?: ResizeObserver;
  private location?: ViewState;
  @ViewChild('graph') set graph(el: ElementRef<HTMLElement> | undefined) {
    this.observer?.disconnect();
    if (!el || typeof ResizeObserver === 'undefined') return;
    this.observer = new ResizeObserver(([entry]) => {
      const width = Math.max(240, Math.min(720, Math.floor(entry.contentRect.width)));
      if (width === this.width) return;
      this.width = width;
      this.view?.detectChanges();
    });
    this.observer.observe(el.nativeElement);
  }
  @ViewChild('associated') associated?: ElementRef<HTMLElement>;
  @ViewChild('documentHeading') documentHeading?: ElementRef<HTMLElement>;
  constructor(
    private readonly service: TopicMapService,
    @Optional() route?: ActivatedRoute,
    @Optional() router?: Router,
    private readonly view?: ChangeDetectorRef,
  ) {
    if (route && router) this.location = new ViewState(route, router);
  }
  ngOnInit() {
    this.refresh
      .pipe(
        switchMap(() => {
          this.state = 'loading';
          this.documentState = '';
          this.data = null;
          this.selected = '';
          this.clearPreview();
          this.activeEdge = undefined;
          this.documents = null;
          this.termRequests.next();
          this.selection.next();
          this.appliedStart = this.start;
          this.appliedEnd = this.end;
          this.appliedThreshold = this.threshold;
          return this.service.map(this.start, this.end, this.threshold, this.release).pipe(
            catchError((e) => {
              this.state = this.error(e);
              return of(null);
            }),
          );
        }),
        takeUntil(this.destroyed),
      )
      .subscribe((data) => {
        this.data = data;
        if (data) {
          this.state = data.denominator ? 'ready' : 'empty';
          this.release = data.release_id;
          if (data.nodes.some((t) => t.topic_id === this.restoreTopic)) {
            this.selected = this.restoreTopic;
            this.term = this.restoreTerm;
            this.allDocuments = this.restoreAll;
            this.expanded = this.restoreExpanded;
            this.offset = this.restoreOffset;
            this.termRequests.next();
            this.selection.next();
          } else {
            this.term = '';
            this.allDocuments = this.expanded = false;
            this.offset = 0;
          }
          this.restoreTopic = '';
          this.restoreOffset = 0;
          this.sync(true);
        }
      });
    this.termRequests
      .pipe(
        switchMap(() => {
          this.terms = null;
          this.termState = '';
          if (!this.data || !this.selected) return of(null);
          this.termState = 'loading';
          return this.service
            .terms(this.data, this.selected, this.appliedStart, this.appliedEnd)
            .pipe(
              catchError((e: HttpErrorResponse) => {
                this.termState = e.status === 404 ? 'unavailable' : this.error(e);
                return of(null);
              }),
            );
        }),
        takeUntil(this.destroyed),
      )
      .subscribe((terms) => {
        this.terms = terms;
        if (terms) this.termState = 'ready';
      });
    this.selection
      .pipe(
        switchMap(() => {
          this.documents = null;
          if (!this.data || !this.selected) return of(null);
          this.documentState = 'loading';
          return this.service
            .documents(
              this.data,
              this.selected,
              this.appliedStart,
              this.appliedEnd,
              this.offset,
              this.term,
              this.allDocuments,
            )
            .pipe(
              catchError((e) => {
                this.documentState = this.error(e);
                return of(null);
              }),
            );
        }),
        takeUntil(this.destroyed),
      )
      .subscribe((d) => {
        if (d && this.term && d.term !== this.term) {
          this.documentState = 'El servicio no confirmó el filtro por término';
          return;
        }
        this.documents = d;
        if (d) {
          if (this.offset > 0 && this.offset >= d.total) {
            this.offset = Math.max(0, Math.floor((d.total - 1) / this.pageSize) * this.pageSize);
            this.sync(true);
            this.selection.next();
            return;
          }
          this.documentState = d.total ? 'ready' : 'empty';
        }
      });
    if (this.location)
      this.location.listen((p) => {
        this.start = p.get('start') || '';
        this.end = p.get('end') || '';
        this.threshold = p.has('threshold') ? Number(p.get('threshold')) : 0.2;
        this.release = p.get('release') || undefined;
        this.restoreTopic = p.get('topic') || '';
        this.restoreTerm = (p.get('term') || '').slice(0, 80);
        this.restoreAll = p.get('order') === 'all';
        this.restoreExpanded = p.get('terms') === 'open';
        const offset = integerParam(p.get('offset'), 0, 1000000) || 0;
        this.restoreOffset = this.restoreAll ? Math.floor(offset / 20) * 20 : 0;
        this.load();
      });
    else this.load();
  }
  get studyQuery() {
    return {
      release: this.release,
      topic: this.selected,
      from: this.appliedStart,
      to: this.appliedEnd,
      similarity: this.appliedThreshold,
      term: this.term || null,
      order: this.allDocuments ? 'all' : null,
      terms: this.expanded ? 'open' : null,
      offset: this.offset || null,
    };
  }
  private sync(replace = false): void {
    this.location?.write(
      {
        release: this.release,
        topic: this.selected,
        start: this.appliedStart,
        end: this.appliedEnd,
        threshold: this.appliedThreshold === 0.2 ? null : this.appliedThreshold,
        offset: this.offset || null,
        term: this.term,
        order: this.allDocuments ? 'all' : null,
        terms: this.expanded ? 'open' : null,
      },
      replace,
    );
  }
  reset(): void {
    this.start = this.end = '';
    this.threshold = 0.2;
    this.selected = this.term = '';
    this.allDocuments = this.expanded = false;
    this.reload();
  }
  reload(): void {
    if (!this.validFilters()) return;
    this.restoreTopic = this.selected;
    this.restoreTerm = this.term;
    this.restoreAll = this.allDocuments;
    this.restoreExpanded = this.expanded;
    this.restoreOffset = this.offset = 0;
    this.appliedStart = this.start;
    this.appliedEnd = this.end;
    this.appliedThreshold = this.threshold;
    this.sync();
    this.load();
  }
  private validFilters(): boolean {
    const years = [this.start, this.end].filter((v) => v !== '' && v != null).map(Number);
    this.rangeError =
      years.some((v) => !Number.isInteger(v) || v < 1900 || v > 2100) ||
      (this.start && this.end && Number(this.start) > Number(this.end))
        ? 'Introduce un intervalo de años válido, entre 1900 y 2100.'
        : this.threshold === null ||
            !Number.isFinite(this.threshold) ||
            this.threshold < 0 ||
            this.threshold > 1
          ? 'Introduce una similitud de 0 a 1.'
          : '';
    return !this.rangeError;
  }
  private load(): void {
    if (!this.validFilters()) {
      this.data = null;
      this.state = 'invalid';
      return;
    }
    this.refresh.next();
  }
  select(topic: string, focus = false) {
    if (topic !== this.selected) {
      if (this.activeEdge?.source !== topic && this.activeEdge?.target !== topic)
        this.activeEdge = undefined;
      this.selected = topic;
      this.term = '';
      this.offset = 0;
      this.allDocuments = false;
      this.expanded = false;
      this.sync();
      this.termRequests.next();
      this.selection.next();
    }
    if (focus) this.focusEvidence();
  }
  focusEvidence() {
    requestAnimationFrame(() => this.associated?.nativeElement.focus());
  }
  clearTopic() {
    this.activeEdge = undefined;
    this.select('');
  }
  selectEdge(edge: TopicMap['edges'][number]) {
    this.activeEdge = edge;
    this.select(edge.source);
  }
  toggleTerms() {
    this.expanded = !this.expanded;
    this.sync();
  }
  selectTerm(term: string, jump = false) {
    this.term = this.term === term ? '' : term;
    this.offset = 0;
    this.allDocuments = false;
    this.sync();
    this.selection.next();
    if (jump) this.documentHeading?.nativeElement.focus();
  }
  showDocuments(all: boolean) {
    this.documentHeading?.nativeElement.focus();
    this.allDocuments = all;
    this.offset = 0;
    this.sync();
    this.selection.next();
  }
  retryTerms() {
    this.termRequests.next();
  }
  retryDocuments() {
    this.selection.next();
  }
  clearPreview() {
    this.previewNode = this.previewEdge = undefined;
  }
  get visibleNodes(): TopicNode[] {
    const query = this.search.trim().toLocaleLowerCase();
    return (this.data?.nodes || []).filter(
      (node) =>
        !query ||
        [this.label(node), ...node.terms.map(termLabel)].some((value) =>
          value.toLocaleLowerCase().includes(query),
        ),
    );
  }
  get pageSize(): number {
    return this.allDocuments ? 20 : 5;
  }
  page(delta: number) {
    const next = Math.max(0, this.offset + delta);
    if (this.documents && next >= this.documents.total && next > 0) return;
    this.offset = next;
    this.documentHeading?.nativeElement.focus();
    this.sync();
    this.selection.next();
  }
  coordinate(id: string, axis: 'x' | 'y') {
    const index = this.data?.nodes.findIndex((n) => n.topic_id === id) || 0;
    const angle = (2 * Math.PI * index) / (this.data?.nodes.length || 1);
    return axis === 'x'
      ? this.width / 2 + (this.width / 2 - Math.min(130, this.width * 0.205)) * Math.cos(angle)
      : this.height / 2 + (this.height / 2 - 65) * Math.sin(angle);
  }
  get height(): number {
    return this.width < 450 ? 370 : 460;
  }
  get selectedNode() {
    return this.data?.nodes.find((n) => n.topic_id === this.selected);
  }
  get compactGraph(): boolean {
    return this.width < 415;
  }
  nodeNumber(node: TopicNode): number {
    return (this.data?.nodes.indexOf(node) ?? -1) + 1;
  }
  nodeCaption(node: TopicNode): string {
    if (this.compactGraph) return String(this.nodeNumber(node));
    const caption = this.label(node, 1);
    const limit = this.width < 450 ? 11 : 19;
    return caption.length > limit ? caption.slice(0, limit) + '…' : caption;
  }
  nodeName(id: string): string {
    const n = this.data?.nodes.find((t) => t.topic_id === id);
    return n ? this.label(n, 2) : id;
  }
  radius(count: number) {
    return (
      Math.min(38, this.width * 0.065) *
      Math.sqrt(count / Math.max(1, ...(this.data?.nodes.map((n) => n.count) || [])))
    );
  }
  private error(e: HttpErrorResponse) {
    return e.status === 401
      ? 'Sesión requerida'
      : e.status === 403
        ? 'Acceso denegado'
        : e.status === 422
          ? 'Filtros o artefactos inválidos'
          : e.status === 404
            ? 'Versión, tema o término no disponible'
            : 'Servicio no disponible';
  }
  ngOnDestroy() {
    this.location?.destroy();
    this.observer?.disconnect();
    this.destroyed.next();
    this.destroyed.complete();
    this.refresh.complete();
    this.selection.complete();
    this.termRequests.complete();
  }
}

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
import { catchError, map, switchMap, takeUntil } from 'rxjs/operators';
import {
  DocumentSort,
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
  documentSort: DocumentSort = 'affinity';
  evidenceOpen = true;
  relationsOpen = true;
  similarityHelpOpen = false;
  search = '';
  termLimit = 10;
  previewNode?: TopicNode;
  previewEdge?: TopicMap['edges'][number];
  activeEdge?: TopicMap['edges'][number];
  private readonly termRequests = new Subject<void>();
  start = '';
  end = '';
  readonly defaultThreshold = 0.1;
  threshold = this.defaultThreshold;
  similarityDraft: number | null = 10;
  availableYears: number[] = [];
  selected = '';
  offset = 0;
  state = 'loading';
  documentState = '';
  appliedStart = '';
  appliedEnd = '';
  private readonly refresh = new Subject<boolean>();
  private readonly selection = new Subject<void>();
  private readonly destroyed = new Subject<void>();
  readonly label = topicLabel;
  readonly termLabel = termLabel;
  appliedThreshold = this.defaultThreshold;
  rangeError = '';
  width = 720;
  release?: string;
  private restoreTopic = '';
  private restoreOffset = 0;
  private restoreTerm = '';
  private restoreAll = false;
  private observer?: ResizeObserver;
  private location?: ViewState;
  @ViewChild('graph') set graph(el: ElementRef<HTMLElement> | undefined) {
    this.observer?.disconnect();
    if (!el || typeof ResizeObserver === 'undefined') return;
    this.observer = new ResizeObserver(([entry]) => {
      const width = Math.max(240, Math.min(1200, Math.floor(entry.contentRect.width)));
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
        switchMap((keepEvidence) => {
          this.state = 'loading';
          this.clearPreview();
          this.activeEdge = undefined;
          this.appliedStart = this.start;
          this.appliedEnd = this.end;
          this.appliedThreshold = this.threshold;
          return this.service.map(this.start, this.end, this.threshold, this.release).pipe(
            catchError((e) => {
              this.state = this.error(e);
              return of(null);
            }),
            map((data) => ({ data, keepEvidence })),
          );
        }),
        takeUntil(this.destroyed),
      )
      .subscribe(({ data, keepEvidence }) => {
        this.data = data;
        if (data) {
          data.nodes = [...data.nodes].sort(
            (a, b) => b.count - a.count || this.compareIds(a.topic_id, b.topic_id),
          );
          data.edges = [...data.edges].sort(
            (a, b) =>
              b.weight - a.weight ||
              this.compareIds(a.source, b.source) ||
              this.compareIds(a.target, b.target),
          );
          this.state = data.denominator ? 'ready' : 'empty';
          this.release = data.release_id;
          this.availableYears = data.available_years || [];
          this.selected = data.nodes.some((t) => t.topic_id === this.restoreTopic)
            ? this.restoreTopic
            : '';
          this.term = this.restoreTerm;
          this.allDocuments = this.restoreAll;
          this.offset = this.restoreOffset;
          if (!keepEvidence) {
            this.termRequests.next();
            this.selection.next();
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
          this.termLimit = 10;
          this.termState = '';
          if (!this.data) return of(null);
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
          if (!this.data) return of(null);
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
              this.effectiveDocumentSort,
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
        this.threshold = p.has('threshold') ? Number(p.get('threshold')) : this.defaultThreshold;
        this.release = p.get('release') || undefined;
        this.similarityDraft = Math.round(this.threshold * 10000) / 100;
        this.restoreTopic = p.get('topic') || '';
        this.restoreTerm = (p.get('term') || '').slice(0, 80);
        const offset = integerParam(p.get('offset'), 0, 1000000) || 0;
        const sorting = p.get('sort');
        this.documentSort =
          sorting === 'year_desc' || sorting === 'year_asc' ? sorting : 'affinity';
        this.restoreAll = p.get('order') === 'all' || (!p.has('order') && offset > 0);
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
      sort: this.documentSort,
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
        threshold: this.appliedThreshold === this.defaultThreshold ? null : this.appliedThreshold,
        offset: this.offset || null,
        term: this.term,
        order: this.allDocuments ? 'all' : null,
        sort: this.documentSort,
      },
      replace,
    );
  }
  reset(): void {
    this.start = this.end = '';
    this.threshold = this.defaultThreshold;
    this.similarityDraft = this.defaultThreshold * 100;
    this.search = '';
    this.selected = this.term = '';
    this.allDocuments = false;
    this.documentSort = 'affinity';
    this.termLimit = 10;
    this.evidenceOpen = this.relationsOpen = true;
    this.similarityHelpOpen = false;
    this.reload();
  }
  setSimilarity(value: number | null): void {
    if (value === null || !Number.isFinite(value) || value < 0 || value > 100) {
      this.similarityDraft = Math.round(this.threshold * 10000) / 100;
      this.rangeError = 'Introduce una similitud entre 0 % y 100 %.';
      return;
    }
    this.rangeError = '';
    if (value === Math.round(this.threshold * 10000) / 100) return;
    this.threshold = value / 100;
    const keepEvidence =
      !!this.data &&
      String(this.data.start_year ?? '') === this.start &&
      String(this.data.end_year ?? '') === this.end;
    this.reload(keepEvidence);
  }
  reload(keepEvidence = false): void {
    if (!this.validFilters()) return;
    this.restoreTopic = this.selected;
    this.restoreTerm = this.term;
    this.restoreAll = this.allDocuments;
    if (!keepEvidence) this.offset = 0;
    this.restoreOffset = this.offset;
    this.appliedStart = this.start;
    this.appliedEnd = this.end;
    this.appliedThreshold = this.threshold;
    this.sync();
    this.load(keepEvidence);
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
          ? 'Introduce una similitud entre 0 % y 100 %.'
          : '';
    return !this.rangeError;
  }
  private load(keepEvidence = false): void {
    if (!this.validFilters()) {
      this.data = null;
      this.state = 'invalid';
      return;
    }
    this.refresh.next(keepEvidence);
  }
  select(topic: string, focus = false) {
    this.evidenceOpen = true;
    this.relationsOpen = true;
    if (topic !== this.selected) {
      if (this.activeEdge?.source !== topic && this.activeEdge?.target !== topic)
        this.activeEdge = undefined;
      this.selected = topic;
      this.term = '';
      this.offset = 0;
      this.allDocuments = false;
      this.sync();
      this.termRequests.next();
      this.selection.next();
    }
    if (focus) this.focusEvidence();
  }
  focusEvidence() {
    requestAnimationFrame(() => {
      const heading = this.associated?.nativeElement;
      if (!heading) return;
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'center' });
    });
  }
  clearTopic() {
    this.activeEdge = undefined;
    this.search = '';
    this.select('');
  }
  selectEdge(edge: TopicMap['edges'][number]) {
    this.activeEdge = edge;
    this.select(edge.source);
  }
  selectTerm(term: string, jump = false) {
    this.term = this.term === term ? '' : term;
    this.offset = 0;
    this.allDocuments = false;
    this.sync();
    this.selection.next();
    if (jump) this.documentHeading?.nativeElement.focus();
  }
  get effectiveDocumentSort(): DocumentSort {
    return !this.selected && this.documentSort === 'affinity' ? 'year_desc' : this.documentSort;
  }
  setDocumentSort(value: DocumentSort) {
    if (!['affinity', 'year_desc', 'year_asc'].includes(value)) return;
    this.documentSort = value;
    this.offset = 0;
    this.sync();
    this.selection.next();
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
  get visibleEdges() {
    return (this.data?.edges || []).filter(
      (edge) => !this.selected || edge.source === this.selected || edge.target === this.selected,
    );
  }

  get visibleVocabulary() {
    return (this.terms?.items || []).filter((item) => item.article_count > 0);
  }

  get displayedTerms() {
    return this.visibleVocabulary.slice(0, this.termLimit);
  }

  private normalizeSearch(text: string): string {
    return text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  private vocabulary(node: TopicNode): string[] {
    return [this.label(node), ...(node.search_terms || node.terms).map(termLabel)];
  }

  chooseSuggestion(option: string): void {
    this.search = option;
    const topic = this.data?.nodes.find(
      (node) => this.normalizeSearch(this.label(node)) === this.normalizeSearch(option),
    );
    if (topic) this.select(topic.topic_id, true);
  }
  suggestionKind(option: string): string {
    return this.data?.nodes.some((node) => this.label(node) === option) ? 'Tema' : 'Término';
  }
  get suggestions(): string[] {
    const query = this.normalizeSearch(this.search);
    if (query.length < 2 || query.length > 80) return [];
    const candidates = new Set((this.data?.nodes || []).flatMap((node) => this.vocabulary(node)));
    return [...candidates]
      .map((value) => {
        const target = this.normalizeSearch(value);
        const candidates = query.includes(' ') ? [target] : [target, ...target.split(/\s+/)];
        const score = target.includes(query)
          ? 0
          : Math.min(...candidates.map((word) => this.editDistance(query, word)));
        return { value, score };
      })
      .filter((item) => item.score <= (query.length >= 5 ? 2 : query.length >= 3 ? 1 : 0))
      .sort((a, b) => a.score - b.score || a.value.localeCompare(b.value))
      .slice(0, 8)
      .map((item) => item.value);
  }

  private editDistance(query: string, value: string): number {
    let row = Array.from({ length: query.length + 1 }, (_, index) => index);
    for (const [index, character] of Array.from(value).entries()) {
      const next = [index + 1];
      for (let position = 1; position <= query.length; position++) {
        next[position] = Math.min(
          next[position - 1] + 1,
          row[position] + 1,
          row[position - 1] + Number(character !== query[position - 1]),
        );
      }
      row = next;
    }
    return row[query.length];
  }

  matchingVocabulary(node: TopicNode): string | undefined {
    const query = this.normalizeSearch(this.search);
    return query
      ? this.vocabulary(node).find((value) => this.normalizeSearch(value).includes(query))
      : undefined;
  }

  get visibleNodes(): TopicNode[] {
    return (this.data?.nodes || []).filter(
      (node) => !this.search.trim() || this.matchingVocabulary(node),
    );
  }

  documentLink(article: string) {
    return {
      article,
      release: this.release,
      mapTopic: this.selected || 'all',
      mapTerm: this.term || null,
      mapStart: this.appliedStart || null,
      mapEnd: this.appliedEnd || null,
      mapThreshold: this.appliedThreshold,
      mapOffset: this.offset || null,
      mapOrder: this.allDocuments ? 'all' : null,
      mapSort: this.documentSort,
    };
  }

  get pageSize(): number {
    return !this.selected || this.allDocuments ? 20 : 5;
  }
  page(delta: number) {
    const next = Math.max(0, this.offset + delta);
    if (this.documents && next >= this.documents.total && next > 0) return;
    this.offset = next;
    this.documentHeading?.nativeElement.focus();
    this.sync();
    this.selection.next();
  }
  private compareIds(a: string, b: string): number {
    return a.localeCompare(b, undefined, { numeric: true });
  }
  coordinate(id: string, axis: 'x' | 'y') {
    const index = this.data?.nodes.findIndex((node) => node.topic_id === id) ?? 0;
    if (!this.compactGraph) {
      const rows = this.desktopRows;
      return axis === 'x'
        ? this.width * (index < rows ? 0.29 : 0.71)
        : 27 + ((index % rows) * (this.height - 54)) / Math.max(1, rows - 1);
    }
    const angle = (2 * Math.PI * index) / (this.data?.nodes.length || 1);
    return axis === 'x'
      ? this.width / 2 + (this.width / 2 - 28) * Math.cos(angle)
      : this.height / 2 + (this.height / 2 - 28) * Math.sin(angle);
  }
  private get desktopRows(): number {
    return Math.max(1, Math.ceil((this.data?.nodes.length || 0) / 2));
  }
  get height(): number {
    return this.compactGraph ? 318 : Math.max(210, 44 * this.desktopRows + 10);
  }
  labelSide(node: TopicNode): -1 | 1 {
    return this.nodeNumber(node) <= this.desktopRows ? -1 : 1;
  }
  edgePath(edge: TopicMap['edges'][number]): string {
    const sx = this.coordinate(edge.source, 'x');
    const sy = this.coordinate(edge.source, 'y');
    const tx = this.coordinate(edge.target, 'x');
    const ty = this.coordinate(edge.target, 'y');
    if (this.compactGraph || sx !== tx) return `M ${sx} ${sy} L ${tx} ${ty}`;
    const bend = Math.min(145, 30 + Math.abs(ty - sy) * 0.35);
    const cx = sx + (sx < this.width / 2 ? bend : -bend);
    return `M ${sx} ${sy} C ${cx} ${sy}, ${cx} ${ty}, ${tx} ${ty}`;
  }
  get selectedNode() {
    return this.data?.nodes.find((n) => n.topic_id === this.selected);
  }
  get compactGraph(): boolean {
    return this.width < 650;
  }
  nodeNumber(node: TopicNode): number {
    return (this.data?.nodes.findIndex((item) => item.topic_id === node.topic_id) ?? -1) + 1;
  }
  nodeOrdinal(node: TopicNode): string {
    return this.nodeNumber(node) + '.º';
  }
  nodeCaption(node: TopicNode): string {
    if (this.compactGraph) return this.nodeOrdinal(node);
    const caption = this.label(node, 2);
    const limit = Math.max(16, Math.floor((this.width * 0.29 - 46) / 7));
    return caption.length > limit ? caption.slice(0, limit - 1) + '…' : caption;
  }
  nodeName(id: string): string {
    const n = this.data?.nodes.find((t) => t.topic_id === id);
    return n ? this.label(n, 2) : id;
  }
  radius(count: number) {
    return (
      (this.compactGraph ? 18 : 20) *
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

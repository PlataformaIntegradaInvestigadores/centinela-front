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
import { integerParam, topicLabel, ViewState } from './view-state';
import { Subject, of } from 'rxjs';
import { catchError, switchMap, takeUntil } from 'rxjs/operators';
import {
  TopicDocuments,
  TopicMap,
  TopicMapService,
  TopicNode,
} from '../../domain/services/topic-map.service';

@Component({
  selector: 'app-topic-map-page',
  templateUrl: './topic-map-page.component.html',
})
export class TopicMapPageComponent implements OnInit, OnDestroy {
  data: TopicMap | null = null;
  documents: TopicDocuments | null = null;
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
  appliedThreshold = 0.2;
  rangeError = '';
  width = 720;
  release?: string;
  private restoreTopic = '';
  private restoreOffset = 0;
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
          this.documents = null;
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
            this.offset = this.restoreOffset;
            this.selection.next();
          }
          this.restoreTopic = '';
          this.restoreOffset = 0;
          this.sync(true);
        }
      });
    this.selection
      .pipe(
        switchMap(() => {
          this.documents = null;
          if (!this.data || !this.selected) return of(null);
          this.documentState = 'loading';
          return this.service
            .documents(this.data, this.selected, this.appliedStart, this.appliedEnd, this.offset)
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
        this.documents = d;
        if (d) {
          if (d.total > 0 && this.offset >= d.total) {
            this.offset = Math.floor((d.total - 1) / 20) * 20;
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
        this.restoreOffset = integerParam(p.get('offset'), 0, 1000000) || 0;
        this.load();
      });
    else this.load();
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
      },
      replace,
    );
  }
  reset(): void {
    this.start = this.end = '';
    this.threshold = 0.2;
    this.reload();
  }
  reload(): void {
    if (!this.validFilters()) return;
    this.restoreTopic = '';
    this.restoreOffset = 0;
    this.offset = 0;
    this.selected = '';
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
    this.selected = topic;
    this.offset = 0;
    this.sync();
    this.selection.next();
    if (focus) requestAnimationFrame(() => this.associated?.nativeElement.focus());
  }
  page(delta: number) {
    const next = Math.max(0, this.offset + delta);
    if (this.documents && next >= this.documents.total && next > 0) return;
    this.offset = next;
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
  nodeCaption(node: TopicNode): string {
    const caption = node.terms[0] || node.topic_id;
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
          : 'Servicio no disponible';
  }
  ngOnDestroy() {
    this.location?.destroy();
    this.observer?.disconnect();
    this.destroyed.next();
    this.destroyed.complete();
    this.refresh.complete();
    this.selection.complete();
  }
}

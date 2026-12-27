import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, forkJoin, of, timer } from 'rxjs';
import { catchError, switchMap, takeUntil, tap } from 'rxjs/operators';
import { ActivatedRoute, Router } from '@angular/router';
import { integerParam, ViewState } from './view-state';
import { CorpusService } from '../../domain/services/corpus.service';
import {
  ArticleDetail,
  ArticlePage,
  CorpusQuery,
  CorpusSummary,
  DescriptorPage,
} from '../../domain/entities/corpus';

@Component({
  selector: 'app-corpus-page',
  templateUrl: './corpus-page.component.html',
  styleUrls: ['./corpus-page.component.css'],
})
export class CorpusPageComponent implements OnInit, OnDestroy {
  state: 'loading' | 'ready' | 'empty' | 'error' = 'loading';
  detailState: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
  error = '';
  detailError = '';
  summary: CorpusSummary | null = null;
  page: ArticlePage | null = null;
  descriptors: DescriptorPage | null = null;
  detail: ArticleDetail | null = null;
  year = '';
  abstract = 'all';
  author = '';
  descriptor = '';
  query: CorpusQuery = { limit: 20, offset: 0 };
  release?: string;
  private readonly requests = new Subject<{ query: CorpusQuery; release?: string }>();
  private readonly selections = new Subject<string | null>();
  private readonly destroyed = new Subject<void>();

  @ViewChild('detailTitle') detailTitle?: ElementRef<HTMLElement>;
  @ViewChild('resultsTitle') resultsTitle?: ElementRef<HTMLElement>;
  private trigger?: HTMLElement;
  selectedId = '';
  authorLabel = '';
  accessStatus = 0;
  size = 20;
  options: Record<'author' | 'descriptor', { label: string; value: string }[]> = {
    author: [],
    descriptor: [],
  };
  lookupMessage = { author: '', descriptor: '' };
  private readonly lookups = { author: new Subject<string>(), descriptor: new Subject<string>() };
  private location = new ViewState(this.route, this.router);
  constructor(
    private readonly service: CorpusService,
    private route: ActivatedRoute,
    private router: Router,
  ) {}

  ngOnInit(): void {
    this.requests
      .pipe(
        tap(() => {
          this.state = 'loading';
          this.error = '';
          this.page = null;
          this.summary = null;
          this.descriptors = null;
          this.clearDetail();
          this.lookups.author.next('');
          this.lookups.descriptor.next('');
        }),
        switchMap(({ query, release }) =>
          this.service.summary(release).pipe(
            switchMap((summary) => {
              const pinned = release ?? summary.release_id;
              return forkJoin({
                summary: of(summary),
                release: of(pinned),
                page: this.service.articles(query, pinned),
                descriptors: this.service.descriptors(pinned),
              });
            }),
            catchError((error: HttpErrorResponse) => {
              this.accessStatus = error.status;
              this.error = this.message(error);
              return of(null);
            }),
          ),
        ),
        takeUntil(this.destroyed),
      )
      .subscribe((result) => {
        if (result === null) {
          this.state = 'error';
          return;
        }
        const pin = !this.release && !!result.release;
        this.release = result.release;
        this.summary = result.summary;
        this.page = result.page;
        this.descriptors = result.descriptors;
        this.state = result.page.items.length ? 'ready' : 'empty';
        if (result.page.total && this.query.offset >= result.page.total) {
          this.query = {
            ...this.query,
            offset: Math.floor((result.page.total - 1) / this.query.limit) * this.query.limit,
          };
          this.sync(true);
          this.reload();
        } else {
          if (pin) this.sync(true);
          if (this.selectedId) this.showDetail(this.selectedId);
        }
      });
    this.selections
      .pipe(
        switchMap((id) =>
          id === null
            ? of(null)
            : this.service.article(id, this.release).pipe(
                catchError(() => {
                  this.detailError = 'No se pudo consultar el documento. Vuelve a intentarlo.';
                  this.detailState = 'error';
                  return of(null);
                }),
              ),
        ),
        takeUntil(this.destroyed),
      )
      .subscribe((detail) => {
        this.detail = detail;
        if (detail !== null) this.detailState = 'ready';
      });
    for (const kind of ['author', 'descriptor'] as const) {
      this.lookups[kind]
        .pipe(
          switchMap((value) => {
            this.options[kind] = [];
            this.lookupMessage[kind] = '';
            if (value.trim().length < 2) return of([]);
            return timer(220).pipe(
              switchMap(() => this.service.suggestions(kind, value.trim(), this.release)),
              catchError(() => {
                this.lookupMessage[kind] =
                  'Sugerencias no disponibles. Puedes introducir el valor exacto.';
                return of([]);
              }),
            );
          }),
          takeUntil(this.destroyed),
        )
        .subscribe((rows) => {
          this.options[kind] = rows;
        });
    }
    this.location.listen((p) => {
      this.release = p.get('release') || undefined;
      this.year = p.get('year') || '';
      this.abstract = p.get('summary') || 'all';
      this.author = p.get('author') || '';
      this.authorLabel = p.get('name') || this.author;
      this.descriptor = p.get('descriptor') || '';
      this.size = [10, 20, 50].includes(Number(p.get('size'))) ? Number(p.get('size')) : 20;
      this.query = this.filters(integerParam(p.get('offset'), 0, 1000000) || 0);
      this.selectedId = p.get('article') || '';
      this.reload();
    });
  }

  lookup(kind: 'author' | 'descriptor', value: string): void {
    if (kind === 'author') {
      this.author = '';
      this.authorLabel = value;
    }
    this.lookups[kind].next(value);
  }
  choose(kind: 'author' | 'descriptor', option: { label: string; value: string }): void {
    if (kind === 'author') {
      this.author = option.value;
      this.authorLabel = option.label;
    } else this.descriptor = option.value;
    this.lookups[kind].next('');
  }

  get years(): string[] {
    return this.summary ? Object.keys(this.summary.diagnostics.articles_by_year).sort() : [];
  }

  message(error: HttpErrorResponse): string {
    if (error.status === 503)
      return 'El servicio analítico no está disponible o no tiene una instantánea configurada.';
    if (error.status === 404)
      return 'Esta publicación del corpus no está disponible. Puedes abrir la publicación actual.';
    if (error.status === 409)
      return 'No se pudo verificar el corpus de esta publicación. Consulta otra versión o solicita revisión.';
    if (error.status === 401) return 'Inicia sesión en Centinela para consultar los documentos.';
    if (error.status === 403)
      return 'Tu sesión carece de permiso de lectura. Solicita acceso al responsable del módulo.';
    return 'No se pudo consultar el corpus. Comprueba la conexión y vuelve a intentarlo.';
  }

  private filters(offset: number): CorpusQuery {
    const query: CorpusQuery = { limit: this.size, offset };
    if (this.year) query.year = Number(this.year);
    if (this.abstract !== 'all') query.has_abstract = this.abstract === 'present';
    if (this.author.trim()) query.author = this.author.trim();
    if (this.descriptor.trim()) query.descriptor = this.descriptor.trim();
    return query;
  }
  applyFilters(): void {
    if (this.authorLabel && !this.author) {
      if (/^\d+$/.test(this.authorLabel.trim())) this.author = this.authorLabel.trim();
      else {
        this.lookupMessage.author =
          'Selecciona el autor de las sugerencias o introduce su identificador.';
        return;
      }
    }
    this.lookups.author.next('');
    this.lookups.descriptor.next('');
    this.query = this.filters(0);
    this.selectedId = '';
    this.sync();
    this.reload();
  }
  reset(): void {
    this.year = this.author = this.authorLabel = this.descriptor = '';
    this.abstract = 'all';
    this.size = 20;
    this.applyFilters();
  }
  get returnToMap() {
    const params = this.route.snapshot.queryParamMap;
    return params.get('mapTopic')
      ? {
          release: this.release,
          topic: params.get('mapTopic'),
          term: params.get('mapTerm'),
          start: params.get('mapStart'),
          end: params.get('mapEnd'),
          threshold: params.get('mapThreshold'),
          offset: params.get('mapOffset'),
          order: params.get('mapOrder'),
          sort: params.get('mapSort'),
          terms: params.get('mapTerms'),
        }
      : null;
  }

  private sync(replace = false): void {
    const q = this.query;
    this.location.write(
      {
        ...Object.fromEntries(
          [
            'mapTopic',
            'mapTerm',
            'mapStart',
            'mapEnd',
            'mapThreshold',
            'mapOffset',
            'mapOrder',
            'mapSort',
            'mapTerms',
          ].map((key) => [key, this.route.snapshot.queryParamMap.get(key)]),
        ),
        release: this.release,
        year: q.year,
        summary: q.has_abstract === undefined ? null : q.has_abstract ? 'present' : 'missing',
        author: q.author,
        name: q.author ? this.authorLabel : null,
        descriptor: q.descriptor,
        size: q.limit === 20 ? null : q.limit,
        offset: q.offset || null,
        article: this.selectedId,
      },
      replace,
    );
  }

  move(direction: number): void {
    if (this.state === 'loading' || this.page === null) return;
    const offset = this.query.offset + direction * this.query.limit;
    if (offset < 0 || offset >= this.page.total) return;
    this.query = { ...this.query, offset };
    this.selectedId = '';
    this.sync();
    this.reload();
  }

  reload(): void {
    this.requests.next({ query: { ...this.query }, release: this.release });
  }

  openCurrent(): void {
    this.release = undefined;
    this.selectedId = '';
    this.query = { ...this.query, offset: 0 };
    this.sync();
    this.reload();
  }

  select(identifier: string, trigger?: HTMLElement): void {
    this.trigger = trigger;
    this.selectedId = identifier;
    this.sync();
    this.showDetail(identifier);
    requestAnimationFrame(() => this.detailTitle?.nativeElement.focus());
  }
  private showDetail(identifier: string): void {
    this.detail = null;
    this.detailError = '';
    this.detailState = 'loading';
    this.selections.next(identifier);
  }

  closeDetail(): void {
    this.selectedId = '';
    this.sync();
    this.clearDetail();
    if (this.trigger?.isConnected) this.trigger.focus();
    else this.resultsTitle?.nativeElement.focus();
  }
  private clearDetail(): void {
    this.detail = null;
    this.detailError = '';
    this.detailState = 'idle';
    this.selections.next(null);
  }

  ngOnDestroy(): void {
    this.location.destroy();
    this.destroyed.next();
    this.destroyed.complete();
  }
}

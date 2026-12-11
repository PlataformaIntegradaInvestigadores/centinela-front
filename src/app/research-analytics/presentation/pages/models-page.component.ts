import { Component, OnDestroy, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { ViewState, integerParam } from './view-state';
import { Subject, of } from 'rxjs';
import { catchError, switchMap, takeUntil, tap } from 'rxjs/operators';
import { ModelPage, ModelSummary, ModelsService } from '../../domain/services/models.service';

@Component({
  selector: 'app-models-page',
  templateUrl: './models-page.component.html',
})
export class ModelsPageComponent implements OnInit, OnDestroy {
  page: ModelPage | null = null;
  detail: ModelSummary | null = null;
  state: 'loading' | 'ready' | 'error' = 'loading';
  detailState: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
  error = '';
  detailError = '';
  offset = 0;
  release?: string;
  private readonly pages = new Subject<number>();
  private readonly selections = new Subject<string | null>();
  private readonly destroyed = new Subject<void>();
  private selected = '';
  private location = new ViewState(this.route, this.router);
  constructor(
    private readonly service: ModelsService,
    private route: ActivatedRoute,
    private router: Router,
  ) {}
  ngOnInit(): void {
    this.pages
      .pipe(
        tap(() => {
          this.state = 'loading';
          this.error = '';
          this.page = null;
          this.selections.next(null);
        }),
        switchMap((offset) =>
          (this.release ? this.service.list(offset, this.release) : this.service.list(offset)).pipe(
            catchError((e: HttpErrorResponse) => {
              this.error = this.message(e);
              return of(null);
            }),
          ),
        ),
        takeUntil(this.destroyed),
      )
      .subscribe((page) => {
        this.page = page;
        this.state = page ? 'ready' : 'error';
        this.release = page?.release_id || this.release;
        if (page && this.selected) this.selections.next(this.selected);
      });
    this.selections
      .pipe(
        tap((id) => {
          this.detail = null;
          this.detailError = '';
          this.detailState = id ? 'loading' : 'idle';
        }),
        switchMap((id) =>
          id
            ? (this.release ? this.service.detail(id, this.release) : this.service.detail(id)).pipe(
                catchError((e: HttpErrorResponse) => {
                  this.detailError = this.message(e);
                  return of(null);
                }),
              )
            : of(null),
        ),
        takeUntil(this.destroyed),
      )
      .subscribe((detail) => {
        this.detail = detail;
        if (this.detailState !== 'idle') this.detailState = detail ? 'ready' : 'error';
      });
    this.location.listen((p) => {
      this.offset = integerParam(p.get('offset'), 0, 1000000) || 0;
      this.selected = p.get('model') || '';
      this.release = p.get('release') || undefined;
      this.pages.next(this.offset);
    });
  }
  reload(): void {
    if (this.selected) this.select(null);
    this.pages.next(this.offset);
  }
  move(direction: number): void {
    if (!this.page) return;
    const next = this.offset + direction * this.page.limit;
    if (next < 0 || next >= this.page.total) return;
    this.offset = next;
    this.selected = '';
    this.location.write({ offset: next || null, release: this.release });
    this.reload();
  }
  select(id: string | null): void {
    this.selected = id || '';
    this.location.write({ offset: this.offset || null, model: id, release: this.release });
    this.selections.next(id);
  }
  ngOnDestroy(): void {
    this.location.destroy();
    this.destroyed.next();
    this.destroyed.complete();
  }
  private message(error: HttpErrorResponse): string {
    if (error.status === 401) return 'Inicia sesión en Centinela para consultar el registro.';
    if (error.status === 403) return 'Solicita permiso de lectura al responsable del módulo.';
    if (error.status === 409)
      return 'El modelo no superó la verificación de integridad. No se mostrará su contenido.';
    if (error.status === 404) return 'El modelo o la publicación solicitada no existe.';
    if (error.status === 503)
      return 'El registro de modelos no está configurado o no está disponible.';
    return 'No se pudo consultar el registro. Reintenta la consulta.';
  }
}

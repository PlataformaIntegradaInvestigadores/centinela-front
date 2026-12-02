import { Component, OnDestroy, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { ViewState } from './view-state';
import { Subject, of } from 'rxjs';
import { catchError, switchMap, takeUntil, tap } from 'rxjs/operators';
import { LayerRelease } from '../../domain/entities/lineage';
import { LineageService } from '../../domain/services/lineage.service';

@Component({
  selector: 'app-lineage-page',
  templateUrl: './lineage-page.component.html',
})
export class LineagePageComponent implements OnInit, OnDestroy {
  data: LayerRelease | null = null;
  state: 'loading' | 'ready' | 'empty' | 'unauthenticated' | 'forbidden' | 'error' = 'loading';
  private readonly requests = new Subject<void>();
  private readonly destroyed = new Subject<void>();

  versions: { release_id: string; published_at: string }[] = [];
  historyStatus = '';
  selected = '';
  private location = new ViewState(this.route, this.router);
  constructor(
    private readonly service: LineageService,
    private route: ActivatedRoute,
    private router: Router,
  ) {}
  choose(id: string): void {
    this.selected = id;
    this.location.write({ release: id });
    this.reload();
  }
  get groups() {
    const tables = this.tables;
    return ['bronze', 'silver', 'gold', 'models'].map((key) => ({
      key,
      label: this.layerName(key),
      n:
        tables.filter(([, v]) => v.layer === key).length +
        Object.values(this.data?.blobs || {}).filter((v) => v.layer === key).length,
    }));
  }
  ngOnInit(): void {
    this.requests
      .pipe(
        tap(() => {
          this.state = 'loading';
          this.data = null;
        }),
        switchMap(() =>
          (this.selected ? this.service.release(this.selected) : this.service.current()).pipe(
            catchError((error: HttpErrorResponse) => {
              this.state =
                error.status === 401
                  ? 'unauthenticated'
                  : error.status === 403
                    ? 'forbidden'
                    : error.status === 404
                      ? 'empty'
                      : 'error';
              return of(null);
            }),
          ),
        ),
        takeUntil(this.destroyed),
      )
      .subscribe((data) => {
        this.data = data;
        if (data) {
          this.state = 'ready';
          if (!this.selected) {
            this.selected = data.release_id;
            this.location.write({ release: this.selected }, true);
          }
        }
      });
    this.service
      .history()
      .pipe(
        catchError(() => {
          this.historyStatus = 'El historial de versiones no está disponible.';
          return of({ items: [] });
        }),
        takeUntil(this.destroyed),
      )
      .subscribe((h) => (this.versions = [...h.items].reverse()));
    this.location.listen((p) => {
      this.selected = p.get('release') || '';
      this.reload();
    });
  }
  reload(): void {
    this.requests.next();
  }
  get tables() {
    return Object.entries(this.data?.tables || {});
  }
  get sources() {
    return Object.keys(this.data?.lineage.source_sha256 || {});
  }
  layerName(layer: string): string {
    const labels: Record<string, string> = {
      bronze: 'Originales',
      silver: 'Preparados',
      gold: 'Resultados',
      models: 'Modelos',
    };
    return labels[layer] || layer;
  }
  ngOnDestroy(): void {
    this.location.destroy();
    this.destroyed.next();
    this.destroyed.complete();
  }
}

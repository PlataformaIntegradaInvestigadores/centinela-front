import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, catchError, of, switchMap, takeUntil } from 'rxjs';
import { StudyService } from '../../domain/services/study.service';
import { ResearchStudy } from '../../domain/entities/study';
import { topicLabel, ViewState } from './view-state';

@Component({ selector: 'app-research-overview', templateUrl: './overview-page.component.html' })
export class OverviewPageComponent implements OnInit, OnDestroy {
  study: ResearchStudy | null = null;
  readonly label = topicLabel;
  error = 0;
  loading = true;
  private requested = new Subject<string | undefined>();
  private done = new Subject<void>();
  private location = new ViewState(this.route, this.router);
  private release?: string;
  constructor(
    private service: StudyService,
    private route: ActivatedRoute,
    private router: Router,
  ) {}
  ngOnInit(): void {
    this.requested
      .pipe(
        switchMap((id) => {
          this.loading = true;
          this.study = null;
          this.error = 0;
          return this.service.load(id).pipe(
            catchError((e) => {
              this.error = e.status || -1;
              return of(null);
            }),
          );
        }),
        takeUntil(this.done),
      )
      .subscribe((data) => {
        this.study = data;
        this.ranking = this.rank(data);
        this.loading = false;
        if (data?.storage_lineage && !this.release) {
          this.release = data.storage_lineage.release_id;
          this.location.write({ release: this.release }, true);
        }
      });
    this.location.listen((p) => {
      this.release = p.get('release') || undefined;
      this.reload();
    });
  }
  reload(): void {
    this.requested.next(this.release);
  }
  get years() {
    return Object.values(this.study?.series || {})[0] || [];
  }
  get peak() {
    return Math.max(1, ...this.years.map((p) => p.denominator));
  }
  ranking: { topic_id: string; terms: string[]; count: number }[] = [];
  private rank(study: ResearchStudy | null) {
    if (!study) return [];
    return study.topics
      .map((t) => ({
        ...t,
        count: (study.series[t.topic_id] || []).reduce((n, p) => n + p.count, 0),
      }))
      .sort((a, b) => b.count - a.count || a.topic_id.localeCompare(b.topic_id));
  }
  ngOnDestroy(): void {
    this.location.destroy();
    this.done.next();
    this.done.complete();
  }
}

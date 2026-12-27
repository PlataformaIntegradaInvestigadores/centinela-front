import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { catchError, switchMap, takeUntil, tap } from 'rxjs/operators';
import {
  AlternativeForecast,
  AnnualPoint,
  ExplainedForecast,
  ResearchStudy,
} from '../../domain/entities/study';
import { integerParam, topicLabel, ViewState } from './view-state';
import { StudyService } from '../../domain/services/study.service';

@Component({
  selector: 'app-study-page',
  templateUrl: './study-page.component.html',
  styleUrls: ['./study-page.component.css'],
})
export class StudyPageComponent implements OnInit, OnDestroy {
  data: ResearchStudy | null = null;
  state: 'loading' | 'ready' | 'error' | 'unauthorized' | 'forbidden' | 'unavailable' = 'loading';
  topic = '';
  private combinedSeries: AnnualPoint[] = [];
  explanationYear = 0;
  method: 'ridge' | AlternativeForecast = 'ridge';
  fromYear: number | null = null;
  toYear: number | null = null;
  rangeError = '';
  private visibleRange: { from: number; to: number } | null = null;
  private readonly requests = new Subject<void>();
  private readonly destroyed = new Subject<void>();

  readonly label = topicLabel;
  readonly panels = [
    { key: 'series', label: 'Evolución' },
    { key: 'explanation', label: 'Explicación del pronóstico' },
    { key: 'method', label: 'Método y evaluación' },
  ];
  panel = 'series';
  inspected: number | null = null;
  hoveredYear: number | null = null;
  chartWidth = 760;
  private observer?: ResizeObserver;
  private requestedRelease?: string;
  private params?: ParamMap;
  private location = new ViewState(this.route, this.router);
  @ViewChild('plot') set plot(el: ElementRef<HTMLElement> | undefined) {
    this.observer?.disconnect();
    if (!el || typeof ResizeObserver === 'undefined') return;
    this.observer = new ResizeObserver((entries) => {
      const width = Math.max(232, Math.floor(entries[0].contentRect.width));
      if (width === this.chartWidth) return;
      this.chartWidth = width;
      this.view?.detectChanges();
    });
    this.observer.observe(el.nativeElement);
  }
  constructor(
    private readonly service: StudyService,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly view?: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.requests
      .pipe(
        tap(() => {
          this.state = 'loading';
          this.data = null;
        }),
        switchMap(() =>
          this.service.load(this.requestedRelease).pipe(
            catchError((error: HttpErrorResponse) => {
              this.state = this.errorState(error.status);
              return of(null);
            }),
          ),
        ),
        takeUntil(this.destroyed),
      )
      .subscribe((data) => {
        this.data = data;
        if (data) {
          this.combinedSeries =
            Object.values(data.series)[0]?.map((point) => {
              const count = point.denominator - point.unassigned_documents;
              return { ...point, count, share: point.denominator ? count / point.denominator : 0 };
            }) || [];
          this.state = 'ready';
          this.readSelection();
          if (!this.requestedRelease && data.storage_lineage) {
            this.requestedRelease = data.storage_lineage.release_id;
            this.sync(true);
          }
        }
      });
    this.location.listen((p) => {
      this.params = p;
      const id = p.get('release') || undefined;
      if (id !== this.requestedRelease || !this.data) {
        this.requestedRelease = id;
        this.reload();
      } else this.readSelection();
    });
  }
  private readSelection(): void {
    const p = this.params;
    if (!this.data || !p) return;
    this.topic =
      p.get('topic') === 'all'
        ? 'all'
        : this.data.topics.find((t) => t.topic_id === p.get('topic'))?.topic_id ||
          this.data.topics[0]?.topic_id ||
          '';
    this.panel = this.panels.find((t) => t.key === p.get('view'))?.key || 'series';
    this.fromYear = integerParam(p.get('from'), 1, 9999);
    this.toYear = integerParam(p.get('to'), 1, 9999);
    this.visibleRange = null;
    this.rangeError = '';
    this.clearYear();
    if (this.fromYear !== null || this.toYear !== null) this.applyRange(false);
    const method = p.get('method');
    this.method = method === 'mean3' || method === 'drift3' ? method : 'ridge';
    this.explanationYear =
      this.explanationOptions.find((x) => x.year === Number(p.get('explain')))?.year ||
      this.forecast?.year ||
      0;
  }
  sync(replace = false): void {
    this.location.write(
      {
        release: this.requestedRelease,
        topic: this.topic,
        view: this.panel === 'series' ? null : this.panel,
        from: this.fromYear,
        to: this.toYear,
        method: this.method === 'ridge' ? null : this.method,
        explain: this.panel === 'explanation' ? this.explanationYear : null,
        similarity: this.params?.get('similarity'),
        ...this.mapDetailParams,
      },
      replace,
    );
  }
  openPanel(key: string): void {
    this.panel = key;
    this.sync();
  }
  reload(): void {
    this.requests.next();
  }
  private errorState(status: number): typeof this.state {
    if (status === 401) return 'unauthorized';
    if (status === 403) return 'forbidden';
    return [404, 503].includes(status) ? 'unavailable' : 'error';
  }
  applyRange(write = true): void {
    const from = this.fromYear ?? this.data?.protocol.start_year;
    const to = this.toYear ?? this.forecast?.year ?? this.data?.protocol.test_end;
    if (
      from === undefined ||
      to === undefined ||
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from > to
    ) {
      this.rangeError = 'Indica años enteros y un intervalo en orden cronológico.';
      return;
    }
    this.rangeError = '';
    this.visibleRange = { from, to };
    this.clearYear();
    if (write) this.sync();
  }
  resetRange(): void {
    this.fromYear = this.toYear = null;
    this.rangeError = '';
    this.visibleRange = null;
    this.clearYear();
    this.sync();
  }
  changeTopic(): void {
    this.explanationYear = this.forecast?.year || 0;
    this.clearYear();
    this.sync();
  }
  get topicName(): string {
    const topic = this.data?.topics.find((item) => item.topic_id === this.topic);
    return topic ? this.label(topic) : 'Todos los temas';
  }
  get yearlySeries(): AnnualPoint[] {
    return this.topic === 'all' ? this.combinedSeries : this.data?.series[this.topic] || [];
  }
  get points(): AnnualPoint[] {
    const points = this.yearlySeries;
    const range = this.visibleRange;
    return range ? points.filter((p) => p.year >= range.from && p.year <= range.to) : points;
  }
  get observedChange(): number | null {
    return this.points.length > 1
      ? this.points[this.points.length - 1].count - this.points[0].count
      : null;
  }
  get filterYears(): number[] {
    return this.yearlySeries.map((point) => point.year);
  }

  get forecastAlternatives() {
    const predictions = this.data?.forecast_comparison?.alternative_projections?.[this.topic];
    if (!predictions) return [];
    return [
      { id: 'mean3' as const, label: 'Media de tres años', value: predictions.mean3 },
      { id: 'drift3' as const, label: 'Deriva de tres años', value: predictions.drift3 },
    ];
  }

  get validationLeader(): string | undefined {
    const study = this.data;
    const metrics = study?.forecast_comparison?.validation.alternative_metrics;
    if (!study || !metrics) return undefined;
    const options = [
      { label: 'Ridge', mae: study.prediction.validation.ridge.mae },
      ...this.forecastAlternatives.map((method) => ({
        label: method.label,
        mae: metrics[method.id].mae,
      })),
    ];
    return options.sort((first, second) => first.mae - second.mae)[0].label;
  }

  get alternativeExplanation() {
    return this.data?.forecast_comparison?.alternative_explanations?.[this.topic]?.[
      this.explanationYear
    ];
  }

  get alternativeEstimate(): number | undefined {
    return this.method === 'ridge'
      ? undefined
      : this.alternativeExplanation?.estimates[this.method];
  }

  explainProjection(method: 'ridge' | AlternativeForecast): void {
    this.method = method;
    this.explanationYear = this.forecast?.year || 0;
    this.openPanel('explanation');
  }

  get forecast(): ExplainedForecast | undefined {
    return this.data?.prediction.forecasts.find((p) => p.topic_id === this.topic);
  }
  get visibleForecast(): ExplainedForecast | undefined {
    const forecast = this.forecast;
    return forecast &&
      (!this.visibleRange || this.visibleRange.to >= forecast.year) &&
      this.points[this.points.length - 1]?.year === forecast.observed_through
      ? forecast
      : undefined;
  }
  get explanationOptions(): ExplainedForecast[] {
    return [
      ...(this.data?.prediction.validation_records || []),
      ...(this.data?.prediction.test_records || []),
      ...(this.data?.prediction.forecasts || []),
    ].filter((p) => p.topic_id === this.topic);
  }
  featureLabel(feature: string): string {
    const labels: Record<string, string> = {
      log1p_lag_1: 'Conteo de hace 1 año',
      log1p_lag_2: 'Conteo de hace 2 años',
      log1p_lag_3: 'Conteo de hace 3 años',
      log1p_mean_previous_3: 'Promedio de los 3 años previos',
    };
    return labels[feature] || feature;
  }
  get explained(): ExplainedForecast | undefined {
    return this.explanationOptions.find((p) => p.year === Number(this.explanationYear));
  }
  x(year: number): number {
    const start = this.points[0]?.year || year;
    const end = this.visibleForecast?.year || this.points[this.points.length - 1]?.year || year;
    return 46 + ((year - start) * (this.chartWidth - 75)) / Math.max(1, end - start);
  }
  y(value: number): number {
    return 202 - (value * 165) / this.ceiling;
  }
  get ceiling(): number {
    const peak = Math.max(
      1,
      ...this.yearlySeries.map((p) => p.count),
      this.forecast?.prediction || 0,
      this.forecast?.baseline_last_value || 0,
    );
    const magnitude = 10 ** Math.floor(Math.log10(peak));
    const step = [1, 2, 4, 5, 8, 10].find((n) => n * magnitude >= peak) || 10;
    return Math.max(4, step * magnitude);
  }
  get ticksY(): number[] {
    return [0, 0.25, 0.5, 0.75, 1].map((n) => n * this.ceiling);
  }
  get ticksX(): number[] {
    const years = this.points.map((p) => p.year);
    if (this.visibleForecast) years.push(this.visibleForecast.year);
    const slots = Math.max(2, Math.floor((this.chartWidth - 60) / 70));
    if (years.length <= slots) return years;
    return Array.from(
      { length: slots },
      (_, i) => years[Math.round((i * (years.length - 1)) / (slots - 1))],
    );
  }
  get activeYear(): number | null {
    return this.hoveredYear ?? this.inspected;
  }
  get selectedPoint() {
    return this.points.find((p) => p.year === this.activeYear);
  }
  get selectedForecast(): ExplainedForecast | undefined {
    const forecast = this.visibleForecast;
    return forecast?.year === this.activeYear ? forecast : undefined;
  }
  get yearBands() {
    const years = this.points.map((point) => point.year);
    if (this.visibleForecast) years.push(this.visibleForecast.year);
    const centers = years.map((year) => this.x(year));
    return years.map((year, i) => {
      const left = i === 0 ? 46 : (centers[i - 1] + centers[i]) / 2;
      const right =
        i === years.length - 1 ? this.chartWidth - 29 : (centers[i] + centers[i + 1]) / 2;
      return { year, left, width: right - left };
    });
  }
  trackYear(_index: number, band: { year: number }): number {
    return band.year;
  }
  stepYear(direction: number): void {
    const years = this.yearBands.map((band) => band.year);
    const index = years.indexOf(this.activeYear ?? -1);
    const next = index < 0 ? (direction > 0 ? 0 : years.length - 1) : index + direction;
    this.pinYear(years[Math.max(0, Math.min(next, years.length - 1))] ?? null);
  }
  pinYear(year: number | null): void {
    this.inspected = year;
    this.hoveredYear = null;
  }
  clearYear(): void {
    this.pinYear(null);
  }
  get mapDetailParams() {
    const sameTopic = this.params?.get('topic') === this.topic;
    return {
      term: sameTopic ? this.params?.get('term') : null,
      order: sameTopic ? this.params?.get('order') : null,
      sort: sameTopic ? this.params?.get('sort') : null,
      terms: sameTopic ? this.params?.get('terms') : null,
      offset: sameTopic ? this.params?.get('offset') : null,
    };
  }
  get mapQuery() {
    return {
      release: this.requestedRelease,
      topic: this.topic,
      start: this.visibleRange?.from,
      end: this.visibleRange?.to,
      threshold: this.params?.get('similarity'),
      ...this.mapDetailParams,
    };
  }
  get globalFeatures() {
    return [...(this.data?.prediction.global_explanation.features || [])].sort(
      (a, b) => b.mean_absolute_attribution - a.mean_absolute_attribution,
    );
  }
  get contributionMax(): number {
    return Math.max(
      Number.EPSILON,
      ...(this.explained?.explanation.contributions || []).map(Math.abs),
    );
  }
  metricWidth(value: number, reference: number): number {
    return (100 * value) / Math.max(value, reference, Number.EPSILON);
  }
  get observedLine(): string {
    return this.points.map((p) => `${this.x(p.year)},${this.y(p.count)}`).join(' ');
  }
  get forecastLine(): string {
    return this.projectionLine(this.visibleForecast?.prediction);
  }
  get referenceLine(): string {
    return this.projectionLine(this.visibleForecast?.baseline_last_value);
  }
  private projectionLine(value?: number): string {
    const last = this.points[this.points.length - 1];
    const f = this.visibleForecast;
    return last && f && value !== undefined
      ? `${this.x(last.year)},${this.y(last.count)} ${this.x(f.year)},${this.y(value)}`
      : '';
  }
  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.location.destroy();
    this.destroyed.next();
    this.destroyed.complete();
    this.requests.complete();
  }
}

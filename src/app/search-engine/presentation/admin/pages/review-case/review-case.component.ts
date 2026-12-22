import { Component, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, interval } from 'rxjs';
import {
  CaseType,
  GovernanceError,
  RagSection,
  ResolutionResponse,
  ReviewCase,
  caseTypeOf,
} from 'src/app/search-engine/domain/entities/review.interface';
import {
  CASE_TYPE_LABELS,
  OUTCOME_LABELS,
  URGENT_MS,
  answerParagraphs,
  errorMessage,
  metricLabel,
  reasonLabel,
  selectionLabel,
  timeLeft,
} from 'src/app/search-engine/domain/entities/review-rules';
import { ReviewService } from 'src/app/search-engine/domain/services/review.service';
import { ReviewResolutionFormComponent } from '../../components/review-resolution-form/review-resolution-form.component';
import { HasUnsavedDecision } from './unsaved-decision.guard';

export type AnswerSegment =
  | { text: string }
  | { position: number; known: boolean }
  /** The generator copied the literal `[n]` instead of a number. */
  | { unnumbered: string };

/** Splits a RAG paragraph into text and `[n]` citations, so nothing is rendered as HTML. */
export function answerSegments(paragraph: string, blockCount: number): AnswerSegment[] {
  const segments: AnswerSegment[] = [];
  let last = 0;
  for (const match of paragraph.matchAll(/\[(\d+|n)\]/gi)) {
    const start = match.index as number;
    if (start > last) {
      segments.push({ text: paragraph.slice(last, start) });
    }
    const position = Number(match[1]);
    segments.push(
      Number.isNaN(position)
        ? { unnumbered: match[0] }
        : { position, known: position >= 1 && position <= blockCount },
    );
    last = start + match[0].length;
  }
  if (last < paragraph.length) {
    segments.push({ text: paragraph.slice(last) });
  }
  return segments;
}

/** Moves both the view and the focus, once the pending change is on screen. */
function reveal(element: HTMLElement | null): void {
  setTimeout(() => {
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: 'start' });
  });
}

@Component({
  selector: 'app-review-case',
  templateUrl: './review-case.component.html',
})
export class ReviewCaseComponent implements OnInit, OnDestroy, HasUnsavedDecision {
  readonly typeLabels = CASE_TYPE_LABELS;
  readonly outcomeLabels = OUTCOME_LABELS;
  readonly reasonLabel = reasonLabel;
  readonly selectionLabel = selectionLabel;

  @ViewChild(ReviewResolutionFormComponent) form?: ReviewResolutionFormComponent;

  /** RAG answer, split once per file so its citations keep their place and focus on screen. */
  paragraphs: AnswerSegment[][] = [];
  /** RAG blocks unfolded on screen, by position. */
  openBlocks = new Set<number>();
  /** Block reached from a citation, and the citation to go back to. */
  targetBlock: number | null = null;
  private citation: HTMLElement | null = null;
  /** After a resolution: whether the queue still has another pending case. */
  nextState: 'idle' | 'loading' | 'none' | 'error' = 'idle';

  caseId = '';
  reviewCase: ReviewCase | null = null;
  caseType: CaseType = 'qa';
  loading = false;
  error: string | null = null;
  traceId: string | null = null;
  now = Date.now();

  private request?: Subscription;
  private routeChanges?: Subscription;
  private clock?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private reviews: ReviewService,
  ) {}

  hasUnsavedDecision(): boolean {
    return !!this.form?.dirty;
  }

  @HostListener('window:beforeunload', ['$event'])
  warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedDecision()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  /** Opens the pending case closest to its deadline, so a queue can be cleared in one pass. */
  nextPending(): void {
    this.nextState = 'loading';
    this.reviews.listCases({ status: 'pending', limit: 2 }).subscribe({
      next: (page) => {
        const next = page.items.find((item) => item.case_id !== this.caseId);
        this.nextState = next ? 'idle' : 'none';
        if (next) {
          this.router.navigate(['/admin/dashboard/reviews', next.case_id]);
        }
      },
      error: () => (this.nextState = 'error'),
    });
  }

  ngOnInit(): void {
    this.routeChanges = this.route.paramMap.subscribe((params) => {
      this.caseId = params.get('caseId') ?? '';
      this.load();
    });
    this.clock = interval(15000).subscribe(() => (this.now = Date.now()));
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
    this.routeChanges?.unsubscribe();
    this.clock?.unsubscribe();
  }

  load(): void {
    this.request?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.traceId = null;
    this.reviewCase = null;
    this.openBlocks.clear();
    this.targetBlock = null;
    this.nextState = 'idle';
    this.request = this.reviews.getCase(this.caseId).subscribe({
      next: (reviewCase) => {
        this.reviewCase = reviewCase;
        this.caseType = caseTypeOf(reviewCase);
        const rag = reviewCase.rag;
        this.paragraphs = rag
          ? answerParagraphs(rag.answer_text).map((p) => answerSegments(p, rag.blocks.length))
          : [];
        this.loading = false;
      },
      error: (error: GovernanceError) => {
        this.error = errorMessage(error);
        this.traceId = error.traceId;
        this.loading = false;
      },
    });
  }

  /** The window closed on screen before the service recorded it. */
  get overdue(): boolean {
    const reviewCase = this.reviewCase;
    return !!reviewCase && reviewCase.status === 'pending' && this.remaining === null;
  }

  get remaining(): string | null {
    return this.reviewCase ? timeLeft(this.reviewCase.expires_at, this.now) : null;
  }

  get urgent(): boolean {
    return !!this.reviewCase && Date.parse(this.reviewCase.expires_at) - this.now < URGENT_MS;
  }

  get open(): boolean {
    return this.reviewCase?.status === 'pending' && !this.overdue;
  }

  onResolved(resolution: ResolutionResponse): void {
    if (!this.reviewCase) {
      return;
    }
    this.reviewCase = { ...this.reviewCase, status: resolution.outcome, resolution };
  }

  /** The case changed on the server (expired or resolved elsewhere): show its real state. */
  onStale(): void {
    this.load();
  }

  /** One flat shape for the template, which cannot narrow a union. */
  view(segment: AnswerSegment): {
    text?: string;
    position?: number;
    known?: boolean;
    unnumbered?: string;
  } {
    return segment;
  }

  toggleBlock(position: number, open: boolean): void {
    if (open) {
      this.openBlocks.add(position);
    } else {
      this.openBlocks.delete(position);
    }
  }

  toggleAllBlocks(rag: RagSection): void {
    this.openBlocks = this.allBlocksOpen(rag)
      ? new Set()
      : new Set(rag.blocks.map((_, i) => i + 1));
  }

  allBlocksOpen(rag: RagSection): boolean {
    return rag.blocks.every((_, i) => this.openBlocks.has(i + 1));
  }

  /** With `<base href="/">` a plain `#block-1` link would leave the file, so the jump is done here. */
  goToBlock(event: Event, position: number): void {
    event.preventDefault();
    this.citation = event.currentTarget as HTMLElement;
    this.targetBlock = position;
    this.openBlocks.add(position);
    reveal(document.querySelector(`#block-${position} summary`));
  }

  backToCitation(): void {
    this.targetBlock = null;
    reveal(this.citation);
  }

  goToResolution(): void {
    reveal(document.getElementById('decision-title'));
  }

  inPlan(rank: number): boolean {
    const plan = this.reviewCase?.review_plan;
    return !!plan && plan.retained_ranks.includes(rank);
  }

  /** Labelled metric rows; numbers stay numbers so the template formats them for the locale. */
  entries(record: Record<string, unknown> | undefined): { key: string; value: unknown }[] {
    return Object.entries(record ?? {}).map(([key, value]) => ({
      key: metricLabel(key),
      value: typeof value === 'object' && value !== null ? JSON.stringify(value) : value,
    }));
  }
}

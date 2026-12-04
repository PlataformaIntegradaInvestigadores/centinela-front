import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { EMPTY, Observable, Subject, Subscription, defer, of, timer } from 'rxjs';
import { catchError, exhaustMap, filter, finalize, switchMap, take, tap } from 'rxjs/operators';
import {
  faBookOpen,
  faCircleExclamation,
  faHourglassHalf,
  faPaperPlane,
  faSpinner,
} from '@fortawesome/free-solid-svg-icons';

import {
  CorpusAnswer,
  CorpusAskError,
  CorpusReviewTicket,
  CorpusSource,
  isCorpusReviewTicket,
} from '../../../domain/entities/corpus-answer.interface';
import { CorpusAskService } from '../../../domain/services/corpus-ask.service';

/** Polling interval of an answer held for human review. */
export const REVIEW_POLL_MS = 15_000;
export const MAX_QUERY_LENGTH = 1000;

/** Plain text, or a citation `[n]` that points to `blocks[n - 1]` when that block exists. */
export type AnswerSegment =
  { kind: 'text'; text: string } | { kind: 'citation'; citation: number; resolved: boolean };

/** Splits an answer into text and `[n]` citations (rag-ask v1: position n is blocks[n - 1]). */
export function answerSegments(answer: string, sourceCount: number): AnswerSegment[] {
  const segments: AnswerSegment[] = [];
  let last = 0;
  for (const match of answer.matchAll(/\[(\d+)\]/g)) {
    if (match.index! > last) {
      segments.push({ kind: 'text', text: answer.slice(last, match.index) });
    }
    const citation = Number(match[1]);
    segments.push({
      kind: 'citation',
      citation,
      resolved: citation >= 1 && citation <= sourceCount,
    });
    last = match.index! + match[0].length;
  }
  if (last < answer.length) {
    segments.push({ kind: 'text', text: answer.slice(last) });
  }
  return segments;
}

/** DOI link only for values shaped like a DOI; anything else is shown as text. */
export function doiUrl(doi: string | null): string | null {
  return doi && /^10\.\d{4,9}\/\S+$/.test(doi.trim())
    ? `https://doi.org/${encodeURI(doi.trim())}`
    : null;
}

/**
 * "Ask the corpus": a question answered by rag-service through governance-service. The answer
 * may be released at once, held for a supervisor (202, polled every REVIEW_POLL_MS) or denied
 * (403). A new question cancels the previous one, including a pending review wait.
 */
@Component({
  selector: 'app-corpus-ask-page',
  templateUrl: './corpus-ask-page.component.html',
  styleUrls: ['./corpus-ask-page.component.css'],
})
export class CorpusAskPageComponent implements OnInit, OnDestroy {
  readonly faBookOpen = faBookOpen;
  readonly faCircleExclamation = faCircleExclamation;
  readonly faHourglassHalf = faHourglassHalf;
  readonly faPaperPlane = faPaperPlane;
  readonly faSpinner = faSpinner;
  readonly maxQueryLength = MAX_QUERY_LENGTH;
  readonly doiUrl = doiUrl;

  readonly form = new FormGroup({
    query: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(MAX_QUERY_LENGTH)],
    }),
  });
  readonly query = this.form.controls.query;

  loading = false;
  underReview = false;
  /** True when the shown answer was released by a supervisor. */
  reviewed = false;
  answer: CorpusAnswer | null = null;
  segments: AnswerSegment[] = [];
  error: CorpusAskError | null = null;

  private readonly ask$ = new Subject<string>();
  private subscription?: Subscription;

  constructor(
    private corpus: CorpusAskService,
    private title: Title,
  ) {}

  ngOnInit(): void {
    this.title.setTitle('Ask the corpus');
    this.subscription = this.ask$
      .pipe(switchMap((question) => this.fetchAnswer(question)))
      .subscribe();
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
  }

  submit(): void {
    const question = this.query.value.trim();
    if (!question || this.query.invalid) {
      this.query.markAsTouched();
      return;
    }
    this.ask$.next(question);
  }

  /** Moves focus to the cited source, so keyboard and screen reader users land on it too. */
  showSource(position: number): void {
    const item = document.getElementById(`source-${position}`);
    item?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    item?.focus({ preventScroll: true });
  }

  trackSource(index: number, source: CorpusSource): string {
    return `${index}:${source.cite_id}`;
  }

  private fetchAnswer(question: string): Observable<CorpusAnswer> {
    return defer(() => {
      this.loading = true;
      this.error = null;
      this.answer = null;
      this.segments = [];
      this.reviewed = false;
      return this.corpus.ask(question).pipe(
        switchMap((result) =>
          isCorpusReviewTicket(result) ? this.awaitReview(result) : of(result),
        ),
        tap((answer) => {
          this.answer = answer;
          this.segments = answerSegments(answer.answer_text, answer.blocks.length);
        }),
        catchError((err) => {
          this.error = this.corpus.toError(err);
          return EMPTY;
        }),
        finalize(() => {
          this.loading = false;
          this.underReview = false;
        }),
      );
    });
  }

  /**
   * Polls until the supervisor releases the answer (200); a 403 ends the wait as an error.
   * shortcut: the ticket lives only in memory; reloading the page drops the wait.
   */
  private awaitReview(ticket: CorpusReviewTicket): Observable<CorpusAnswer> {
    this.underReview = true;
    return timer(REVIEW_POLL_MS, REVIEW_POLL_MS).pipe(
      exhaustMap(() => this.corpus.pollReview(ticket)),
      filter((released): released is CorpusAnswer => released !== null),
      take(1),
      tap(() => (this.reviewed = true)),
    );
  }
}

import { Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import {
  DecisionExplanation,
  GovernanceError,
  ScalarMap,
} from 'src/app/search-engine/domain/entities/review.interface';
import {
  VERDICT_LABELS,
  errorMessage,
  metricLabel,
  selectionLabel,
} from 'src/app/search-engine/domain/entities/review-rules';
import { ReviewService } from 'src/app/search-engine/domain/services/review.service';

/**
 * The recorded decision explained (decision-explanation v1): original verdict, triggered rules,
 * the policy snapshot as it was and, where retained, the evidence the policy looked at.
 */
@Component({
  selector: 'app-review-explanation',
  templateUrl: './review-explanation.component.html',
})
export class ReviewExplanationComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) assessmentId!: string;

  readonly verdictLabels = VERDICT_LABELS;
  readonly selectionLabel = selectionLabel;

  explanation: DecisionExplanation | null = null;
  loading = false;
  error: string | null = null;
  traceId: string | null = null;
  private request?: Subscription;

  constructor(private reviews: ReviewService) {}

  ngOnChanges(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
  }

  load(): void {
    this.request?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.traceId = null;
    this.explanation = null;
    this.request = this.reviews.getExplanation(this.assessmentId).subscribe({
      next: (explanation) => {
        this.explanation = explanation;
        this.loading = false;
      },
      error: (error: GovernanceError) => {
        this.error = errorMessage(error);
        this.traceId = error.traceId;
        this.loading = false;
      },
    });
  }

  /** Labelled scalar rows; unknown keys keep their name, absent values print as a dash. */
  rows(map: ScalarMap | null): { key: string; value: unknown }[] {
    return Object.entries(map ?? {}).map(([key, value]) => ({ key: metricLabel(key), value }));
  }
}

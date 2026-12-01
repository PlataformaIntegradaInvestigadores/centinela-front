import { Component, Input } from '@angular/core';
import { CaseStatus } from 'src/app/search-engine/domain/entities/review.interface';
import {
  OUTCOME_LABELS,
  URGENT_MS,
  timeLeft,
} from 'src/app/search-engine/domain/entities/review-rules';

/**
 * How much time a file has left, or its final state, always in words. As text in the register;
 * as a rubber stamp on the file itself. Navy while there is time, amber under two hours, red once due.
 */
@Component({
  selector: 'app-review-deadline',
  template: `<span
    [ngClass]="variant === 'stamp' ? 'cv-stamp cv-stamp-' + tone : 'cv-deadline is-' + tone"
    >{{ label }}</span
  >`,
})
export class ReviewDeadlineComponent {
  @Input({ required: true }) status!: CaseStatus;
  @Input({ required: true }) expiresAt!: string;
  @Input() now = Date.now();
  @Input() variant: 'text' | 'stamp' = 'text';

  get pending(): boolean {
    return this.status === 'pending';
  }

  get due(): boolean {
    return this.pending && timeLeft(this.expiresAt, this.now) === null;
  }

  get urgent(): boolean {
    return this.pending && !this.due && Date.parse(this.expiresAt) - this.now < URGENT_MS;
  }

  get label(): string {
    if (!this.pending) {
      return OUTCOME_LABELS[this.status];
    }
    const left = timeLeft(this.expiresAt, this.now);
    return left === null ? 'Plazo cumplido' : `Vence en ${left}`;
  }

  /** pending | urgent | due, or the final state for a closed file. */
  get tone(): string {
    if (!this.pending) {
      return this.variant === 'stamp' ? this.status : 'closed';
    }
    if (this.due) {
      return 'due';
    }
    return this.urgent ? 'urgent' : 'pending';
  }
}

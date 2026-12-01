import { Component, EventEmitter, Input, Output } from '@angular/core';

/** A failed request: what happened, its trace for support, and how to try again. */
@Component({
  selector: 'app-review-error',
  template: `<div class="cv-notice cv-notice-red" role="alert">
    <p>{{ message }}</p>
    <p *ngIf="traceId" class="cv-id" style="margin-top: 0.25rem; color: inherit">
      Traza para soporte: <span translate="no">{{ traceId }}</span>
    </p>
    <button
      *ngIf="actionLabel"
      type="button"
      class="cv-btn cv-btn-quiet"
      style="margin-top: 0.75rem"
      (click)="action.emit()"
    >
      {{ actionLabel }}
    </button>
  </div>`,
})
export class ReviewErrorComponent {
  @Input({ required: true }) message!: string;
  @Input() traceId: string | null = null;
  @Input() actionLabel: string | null = null;
  @Output() action = new EventEmitter<void>();
}

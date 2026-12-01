import { Component, Input } from '@angular/core';

let nextId = 0;

/** A titled section of the file; the heading names the region for assistive tech. */
@Component({
  selector: 'app-review-panel',
  template: `<section class="cv-sheet-section" [attr.aria-labelledby]="headingId">
    <h2 [id]="headingId" class="cv-section-title">{{ heading }}</h2>
    <p *ngIf="description" class="cv-section-note">{{ description }}</p>
    <div class="cv-section-body"><ng-content></ng-content></div>
  </section>`,
})
export class ReviewPanelComponent {
  @Input({ required: true }) heading!: string;
  @Input() description: string | null = null;
  readonly headingId = `review-panel-${++nextId}`;
}

import { Component, Input } from '@angular/core';
import { CaseType, ResolutionView } from 'src/app/search-engine/domain/entities/review.interface';
import {
  OUTCOME_LABELS,
  rubricMarks,
  rubricSummary,
} from 'src/app/search-engine/domain/entities/review-rules';

@Component({
  selector: 'app-review-resolution-view',
  templateUrl: './review-resolution-view.component.html',
})
export class ReviewResolutionViewComponent {
  @Input({ required: true }) resolution!: ResolutionView;
  @Input() caseType: CaseType = 'qa';
  readonly outcomeLabels = OUTCOME_LABELS;

  get labelsText(): string {
    return rubricSummary(this.caseType, rubricMarks(this.resolution.rubric_labels ?? []));
  }
}

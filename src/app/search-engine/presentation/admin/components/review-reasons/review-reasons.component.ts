import { Component, Input } from '@angular/core';
import {
  HELD_BY_POLICY_ONLY,
  heldByPolicyOnly,
  reasonLabel,
} from 'src/app/search-engine/domain/entities/review-rules';

/** Why the governance held an output: the plain reason first, the policy code beside it. */
@Component({
  selector: 'app-review-reasons',
  template: `<ul>
    <li *ngFor="let code of codes">
      {{ label(code) }}
      <span *ngIf="showCodes" class="cv-id" translate="no">· {{ code }}</span>
    </li>
  </ul>`,
})
export class ReviewReasonsComponent {
  @Input({ required: true }) codes: string[] = [];
  @Input() showCodes = false;

  label(code: string): string {
    return heldByPolicyOnly(this.codes) ? HELD_BY_POLICY_ONLY : reasonLabel(code);
  }
}

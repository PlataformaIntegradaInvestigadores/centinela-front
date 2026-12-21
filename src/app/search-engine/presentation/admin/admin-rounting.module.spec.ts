import { ActivatedRouteSnapshot, convertToParamMap } from '@angular/router';
import { reviewCaseTitle } from './admin-rounting.module';

describe('reviewCaseTitle', () => {
  it('names the file in the tab', () => {
    const route = { paramMap: convertToParamMap({ caseId: 'qa-1' }) } as ActivatedRouteSnapshot;
    expect(reviewCaseTitle(route)).toBe('Expediente qa-1 · Centinela');
  });
});

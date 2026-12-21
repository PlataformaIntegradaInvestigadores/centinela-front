import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ReviewExplanationComponent } from './review-explanation.component';
import { ReviewPanelComponent } from '../review-panel/review-panel.component';
import { ReviewErrorComponent } from '../review-error/review-error.component';
import { ReviewReasonsComponent } from '../review-reasons/review-reasons.component';
import { ReviewDatePipe, ReviewNumberPipe } from '../../pipes/review-format.pipes';
import { ReviewService } from 'src/app/search-engine/domain/services/review.service';
import { DecisionExplanation } from 'src/app/search-engine/domain/entities/review.interface';

const base: DecisionExplanation = {
  assessment_id: 'a-1',
  review_case_id: 'c-1',
  created_at: '2026-12-01T10:00:00Z',
  case_type: 'qa',
  verdict: 'suspend',
  reason_codes: ['HUMAN_REVIEW_REQUIRED', 'SOURCE_EVIDENCE_INCOMPLETE'],
  policy: {
    policy_id: 'search-qa-review',
    version: 'draft-1',
    parameters: { expected_pairs: 3, allow_complete: false },
  },
  applied_parameters: null,
  evidence: { pair_count: 3, source_article_ids: ['SYN-A01'] },
};

describe('ReviewExplanationComponent', () => {
  let fixture: ComponentFixture<ReviewExplanationComponent>;
  let reviews: jasmine.SpyObj<ReviewService>;

  function render(explanation: DecisionExplanation): string {
    reviews.getExplanation.and.returnValue(of(explanation));
    fixture.componentInstance.assessmentId = explanation.assessment_id;
    fixture.componentInstance.ngOnChanges();
    fixture.detectChanges();
    return fixture.nativeElement.textContent;
  }

  beforeEach(() => {
    reviews = jasmine.createSpyObj('ReviewService', ['getExplanation']);
    TestBed.configureTestingModule({
      declarations: [
        ReviewExplanationComponent,
        ReviewPanelComponent,
        ReviewErrorComponent,
        ReviewReasonsComponent,
        ReviewDatePipe,
        ReviewNumberPipe,
      ],
      providers: [{ provide: ReviewService, useValue: reviews }],
    });
    fixture = TestBed.createComponent(ReviewExplanationComponent);
  });

  afterEach(() => fixture.destroy());

  it('explains a Q&A decision with the policy snapshot and pooled sources', () => {
    const text = render(base);
    expect(reviews.getExplanation).toHaveBeenCalledWith('a-1');
    expect(text).toContain('Retener para revisión humana');
    expect(text).toContain('Pares esperados');
    expect(text).toContain('Permite entregar salidas completas sin revisión');
    expect(text).toContain('No');
    expect(text).toContain('SYN-A01');
    expect(text).toContain('no las atribuye a cada par');
    expect(text).not.toContain('Parámetros aplicados');
  });

  it('shows the applied parameters and the ranking of a recommendation', () => {
    const text = render({
      ...base,
      case_type: 'recommendation',
      applied_parameters: { fairness_mode: 'prefix', lambda_: 0.8 },
      evidence: {
        ranking: [
          {
            rank: 1,
            baseline_rank: 3,
            relevance_norm: 0.9,
            final_score: 0.91,
            selection_reason: 'quota',
          },
        ],
      },
    });
    expect(text).toContain('Parámetros aplicados a esta salida');
    expect(text).toContain('Modo de equidad aplicado');
    expect(text).toContain('0,91');
    expect(text).toContain('Cuota de baja visibilidad');
  });

  it('marks unresolved citations of a RAG decision', () => {
    render({
      ...base,
      case_type: 'rag',
      verdict: 'deny',
      evidence: {
        cited_positions: [1],
        unresolved_positions: ['3'],
        sources: [{ position: 1, cite_id: 'SYN-A03', title: 'Tesis' }],
      },
    });
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Denegar');
    expect(text).toContain('[1] Tesis');
    const label = (Array.from(fixture.nativeElement.querySelectorAll('dt')) as HTMLElement[]).find(
      (d) => d.textContent?.trim() === 'Citas sin bloque',
    ) as HTMLElement;
    const unresolved = label.nextElementSibling as HTMLElement;
    expect(unresolved.textContent?.trim()).toBe('3');
    expect(unresolved.classList).toContain('cv-text-red');
  });

  it('says «Ninguna» instead of a dash when there are no citations', () => {
    const text = render({ ...base, case_type: 'rag', evidence: { sources: [] } });
    expect(text.match(/Ninguna/g)?.length).toBe(2);
  });

  it('says when the evidence was removed by retention', () => {
    expect(render({ ...base, evidence: null })).toContain('ya no se conserva');
  });

  it('shows a failed lookup and retries', () => {
    reviews.getExplanation.and.returnValue(
      throwError(() => ({ status: 404, code: 'ASSESSMENT_NOT_FOUND', traceId: 't-2' })),
    );
    fixture.componentInstance.assessmentId = 'x';
    fixture.componentInstance.ngOnChanges();
    fixture.detectChanges();
    expect(fixture.componentInstance.error).toContain('No existe una decisión');
    expect(fixture.nativeElement.textContent).toContain('t-2');
    reviews.getExplanation.and.returnValue(of(base));
    fixture.nativeElement.querySelector('button').click();
    expect(fixture.componentInstance.explanation).toEqual(base);
  });

  it('labels unknown parameters by their key and tolerates a missing map', () => {
    expect(fixture.componentInstance.rows({ new_key: 1 })).toEqual([{ key: 'new_key', value: 1 }]);
    expect(fixture.componentInstance.rows(null)).toEqual([]);
  });
});

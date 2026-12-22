import {
  RubricMark,
  answerParagraphs,
  heldByPolicyOnly,
  justificationHint,
  metricLabel,
  selectionLabel,
  citedPositions,
  departsFromPlan,
  errorMessage,
  justificationRequired,
  reasonLabel,
  rubricLabels,
  rubricMarks,
  rubricSummary,
  timeLeft,
} from './review-rules';
import { ReviewCase, caseTypeOf } from './review.interface';

describe('review rules', () => {
  describe('justificationRequired (D6, ADR 0003 and 0007)', () => {
    it('always requires one for the recommender', () => {
      expect(justificationRequired('recommendation', 'approve', [])).toBeTrue();
    });

    it('requires one to modify or reject Q&A and RAG', () => {
      expect(justificationRequired('qa', 'modify', [])).toBeTrue();
      expect(justificationRequired('qa', 'reject', [])).toBeTrue();
      expect(justificationRequired('rag', 'reject', [])).toBeTrue();
    });

    it('requires one to approve only output flagged with a defect', () => {
      expect(justificationRequired('qa', 'approve', ['HUMAN_REVIEW_REQUIRED'])).toBeFalse();
      expect(justificationRequired('qa', 'approve', ['PARTIAL_GENERATION'])).toBeTrue();
      expect(justificationRequired('qa', 'approve', ['SOURCE_EVIDENCE_INCOMPLETE'])).toBeTrue();
      expect(justificationRequired('rag', 'approve', ['RAG_CITATION_WITHOUT_BLOCK'])).toBeTrue();
    });
  });

  describe('departsFromPlan', () => {
    const plan = { outcome: 'modify' as const, retained_ranks: [1, 2, 4] };

    it('is false when the plan is followed', () => {
      expect(departsFromPlan(plan, 'modify', [1, 2, 4])).toBeFalse();
      expect(
        departsFromPlan({ outcome: 'reject', retained_ranks: [] }, 'reject', null),
      ).toBeFalse();
    });

    it('is true for another outcome or another subset', () => {
      expect(departsFromPlan(plan, 'reject', null)).toBeTrue();
      expect(departsFromPlan(plan, 'modify', [1, 2])).toBeTrue();
      expect(departsFromPlan(plan, 'modify', [1, 3, 4])).toBeTrue();
      expect(departsFromPlan(plan, 'modify', null)).toBeTrue();
    });
  });

  it('lists cited positions once, in order', () => {
    expect(citedPositions('a [2] b [1] c [2] [10]')).toEqual([2, 1, 10]);
    expect(citedPositions('sin citas')).toEqual([]);
  });

  it('labels known reason codes and keeps unknown ones', () => {
    expect(reasonLabel('PARTIAL_GENERATION')).toContain('parcial');
    expect(reasonLabel('NEW_CODE')).toBe('NEW_CODE');
  });

  it('tells a policy hold from a defect', () => {
    expect(heldByPolicyOnly(['HUMAN_REVIEW_REQUIRED'])).toBeTrue();
    expect(heldByPolicyOnly(['RAG_REVIEW_REQUIRED'])).toBeTrue();
    expect(heldByPolicyOnly(['HUMAN_REVIEW_REQUIRED', 'PARTIAL_GENERATION'])).toBeFalse();
    expect(heldByPolicyOnly(['NEW_CODE'])).toBeFalse();
    expect(heldByPolicyOnly([])).toBeFalse();
  });

  it('splits an answer into the paragraphs the rubric numbers', () => {
    expect(answerParagraphs('Uno\nsigue.\n\n \n\nDos.')).toEqual(['Uno\nsigue.', 'Dos.']);
  });

  it('words the rubric labels with the defects first', () => {
    const mark = (claim = '', question = '', defect = ''): RubricMark => ({
      claim,
      question,
      defect,
    });
    expect(rubricSummary('qa', [mark('R', 'Q1'), mark('N', '', 'G1'), mark('R')])).toBe(
      'G1 en el par 2 (fabricación). N en el par 2 (no respaldada). ' +
        'R en los pares 1 y 3 (respaldada). Q1 en el par 1 (pregunta pertinente).',
    );
    expect(rubricSummary('rag', [mark('P'), mark('P')])).toBe('P en los párrafos 1 y 2 (parcial).');
    expect(rubricSummary('rag', [mark()])).toBe('');
  });

  it('turns marks into stored labels and back, leaving out unlabelled units', () => {
    const marks: RubricMark[] = [
      { claim: 'R', question: 'Q1', defect: '' },
      { claim: '', question: '', defect: '' },
      { claim: '', question: '', defect: 'G1' },
    ];
    const labels = rubricLabels(marks);
    expect(labels).toEqual([
      { position: 1, claim: 'R', question: 'Q1', defect: null },
      { position: 3, claim: null, question: null, defect: 'G1' },
    ]);
    expect(rubricSummary('qa', rubricMarks(labels))).toBe(rubricSummary('qa', marks));
  });

  it('explains known errors and reports the status of unknown ones', () => {
    expect(errorMessage({ status: 409, code: 'CASE_EXPIRED', traceId: null })).toContain('venció');
    expect(errorMessage({ status: 500, code: 'UNEXPECTED', traceId: null })).toContain('500');
  });

  describe('timeLeft', () => {
    const at = Date.parse('2026-12-01T12:00:00Z');

    it('counts minutes, hours and days', () => {
      expect(timeLeft('2026-12-01T12:30:00Z', at)).toBe('30 min');
      expect(timeLeft('2026-12-01T15:05:00Z', at)).toBe('3 h 5 min');
      expect(timeLeft('2026-12-05T12:00:00Z', at)).toBe('4 días');
    });

    it('is null once the deadline passed', () => {
      expect(timeLeft('2026-12-01T11:59:00Z', at)).toBeNull();
    });
  });

  it('infers the case type from its protected section', () => {
    const base = { case_id: 'c' } as ReviewCase;
    expect(caseTypeOf(base)).toBe('qa');
    expect(caseTypeOf({ ...base, rag: {} as ReviewCase['rag'] })).toBe('rag');
    expect(caseTypeOf({ ...base, recommendation: {} as ReviewCase['recommendation'] })).toBe(
      'recommendation',
    );
  });

  it('labels selections and metrics, keeping unknown keys', () => {
    expect(selectionLabel('quota')).toBe('Cuota de baja visibilidad');
    expect(selectionLabel('other')).toBe('other');
    expect(selectionLabel(undefined)).toBe('—');
    expect(metricLabel('lambda_')).toContain('λ');
    expect(metricLabel('new_metric')).toBe('new_metric');
  });

  it('hints the justification rule before a choice', () => {
    expect(justificationHint('qa', [])).toBe('obligatoria para modificar o rechazar');
    expect(justificationHint('qa', ['PARTIAL_GENERATION'])).toBe('obligatoria');
  });
});

import {
  ComponentFixture,
  TestBed,
  discardPeriodicTasks,
  fakeAsync,
  tick,
} from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ReactiveFormsModule } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { NEVER, of, throwError } from 'rxjs';

import {
  CorpusAskPageComponent,
  REVIEW_POLL_MS,
  answerSegments,
  doiUrl,
} from './corpus-ask-page.component';
import { CorpusAskService } from '../../../domain/services/corpus-ask.service';
import { CorpusAnswer } from '../../../domain/entities/corpus-answer.interface';

const answer = (overrides: Partial<CorpusAnswer> = {}): CorpusAnswer => ({
  query: 'q',
  answer_text: 'Bias is measured [1] and audited [3].',
  blocks: [
    {
      cite_id: 'SYN-1',
      title: 'Synthetic fairness study',
      authors_mention: 'Doe et al.',
      authors_raw: null,
      year: '2024',
      doi_raw: '10.1234/syn.1',
    },
  ],
  used_refs_report: '[1] Synthetic fairness study',
  timing_ms: { search: 1, rerank: 1, generate: 1, total: 3 },
  ...overrides,
});

describe('answerSegments and doiUrl', () => {
  it('splits text and marks citations without a block', () => {
    expect(answerSegments('A [1] b [2]', 1)).toEqual([
      { kind: 'text', text: 'A ' },
      { kind: 'citation', citation: 1, resolved: true },
      { kind: 'text', text: ' b ' },
      { kind: 'citation', citation: 2, resolved: false },
    ]);
    expect(answerSegments('[0]', 3)).toEqual([{ kind: 'citation', citation: 0, resolved: false }]);
    expect(answerSegments('', 0)).toEqual([]);
  });

  it('links only DOI-shaped values', () => {
    expect(doiUrl('10.1234/syn.1')).toBe('https://doi.org/10.1234/syn.1');
    expect(doiUrl('javascript:alert(1)')).toBeNull();
    expect(doiUrl(null)).toBeNull();
  });
});

describe('CorpusAskPageComponent', () => {
  let fixture: ComponentFixture<CorpusAskPageComponent>;
  let component: CorpusAskPageComponent;
  let service: jasmine.SpyObj<CorpusAskService>;
  let title: jasmine.SpyObj<Title>;

  const el = () => fixture.nativeElement as HTMLElement;
  const ask = (question: string) => {
    component.query.setValue(question);
    el().querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };

  beforeEach(() => {
    service = jasmine.createSpyObj('CorpusAskService', ['ask', 'pollReview', 'toError']);
    title = jasmine.createSpyObj('Title', ['setTitle']);
    TestBed.configureTestingModule({
      declarations: [CorpusAskPageComponent],
      imports: [ReactiveFormsModule, FontAwesomeModule],
      providers: [
        { provide: CorpusAskService, useValue: service },
        { provide: Title, useValue: title },
      ],
    });
    fixture = TestBed.createComponent(CorpusAskPageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('sets the title and does not send a blank question', () => {
    expect(title.setTitle).toHaveBeenCalledWith('Ask the corpus');
    ask('   ');
    expect(service.ask).not.toHaveBeenCalled();
    expect(el().textContent).toContain('Write a question first.');
  });

  it('shows a released answer with linked citations and its sources', () => {
    service.ask.and.returnValue(of(answer()));
    ask('  How is bias measured?  ');

    expect(service.ask).toHaveBeenCalledWith('How is bias measured?');
    const citations = el().querySelectorAll('button.citation');
    expect(citations.length).toBe(1);
    expect(el().querySelector('.answer-text')!.textContent).toContain('[3]');
    expect(el().querySelector('#source-1')!.textContent).toContain('Synthetic fairness study');
    expect(el().querySelector('#source-1 a')!.getAttribute('href')).toBe(
      'https://doi.org/10.1234/syn.1',
    );
    expect(el().querySelector('.reviewed-note')).toBeNull();

    const source = el().querySelector('#source-1') as HTMLElement;
    spyOn(source, 'scrollIntoView');
    (citations[0] as HTMLButtonElement).click();
    expect(source.scrollIntoView).toHaveBeenCalled();
    expect(document.activeElement).toBe(source);
  });

  it('waits for the review, polls every 15 s and shows the released answer', fakeAsync(() => {
    service.ask.and.returnValue(of({ review_id: 'r', review_token: 't' }));
    service.pollReview.and.returnValues(of(null), of(answer()));
    ask('q');

    expect(el().querySelector('.review-note')).not.toBeNull();
    expect(el().querySelector('.ask-button')!.textContent).toContain('In review');
    tick(REVIEW_POLL_MS);
    fixture.detectChanges();
    expect(component.answer).toBeNull();
    tick(REVIEW_POLL_MS);
    fixture.detectChanges();

    expect(service.pollReview).toHaveBeenCalledTimes(2);
    expect(el().querySelector('.review-note')).toBeNull();
    expect(el().querySelector('.reviewed-note')).not.toBeNull();
    expect(el().querySelector('.corpus-answer')).not.toBeNull();
  }));

  it('a new question cancels a pending review wait', fakeAsync(() => {
    service.ask.and.returnValues(of({ review_id: 'r', review_token: 't' }), of(answer()));
    service.pollReview.and.returnValue(NEVER);
    ask('first');
    tick(REVIEW_POLL_MS);
    ask('second');
    fixture.detectChanges();

    expect(component.underReview).toBeFalse();
    expect(el().querySelector('.corpus-answer')).not.toBeNull();
    tick(REVIEW_POLL_MS * 2);
    expect(service.pollReview).toHaveBeenCalledTimes(1);
    discardPeriodicTasks();
  }));

  it('shows "Answer withheld" when the answer is denied or rejected', fakeAsync(() => {
    const denied = new HttpErrorResponse({ status: 403, error: { code: 'RAG_DENIED' } });
    service.ask.and.returnValue(of({ review_id: 'r', review_token: 't' }));
    service.pollReview.and.returnValue(throwError(() => denied));
    service.toError.and.returnValue({ kind: 'denied', message: 'Withheld by policy.' });
    ask('q');
    tick(REVIEW_POLL_MS);
    fixture.detectChanges();

    expect(service.toError).toHaveBeenCalledWith(denied);
    expect(el().querySelector('[role="alert"]')!.textContent).toContain('Answer withheld');
    expect(component.underReview).toBeFalse();
    expect(component.loading).toBeFalse();
  }));

  it('reports other failures without the withheld title', () => {
    service.ask.and.returnValue(throwError(() => new Error('x')));
    service.toError.and.returnValue({ kind: 'unexpected', message: 'Unexpected.' });
    ask('q');
    expect(el().querySelector('[role="alert"]')!.textContent).toContain('Could not get an answer');
  });

  it('says so when the answer has no sources', () => {
    service.ask.and.returnValue(of(answer({ answer_text: 'No sources.', blocks: [] })));
    ask('q');
    expect(el().textContent).toContain('The answer came without sources.');
  });
});

import { ReviewDatePipe, ReviewNumberPipe } from './review-format.pipes';

describe('review format pipes', () => {
  const date = new ReviewDatePipe();
  const number = new ReviewNumberPipe();

  it('formats a date with the locale and shows a dash when missing', () => {
    const local = new Date(2026, 11, 21, 17, 8).toISOString();
    expect(date.transform(local)).toMatch(/^21 dic\.? 2026, 17:08$/);
    expect(date.transform(new Date(2026, 11, 21, 0, 5).toISOString())).toContain('00:05');
    expect(date.transform(null)).toBe('—');
    expect(date.transform('not a date')).toBe('—');
  });

  it('formats numbers with a decimal comma and passes other values', () => {
    expect(number.transform(0.936)).toBe('0,936');
    expect(number.transform(1234.5)).toMatch(/1.?234,5/);
    expect(number.transform('prefix')).toBe('prefix');
    expect(number.transform(true)).toBe('Sí');
    expect(number.transform(false)).toBe('No');
    expect(number.transform(undefined)).toBe('—');
    expect(number.transform('')).toBe('—');
  });
});

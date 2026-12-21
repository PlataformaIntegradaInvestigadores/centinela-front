import { Pipe, PipeTransform } from '@angular/core';

const LOCALE = 'es-EC';
const dateFormat = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const numberFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 3 });

/** «21 dic 2026, 17:08» in the reviewer's time zone; a dash when absent or invalid. */
@Pipe({ name: 'reviewDate' })
export class ReviewDatePipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    const time = value ? Date.parse(value) : NaN;
    return Number.isNaN(time) ? '—' : dateFormat.format(time);
  }
}

/** Numbers with the locale's separators; non-numbers pass through and absent values are a dash. */
@Pipe({ name: 'reviewNumber' })
export class ReviewNumberPipe implements PipeTransform {
  transform(value: unknown): string {
    if (value === null || value === undefined || value === '') {
      return '—';
    }
    if (typeof value === 'boolean') {
      return value ? 'Sí' : 'No';
    }
    return typeof value === 'number' ? numberFormat.format(value) : String(value);
  }
}

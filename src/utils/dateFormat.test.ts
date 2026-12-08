import { afterEach, describe, expect, it } from 'vitest';
import {
  dateFieldOrder,
  formatDate,
  formatDateTime,
  formatTime,
  setDisplayLocale,
  usesTwelveHourClock,
} from './ukClinical';

afterEach(() => setDisplayLocale());

// A local time, so the result does not depend on the machine's time zone.
const when = new Date(2026, 11, 7, 18, 5).toISOString();

describe('dates and times follow the locale', () => {
  it('writes UK dates day first with a 24-hour clock', () => {
    setDisplayLocale('en-GB');
    expect(formatDate(when)).toBe('07/12/2026');
    expect(formatTime(when)).toBe('18:05');
    expect(formatDateTime(when)).toBe('07/12/2026 18:05');
    expect(dateFieldOrder()).toBe('dmy');
    expect(usesTwelveHourClock()).toBe(false);
  });

  it('writes US dates month first with AM and PM', () => {
    setDisplayLocale('en-US');
    expect(formatDate(when)).toBe('12/07/2026');
    expect(formatTime(when)).toMatch(/^06:05\s?PM$/);
    expect(dateFieldOrder()).toBe('mdy');
    expect(usesTwelveHourClock()).toBe(true);
  });

  it('knows year-first locales', () => {
    setDisplayLocale('sv-SE');
    expect(dateFieldOrder()).toBe('ymd');
    expect(formatDate(when)).toBe('2026-12-07');
  });

  it('shows a plain date such as a date of birth on the same day in every time zone', () => {
    setDisplayLocale('en-GB');
    expect(formatDate('1990-05-01')).toBe('01/05/1990');
    setDisplayLocale('en-US');
    expect(formatDate('1990-05-01')).toBe('05/01/1990');
  });

  it('shows a dash for an invalid date', () => {
    expect(formatDate('not a date')).toBe('—');
    expect(formatTime('not a date')).toBe('—');
  });
});

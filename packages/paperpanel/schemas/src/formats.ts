// The only JSON Schema format the contracts use. Own implementation (no ajv-formats) so the
// Node validators and the precompiled browser validators behave identically.

const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[Tt ](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:([Zz])|([+-])(\d{2}):(\d{2}))$/;
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Proleptic Gregorian leap year (year 0 is a leap year). Pure arithmetic: Date.UTC maps 0–99 to 1900–1999. */
function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

/**
 * RFC 3339 date-time with a mandatory offset, e.g. 2026-11-13T20:30:00Z.
 * A leap second (:60) is only accepted when it falls on 23:59:60 UTC, as in ajv-formats.
 */
export function isDateTime(value: string): boolean {
  const m = DATE_TIME.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);
  if (month < 1 || month > 12 || day < 1) return false;
  const maxDay = month === 2 && isLeapYear(year) ? 29 : DAYS[month - 1]!;
  if (day > maxDay) return false;
  if (hour > 23 || minute > 59 || second > 60) return false;
  let offsetMinutes = 0;
  if (m[7] === undefined) {
    const oh = Number(m[9]);
    const om = Number(m[10]);
    if (oh > 23 || om > 59) return false;
    offsetMinutes = (m[8] === '+' ? 1 : -1) * (oh * 60 + om);
  }
  if (second === 60) {
    // Local time minus offset = UTC; the leap second must be the last second of the UTC day.
    const utcMinutes = (((hour * 60 + minute - offsetMinutes) % 1440) + 1440) % 1440;
    if (utcMinutes !== 23 * 60 + 59) return false;
  }
  return true;
}

export const contractFormats = { 'date-time': isDateTime } as const;

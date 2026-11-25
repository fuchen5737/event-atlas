import { FormatRegistry, Type } from "@sinclair/typebox";

// Internal to the schema package: `index.ts` re-exports `project-schema.ts`
// wholesale, so these live here to stay off the public surface.

// Mirrors the grammar `parseTime` accepts in `@event-atlas/core`: a date, or a
// date plus time with optional seconds, milliseconds and timezone. The two
// implementations must stay in lockstep; validation rejects a value that the
// indexer would otherwise throw on. `packages/core/src/seam.test.ts` pins the
// pair together with a probe table.
const PROJECT_TIME = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?)?$/;

function daysInMonth(year: number, month: number): number {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/**
 * Returns the epoch milliseconds for a project time string, or `null` when the
 * value is outside the accepted grammar. The calendar and clock ranges match
 * `parseTime`; a `null` here is exactly what `parseTime` would throw on.
 */
export function projectTimeMillis(value: string): number | null {
  const match = PROJECT_TIME.exec(value);
  if (!match) return null;
  const [, y, mo, d, h = "0", mi = "0", s = "0", ms = "0", zone] = match;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  const hour = Number(h);
  const minute = Number(mi);
  const second = Number(s);
  const millis = Number(ms.padEnd(3, "0"));
  if (year < 1 || year > 9999) return null;
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;

  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, millis);
  let stamp = date.getTime();

  if (zone && zone !== "Z") {
    const sign = zone.startsWith("-") ? -1 : 1;
    const [zoneHour, zoneMinute] = zone.slice(1).split(":").map(Number);
    if (zoneHour > 23 || zoneMinute > 59) return null;
    stamp -= sign * (zoneHour * 60 + zoneMinute) * 60_000;
  }
  return stamp;
}

const PROJECT_TIME_FORMAT = "event-atlas-project-time";

FormatRegistry.Set(PROJECT_TIME_FORMAT, (value) => projectTimeMillis(value) !== null);

/** A project time string: a TypeBox refinement over the `parseTime` grammar. */
export const ProjectTimeSchema = Type.String({ minLength: 1, format: PROJECT_TIME_FORMAT });

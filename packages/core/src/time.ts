const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?)?$/;

export class AtlasTimeError extends Error {
  constructor(readonly input: string | number, reason: string) {
    super(`Invalid project time ${JSON.stringify(input)}: ${reason}`);
    this.name = "AtlasTimeError";
  }
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function parseTime(input: string | number): number {
  if (typeof input === "number") {
    if (!Number.isFinite(input)) throw new AtlasTimeError(input, "must be a finite number");
    return input;
  }

  const match = ISO.exec(input);
  if (!match) throw new AtlasTimeError(input, "expected ISO 8601 date or datetime");

  const [, y, mo, d, h = "0", mi = "0", s = "0", ms = "0", zone] = match;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  const hour = Number(h);
  const minute = Number(mi);
  const second = Number(s);
  const millis = Number(ms.padEnd(3, "0"));

  if (year < 1 || year > 9999) throw new AtlasTimeError(input, "year must be 0001–9999");
  if (month < 1 || month > 12) throw new AtlasTimeError(input, "month must be 01–12");
  if (day < 1 || day > daysInMonth(year, month)) throw new AtlasTimeError(input, "day is out of range");
  if (hour > 23 || minute > 59 || second > 59) throw new AtlasTimeError(input, "time is out of range");

  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, millis);
  let stamp = date.getTime();

  if (zone && zone !== "Z") {
    const sign = zone.startsWith("-") ? -1 : 1;
    const [zoneHour, zoneMinute] = zone.slice(1).split(":").map(Number);
    if (zoneHour > 23 || zoneMinute > 59) throw new AtlasTimeError(input, "timezone offset is out of range");
    stamp -= sign * (zoneHour * 60 + zoneMinute) * 60_000;
  }

  return stamp;
}

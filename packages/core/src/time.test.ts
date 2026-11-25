import { describe, expect, test } from "vitest";

import { AtlasTimeError, parseTime } from "./time.js";

describe("parseTime", () => {
  test("parses a date-only ISO string as UTC midnight", () => {
    expect(parseTime("2020-02-29")).toBe(Date.UTC(2020, 1, 29));
  });

  test("parses time, milliseconds and timezone offset", () => {
    expect(parseTime("2020-01-01T08:00:00.500+08:00")).toBe(Date.UTC(2020, 0, 1, 0, 0, 0, 500));
  });

  test("keeps numeric epoch input", () => {
    expect(parseTime(123456789)).toBe(123456789);
  });

  test("rejects an impossible calendar date", () => {
    expect(() => parseTime("2021-02-29")).toThrow(AtlasTimeError);
  });

  test("rejects BCE and malformed years", () => {
    expect(() => parseTime("-0001-01-01")).toThrow(AtlasTimeError);
    expect(() => parseTime("120-01-01")).toThrow(AtlasTimeError);
  });
});

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  backupSchema,
  calculate,
  cutoff,
  defaults,
  inCutoff,
  isTaxCutoff,
  isTaxPayday,
  minutes,
  parseTime,
  periods,
  shiftSchema,
  sum,
  type Shift,
} from "./domain";
const shift = (time_out: string, regular = 600): Shift => ({
  date: "2026-12-08",
  time_in: "07:00",
  time_out,
  regular,
  overtime_rate: 93,
  regular_end: "15:30",
  note: "",
});
const sql = readFileSync("drizzle/migrations/0000_pay_ledger_private_records.sql", "utf8");
const seed = [
  ...sql.matchAll(/\('(2026-\d{2}-\d{2})','(\d{2}:\d{2})','(\d{2}:\d{2})',(\d+),'([^']*)'\)/g),
].map((m) =>
  shiftSchema.parse({
    date: m[1],
    time_in: m[2],
    time_out: m[3],
    regular: Number(m[4]),
    note: m[5],
    overtime_rate: 93,
    regular_end: "15:30",
  }),
);
describe("Payroll rules", () => {
  it("defaults to PHP 600, 07:00, 15:30, and PHP 93/hour", () =>
    expect(defaults).toEqual({
      daily_salary: 600,
      time_in: "07:00",
      regular_end: "15:30",
      overtime_rate: 93,
      time_format: "12",
    }));
  it.each([
    ["15:30", 600],
    ["17:30", 786],
    ["18:30", 879],
    ["19:30", 972],
    ["20:30", 1065],
  ])("%s pays PHP %s", (time, amount) => expect(calculate(shift(time)).total).toBe(amount));
  it("calculates partial overtime by minute", () =>
    expect(calculate(shift("15:45"))).toEqual({
      overtimeMinutes: 15,
      overtime: 23.25,
      total: 623.25,
    }));
  it("preserves the explicitly set half-day rate", () =>
    expect(calculate({ ...shift("15:30", 300), time_in: "13:00" }).total).toBe(300));
  it("preserves the explicitly set holiday rate", () =>
    expect(calculate(shift("15:30", 1200)).total).toBe(1200));
  it("does not infer a holiday rate", () =>
    expect(calculate({ ...shift("15:30"), date: "2026-11-30" }).total).toBe(600));
  it("preserves stored overtime rates when defaults change", () =>
    expect(calculate({ ...shift("17:30"), overtime_rate: 100 }).total).toBe(800));
  it("first cutoff is paid on the 25th", () =>
    expect(cutoff("2026-12-15")).toEqual({
      start: "2026-12-01",
      end: "2026-12-15",
      payday: "2026-12-25",
    }));
  it("second cutoff is paid on the next month 10th", () =>
    expect(cutoff("2026-11-20")).toEqual({
      start: "2026-11-16",
      end: "2026-11-30",
      payday: "2026-12-10",
    }));
  it("rolls December payday into next year", () =>
    expect(cutoff("2026-12-31").payday).toBe("2027-01-10"));
  it("applies tax only when the cutoff payday falls on the 10th", () => {
    expect(isTaxCutoff("2026-11-20")).toBe(true);
    expect(isTaxCutoff("2026-12-15")).toBe(false);
    expect(isTaxPayday("2027-01-10")).toBe(true);
    expect(isTaxPayday("2027-01-25")).toBe(false);
  });
  it("imports exactly twelve unique actual shifts", () => {
    expect(seed).toHaveLength(12);
    expect(new Set(seed.map((s) => s.date)).size).toBe(12);
    expect(seed.some((s) => s.date === "2026-12-08")).toBe(false);
  });
  it("November total is exactly PHP 4272", () =>
    expect(sum(inCutoff(seed, "2026-11-20"))).toBe(4272));
  it("December starts at PHP 4809 without November earnings", () =>
    expect(sum(inCutoff(seed, "2026-12-08"))).toBe(4809));
  it("resets the balance when the next cutoff starts", () =>
    expect(sum(inCutoff(seed, "2026-12-16"))).toBe(0));
  it("lists only recorded cutoffs newest first", () =>
    expect(periods(seed).map((p) => p.start)).toEqual(["2026-12-01", "2026-11-16"]));
  it("recalculates totals after editing a shift", () =>
    expect(
      sum(
        inCutoff(
          seed.map((s) => (s.date === "2026-12-07" ? { ...s, time_out: "18:30" } : s)),
          "2026-12-08",
        ),
      ),
    ).toBe(4902));
  it("recalculates totals after deleting a shift", () =>
    expect(
      sum(
        inCutoff(
          seed.filter((s) => s.date !== "2026-12-07"),
          "2026-12-08",
        ),
      ),
    ).toBe(4023));
  it("returns shifts newest first", () =>
    expect(inCutoff(seed, "2026-12-08").map((s) => s.date)).toEqual([
      "2026-12-07",
      "2026-12-05",
      "2026-12-04",
      "2026-12-03",
      "2026-12-02",
      "2026-12-01",
    ]));
  it("rejects duplicate backup dates", () =>
    expect(
      backupSchema.safeParse({
        version: 1,
        settings: defaults,
        shifts: [shift("17:30"), shift("18:30")],
      }).success,
    ).toBe(false));
  it("rejects invalid dates and negative rates", () => {
    expect(shiftSchema.safeParse({ ...shift("17:30"), date: "2026-02-30" }).success).toBe(false);
    expect(shiftSchema.safeParse(shift("17:30", -1)).success).toBe(false);
  });
  it("rejects a time out before time in", () =>
    expect(shiftSchema.safeParse(shift("06:30")).success).toBe(false));
  it("accepts direct time-out entry without losing minutes", () => {
    expect(parseTime("5:45 PM")).toBe("17:45");
    expect(parseTime("17:45")).toBe("17:45");
    expect(parseTime("25:00")).toBeNull();
    expect(minutes("15:30")).toBe(930);
  });
});

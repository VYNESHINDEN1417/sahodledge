import type { Shift } from "./domain";
const s = (date: string, time_in: string, time_out: string, regular = 600, note = ""): Shift => ({
  date,
  time_in,
  time_out,
  regular,
  overtime_rate: 93,
  regular_end: "15:30",
  note,
});
// Built-in copy of the initial shifts so the app loads on any host without backend variables.
export const fallbackSeed: Shift[] = [
  s("2026-12-07", "07:00", "17:30"),
  s("2026-12-05", "07:00", "17:30"),
  s("2026-12-04", "07:00", "17:30"),
  s("2026-12-03", "07:00", "17:30"),
  s("2026-12-02", "07:00", "17:30"),
  s("2026-12-01", "07:00", "18:30"),
  s("2026-11-30", "07:00", "15:30", 1200, "Double-pay holiday"),
  s("2026-11-28", "07:00", "17:30"),
  s("2026-11-27", "07:00", "17:30"),
  s("2026-11-26", "07:00", "15:30"),
  s("2026-11-25", "13:00", "15:30", 300, "Half-day"),
  s("2026-11-20", "07:00", "15:30"),
];

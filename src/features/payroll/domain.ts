import { z } from "zod";
export const settingsSchema = z.object({
  daily_salary: z.number().min(0).max(1000000),
  overtime_rate: z.number().min(0).max(1000000),
  time_in: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  regular_end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  time_format: z.enum(["12", "24"]),
  multi_shift_enabled: z.boolean().default(false),
  monthly_tax_deduction: z.number().min(0).max(1000000).default(308),
});
export type Settings = z.infer<typeof settingsSchema>;
export const defaults: Settings = {
  daily_salary: 600,
  overtime_rate: 93,
  time_in: "07:00",
  regular_end: "15:30",
  time_format: "12",
  multi_shift_enabled: false,
  monthly_tax_deduction: 308,
};
export const shiftSchema = z
  .object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine(
        (v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
        "Invalid date",
      ),
    time_in: settingsSchema.shape.time_in,
    time_out: settingsSchema.shape.time_in,
    regular: z.number().min(0).max(1000000),
    overtime_rate: settingsSchema.shape.overtime_rate,
    regular_end: settingsSchema.shape.regular_end,
    note: z.string().max(200),
  })
  .refine((s) => s.time_out >= s.time_in, "Time out must be after time in");
export type Shift = z.infer<typeof shiftSchema>;
export const backupSchema = z
  .object({
    version: z.literal(1),
    settings: settingsSchema,
    shifts: z.array(shiftSchema).max(10000),
  })
  .refine(
    (v) => new Set(v.shifts.map((s) => `${s.date}:${s.time_in}`)).size === v.shifts.length,
    "Backup contains duplicate shifts with the same date and time-in",
  );
export const minutes = (t: string) => {
  const [h = 0, m = 0] = t.split(":").map(Number);
  return h * 60 + m;
};
export function calculate(s: Shift) {
  const overtimeMinutes = Math.max(
    0,
    minutes(s.time_out) - Math.max(minutes(s.regular_end), minutes(s.time_in)),
  );
  const overtime = Math.round(((overtimeMinutes * s.overtime_rate) / 60) * 100) / 100;
  return { overtimeMinutes, overtime, total: Math.round((s.regular + overtime) * 100) / 100 };
}
export function manilaToday() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
export function cutoff(date: string) {
  const [year = 2026, month = 1, day = 1] = date.split("-").map(Number);
  const endDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const first = day <= 15;
  const stamp = (y: number, m: number, d: number) =>
    `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return {
    start: stamp(year, month, first ? 1 : 16),
    end: stamp(year, month, first ? 15 : endDay),
    payday: first
      ? stamp(year, month, 25)
      : stamp(month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1, 10),
  };
}
export const isTaxPayday = (payday: string) => /^\d{4}-\d{2}-10$/.test(payday);
export const isTaxCutoff = (date: string) => isTaxPayday(cutoff(date).payday);
export const inCutoff = (shifts: Shift[], date: string) => {
  const c = cutoff(date);
  return shifts
    .filter((s) => s.date >= c.start && s.date <= c.end)
    .sort((a, b) => b.date.localeCompare(a.date) || b.time_in.localeCompare(a.time_in));
};
export const sum = (shifts: Shift[]) =>
  Math.round(shifts.reduce((n, s) => n + calculate(s).total, 0) * 100) / 100;
export const money = (n: number) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
  }).format(n);
export const dateLabel = (
  d: string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" },
) =>
  new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(
    new Date(`${d}T00:00:00Z`),
  );
export function timeLabel(t: string, format = "12") {
  if (format === "24") return t;
  const h = Math.floor(minutes(t) / 60);
  return `${h % 12 || 12}:${String(minutes(t) % 60).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}
export function parseTime(value: string) {
  const shorthand: Record<string, string> = {
    "3": "15:30",
    "5": "17:30",
    "6": "18:30",
    "7": "19:30",
  };
  const trimmed = value.trim();
  if (shorthand[trimmed]) return shorthand[trimmed];
  const match = trimmed.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!match) return null;
  let h = Number(match[1]);
  const m = Number(match[2] ?? 0);
  const suffix = match[3]?.toLowerCase();
  if (m > 59 || h > 23 || (suffix && (h < 1 || h > 12))) return null;
  if (suffix) h = (h % 12) + (suffix === "pm" ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
export function periods(shifts: Shift[]) {
  return [...new Set(shifts.map((s) => cutoff(s.date).start))]
    .sort()
    .reverse()
    .map((start) => ({ ...cutoff(start), shifts: inCutoff(shifts, start) }));
}

import { Suspense, useEffect, useRef, useState } from "react";
import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import {
  Home,
  Wallet,
  Receipt,
  Settings as SettingsIcon,
  Plus,
  ChevronRight,
  ChevronDown,
  ClipboardList,
  Download,
  CalendarDays,
  Clock3,
  ArrowLeft,
  Check,
  Pencil,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import {
  backupSchema,
  defaults,
  calculate,
  cutoff,
  dateLabel,
  inCutoff,
  isTaxPayday,
  manilaToday,
  money,
  parseTime,
  periods,
  settingsSchema,
  shiftSchema,
  sum,
  timeLabel,
  type Settings,
  type Shift,
} from "./domain";
export type View = "home" | "payrolls" | "completed" | "settings";
const SINGLE_USER_ID = "00000000-0000-4000-8000-000000000001";
function manilaClockMinutes() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}
function manilaTimeSuffix() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  const second = parts.find((part) => part.type === "second")?.value ?? "00";
  return `${hour}-${minute}-${second}`;
}
function millisecondsUntilManilaMidnight() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === "year")?.value ?? 0);
  const month = Number(parts.find((part) => part.type === "month")?.value ?? 1);
  const day = Number(parts.find((part) => part.type === "day")?.value ?? 1);
  const nextMidnightUtc = Date.UTC(year, month - 1, day + 1) - 8 * 60 * 60 * 1000;
  return Math.max(1, nextMidnightUtc - Date.now());
}
const sharedLedgerQuery = queryOptions({
  queryKey: ["ledger", SINGLE_USER_ID],
  staleTime: 30_000,
  refetchOnWindowFocus: false,
  retry: 1,
  retryDelay: 500,
  queryFn: async () => {
    const [shiftsResult, settingsResult, finalSalariesResult] = await Promise.all([
      supabase
        .from("payroll_shifts")
        .select("date,time_in,time_out,regular,overtime_rate,regular_end,note")
        .eq("user_id", SINGLE_USER_ID)
        .order("date", { ascending: false })
        .order("time_in", { ascending: false }),
      supabase.from("payroll_settings").select("*").eq("user_id", SINGLE_USER_ID).maybeSingle(),
      supabase.from("payroll_final_salaries").select("cutoff_start,amount,note").eq("user_id", SINGLE_USER_ID),
    ]);
    if (shiftsResult.error) throw shiftsResult.error;
    if (settingsResult.error) throw settingsResult.error;
    if (finalSalariesResult.error) throw finalSalariesResult.error;

    let settingsRow = settingsResult.data;
    if (!settingsRow) {
      const { data, error } = await supabase
        .from("payroll_settings")
        .upsert({ ...defaults, user_id: SINGLE_USER_ID }, { onConflict: "user_id" })
        .select("*")
        .single();
      if (error) throw error;
      settingsRow = data;
    }

    return {
      shifts: shiftsResult.data.map((shift) => shiftSchema.parse(shift)),
      settings: settingsSchema.parse(settingsRow),
      finalSalaries: finalSalariesResult.data ?? [],
    };
  },
});
export function PayrollApp({ view }: { view: View }) {
  const { data } = useSuspenseQuery(sharedLedgerQuery);
  return (
    <Suspense fallback={<Loading />}>
      <Ledger
        view={view}
        shifts={data.shifts}
        settings={data.settings}
        finalSalaries={data.finalSalaries}
        user={{ id: SINGLE_USER_ID }}
        ready
      />
    </Suspense>
  );
}
export function Loading() {
  return (
    <div className="loading-page">
      <p>Loading your payroll…</p>
    </div>
  );
}
export function PayrollError({ error }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="loading-page">
      <h1>Payroll couldn’t load</h1>
      <p>{error instanceof Error ? error.message : typeof error === "object" && error !== null && "message" in error ? String(error.message) : JSON.stringify(error)}</p>
      <Button onClick={() => router.invalidate()}>Try again</Button>
    </div>
  );
}
export const PayrollNotFound = () => <div className="loading-page">Payroll not found.</div>;
function Ledger({
  view,
  shifts,
  settings,
  finalSalaries,
  user,
  ready,
}: {
  view: View;
  shifts: Shift[];
  settings: Settings;
  finalSalaries: Array<{ cutoff_start: string; amount: number | string; note: string }>;
  user: { id: string } | null;
  ready: boolean;
}) {
  const qc = useQueryClient();
  const [today, setToday] = useState(manilaToday);
  const [clockMinutes, setClockMinutes] = useState(manilaClockMinutes);
  const [date, setDate] = useState(today);
  const [timeIn, setTimeIn] = useState(settings.time_in);
  const [timeOut, setTimeOut] = useState("");
  const [customTimeOpen, setCustomTimeOpen] = useState(false);
  const [customTimeValue, setCustomTimeValue] = useState("17:30");
  const [regular, setRegular] = useState(settings.daily_salary);
  const [note, setNote] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<Shift | null>(null);
  const [editing, setEditing] = useState(false);
  const [period, setPeriod] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState(settings);
  const [confirm, setConfirm] = useState<{
    title: string;
    description: string;
    run: () => Promise<void>;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const captureRef = useRef<HTMLElement>(null);
  const [savingImage, setSavingImage] = useState(false);
  const [submittedShiftDate, setSubmittedShiftDate] = useState<string | null>(null);
  const [backgroundMode, setBackgroundMode] = useState<"image" | "black">(() => {
    if (typeof window === "undefined") return "black";
    return window.localStorage.getItem("sahod-ledger-background-v2") === "image" ? "image" : "black";
  });
  useEffect(() => {
    document.body.classList.toggle("custom-background-image", backgroundMode === "image");
    window.localStorage.setItem("sahod-ledger-background-v2", backgroundMode);
  }, [backgroundMode]);
  useEffect(() => {
    const timer = setInterval(() => {
      setToday(manilaToday());
      setClockMinutes(manilaClockMinutes());
    }, 15000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setToday(manilaToday());
      setClockMinutes(manilaClockMinutes());
    }, millisecondsUntilManilaMidnight());
    return () => window.clearTimeout(timer);
  }, [today]);
  useEffect(() => {
    setDate(today);
    setTimeOut("");
    setExpanded(false);
  }, [today]);
  useEffect(() => {
    setDraft(settings);
  }, [settings]);
  const current = inCutoff(shifts, today);
  const c = cutoff(today);
  const isTaxCutoff = isTaxPayday(c.payday);
  const deductionForPayday = (payday: string) =>
    !isTaxPayday(payday) ? 0 : payday < today ? 308 : settings.monthly_tax_deduction;
  const latest = current[0];
  const todayShifts = shifts.filter((s) => s.date === today);
  const activeShift = shifts.find((s) => s.date === date);
  const recordingWindowOpen = clockMinutes >= 15 * 60;
  const hasSavedShiftForDate = Boolean(activeShift) || submittedShiftDate === date;
  const canRecordShift = recordingWindowOpen && (!hasSavedShiftForDate || settings.multi_shift_enabled);
  const otTime = parseTime(timeOut);
  const preview =
    otTime && otTime >= timeIn
      ? {
          date,
          time_in: timeIn,
          time_out: otTime,
          regular,
          overtime_rate: activeShift?.overtime_rate ?? settings.overtime_rate,
          regular_end: activeShift?.regular_end ?? settings.regular_end,
          note,
        }
      : null;
  const breakdown = preview ?? activeShift ?? null;
  const mutate = async (fn: () => Promise<void>, message: string) => {
    setPending(true);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ["ledger"] });
      setNotice(message);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Unable to save. Please try again.");
    } finally {
      setPending(false);
    }
  };
  const requireUser = () => true;
  const saveShift = async (s: Shift) => {
    await mutate(async () => {
      if (editing && selected) {
        const { error } = await supabase
          .from("payroll_shifts")
          .update(s)
          .eq("user_id", user.id)
          .eq("date", selected.date)
          .eq("time_in", selected.time_in);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("payroll_shifts")
          .insert({ ...s, user_id: user.id });
        if (error) throw error;
      }
      if (!editing) setSubmittedShiftDate(s.date);
      setTimeOut("");
      setSelected(null);
      setEditing(false);
    }, "Shift saved.");
  };
  const submit = () => {
    if (!recordingWindowOpen) {
      setNotice("Shift recording opens at 3:00 PM Manila time.");
      return;
    }
    if (!requireUser()) return;
    if (!preview) {
      setNotice("Enter a valid time out, for example 5:30 PM.");
      return;
    }
    const result = shiftSchema.safeParse(preview);
    if (!result.success) {
      setNotice(result.error.issues[0]?.message ?? "Check your shift.");
      return;
    }
    const duplicateStart = shifts.some(
      (s) =>
        s.date === date &&
        s.time_in === timeIn &&
        (!editing || !selected || s.date !== selected.date || s.time_in !== selected.time_in),
    );
    if (duplicateStart) {
      setNotice("A shift with this time-in is already recorded for this date.");
      return;
    }
    if (activeShift && !settings.multi_shift_enabled && !editing) {
      setNotice("A shift is already recorded for this date. Enable multi-shift recording in Settings to add another.");
      return;
    }
    void saveShift(result.data);
  };
  const edit = (s: Shift) => {
    setDate(s.date);
    setTimeIn(s.time_in);
    setTimeOut(timeLabel(s.time_out));
    setRegular(s.regular);
    setNote(s.note);
    setExpanded(true);
    setEditing(true);
    setSelected(s);
  };
  const saveDashboardImage = async () => {
    if (savingImage) return;
    setSavingImage(true);
    try {
      const { downloadReceipt } = await import("./image");
      await downloadReceipt(
        {
          todayTotal: sum(todayShifts),
          accumulated: sum(current),
          accumulatedDate: latest?.date ?? today,
          start: c.start,
          end: c.end,
          payday: c.payday,
          date,
          shifts: preview ? [preview] : date === today ? todayShifts : activeShift ? [activeShift] : [],
          defaultTimeIn: settings.time_in,
          timeFormat: settings.time_format,
          includeBackground: backgroundMode === "image",
          breakdownLabel: date === today ? "Today's breakdown" : breakdown ? "Shift details" : "Today",
        },
        `payroll-${today}-${manilaTimeSuffix()}.png`,
      );
      setNotice("Payroll image saved.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to save the payroll image.");
    } finally {
      setSavingImage(false);
    }
  };
  const downloadBackup = () => {
    const blob = new Blob([JSON.stringify({ version: 1, settings, shifts }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pay-ledger-backup.json";
    a.click();
    URL.revokeObjectURL(url);
  };
  const restore = async (file: File) => {
    try {
      const parsed = backupSchema.parse(JSON.parse(await file.text()));
      setConfirm({
        title: "Restore this backup?",
        description: `Replace your records and settings with ${parsed.shifts.length} shifts from this backup?`,
        run: async () => {
          await mutate(async () => {
            const { error } = await supabase.rpc("restore_payroll", { payload: parsed });
            if (error) throw error;
          }, "Backup restored.");
        },
      });
    } catch {
      setNotice("Invalid backup. Select a Sahod Ledger JSON backup with unique, valid shifts.");
    }
  };
  const shiftList = (list: Shift[]) => {
    const entries: Array<
      | { kind: "shift"; date: string; key: string; shift: Shift }
      | { kind: "sunday"; date: string; key: string }
    > = list.map((shift) => ({
      kind: "shift",
      date: shift.date,
      key: `${shift.date}-${shift.time_in}`,
      shift,
    }));

    if (list.length > 0) {
      const dates = list.map((shift) => shift.date).sort();
      const cursor = new Date(`${dates[0]}T12:00:00Z`);
      const last = new Date(`${dates[dates.length - 1]}T12:00:00Z`);
      while (cursor <= last) {
        if (cursor.getUTCDay() === 0) {
          const sunday = cursor.toISOString().slice(0, 10);
          const hasSundayShift = list.some((shift) => shift.date === sunday);
          if (!hasSundayShift) {
            entries.push({ kind: "sunday", date: sunday, key: `sunday-${sunday}` });
          }
        }
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }
    }

    entries.sort((a, b) =>
      b.date.localeCompare(a.date) ||
      (a.kind === "sunday" ? -1 : b.kind === "sunday" ? 1 : b.shift.time_in.localeCompare(a.shift.time_in)),
    );

    return list.length ? (
      <div className="shift-list">
        {entries.map((entry) =>
          entry.kind === "sunday" ? (
            <div className="sunday-separator" key={entry.key} role="separator">
              <span>Sunday</span>
            </div>
          ) : (
            <Button
              key={entry.key}
              variant="shift"
              className={new Date(`${entry.shift.date}T12:00:00Z`).getUTCDay() === 0 ? "sunday-shift" : ""}
              onClick={() => {
                setEditing(false);
                setSelected(entry.shift);
              }}
            >
              <span className="shift-date">
                <strong>{dateLabel(entry.shift.date, { month: "short", day: "numeric" })}</strong>
                <small className="shift-weekday">{dateLabel(entry.shift.date, { weekday: "long" })}</small>
                <span>
                  {timeLabel(entry.shift.time_in, settings.time_format)} <span className="dash">–</span>{" "}
                  {timeLabel(entry.shift.time_out, settings.time_format)}
                  {entry.shift.note && <em>{entry.shift.note}</em>}
                </span>
              </span>
              <span className="shift-amount">
                {money(calculate(entry.shift).total)}
                <ChevronRight />
              </span>
            </Button>
          ),
        )}
      </div>
    ) : (
      <div className="empty-state">
        <Clock3 />
        <p>No shifts recorded in this cutoff.</p>
      </div>
    );
  };
  return (
    <div className={`app-shell ${view === "home" ? "home-view" : ""}`}>
      <main className="main-content" ref={captureRef}>
        {view === "home" && (
          <>
            <div className="page-heading">
              <h1>Payroll</h1>
              {isTaxCutoff && (
                <div className="tax-banner tax-banner-header" role="note" aria-label="Tax applies to this cutoff">
                  <span aria-hidden="true">⚠</span> Tax!!!!
                </div>
              )}
            </div>
            <section className="earnings-panel" aria-label="Earnings">
              <div className="earnings-inner">
                <p className="earnings-label">TODAY’S EARNINGS</p>
                <div className="daily-amount">{money(sum(todayShifts))}</div>
                <div className="earnings-divider" />
                <p className="accumulated-label">
                  OVERALL ACCUMULATED{" "}
                  <span>
                    ·{" "}
                    {latest ? dateLabel(latest.date).toUpperCase() : dateLabel(today).toUpperCase()}
                  </span>
                </p>
                <div className="accumulated-amount">{money(sum(current))}</div>
              </div>
            </section>
            <div className={`cutoff-line ${activeShift && !settings.multi_shift_enabled ? "cutoff-line-compact" : ""}`}>
              <span>
                <CalendarDays />
                {dateLabel(c.start, { month: "short", day: "numeric" })} – {dateLabel(c.end)}
              </span>
              <span>
                Payday <strong>{dateLabel(c.payday, { month: "short", day: "numeric" })}</strong>
              </span>
            </div>
            {canRecordShift && (
              <section className="entry-section">
                <div className="section-eyebrow">RECORD A SHIFT</div>
                <div className="time-entry-group">
                  <div className="time-entry time-shortcut-row">
                    {[
                      { label: "3", value: "3" },
                      { label: "5", value: "5" },
                      { label: "6", value: "6" },
                    ].map((shortcut) => (
                      <Button
                        key={shortcut.label}
                        type="button"
                        variant="outline"
                        className={`time-preset ${timeOut === shortcut.value ? "time-preset-active" : ""}`}
                        aria-label={`Set time out to ${shortcut.label}:30 PM`}
                        aria-pressed={timeOut === shortcut.value}
                        onClick={() => setTimeOut(shortcut.value)}
                      >
                        {shortcut.label}
                      </Button>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      className="custom-time-trigger"
                      aria-label="Enter custom time"
                      onClick={() => {
                        setCustomTimeValue(timeOut === "3" || timeOut === "5" || timeOut === "6" ? "" : timeOut);
                        setCustomTimeOpen(true);
                      }}
                    >
                      <Plus />
                    </Button>
                  </div>
                  <Button
                    variant="default"
                    className="record-shift-submit"
                    onClick={submit}
                    disabled={pending || !ready}
                  >
                    <Check />
                    Record shift
                  </Button>
                </div>
                <Button
                  variant="ghost"
                  className="entry-options"
                  onClick={() => setExpanded(!expanded)}
                >
                  <span>
                    Time-in: {timeLabel(timeIn, settings.time_format)} <span>·</span> Date:{" "}
                    {date === today ? "Today" : dateLabel(date, { month: "short", day: "numeric" })}
                  </span>
                  <ChevronDown className={expanded ? "rotate-180" : ""} />
                </Button>
                {expanded && (
                  <div className="form-grid">
                    <label>
                      Date
                      <input
                        type="date"
                        value={date}
                        onChange={(e) => {
                          const found = shifts.find((s) => s.date === e.target.value);
                          setDate(e.target.value);
                          setTimeIn(found?.time_in ?? settings.time_in);
                          setRegular(found?.regular ?? settings.daily_salary);
                          setNote(found?.note ?? "");
                        }}
                      />
                    </label>
                    <label>
                      Time in
                      <input type="time" value={timeIn} onChange={(e) => setTimeIn(e.target.value)} />
                    </label>
                    <label>
                      Regular salary (PHP)
                      <input
                        type="number"
                        min="0"
                        value={regular}
                        onChange={(e) => setRegular(Number(e.target.value))}
                      />
                    </label>
                    <label>
                      Rate note
                      <input
                        value={note}
                        placeholder="Holiday / half-day"
                        onChange={(e) => setNote(e.target.value)}
                      />
                    </label>
                  </div>
                )}
              </section>
            )}
            <section className={`breakdown-section ${activeShift && !settings.multi_shift_enabled ? "breakdown-section-raised" : ""}`}>
              <div className="section-heading">
                <h2>Pay breakdown</h2>
                <span>{date === today ? "TODAY’S BREAKDOWN" : breakdown ? "SHIFT DETAILS" : "TODAY"}</span>
              </div>
              <Breakdown
                shifts={preview ? [preview] : date === today ? todayShifts : activeShift ? [activeShift] : []}
                date={date}
                settings={settings}
              />
            </section>
            {shifts.length > 0 && (
              <Button
                variant="outline"
                className="save-image-control"
                onClick={saveDashboardImage}
                disabled={savingImage}
              >
                <Download />
                {savingImage ? "Preparing image…" : "Save image"}
              </Button>
            )}
          </>
        )}
        {view === "payrolls" && (
          <>
            <div className="page-heading">
              <h1>Payrolls</h1>
              <Button asChild variant="outline">
                <Link to="/completed">
                  <ClipboardList />
                  Completed
                </Link>
              </Button>
              <Button variant="outline" onClick={async () => (await import("./pdf")).exportPDF(shifts, true)}>
                <Download />
                Export all
              </Button>
            </div>
            {period ? (
              <>
                <Button variant="ghost" className="back-control" onClick={() => setPeriod(null)}>
                  <ArrowLeft />
                  All payrolls
                </Button>
                <div className="payroll-detail-heading">
                  <span className="section-eyebrow">PAYROLL TOTAL</span>
                  <div className="payroll-total-values">
                    <div className="payroll-gross-value">
                      <span>EXPECTED TOTAL</span>
                      <h2>{money(sum(inCutoff(shifts, period)))}</h2>
                    </div>
                    {cutoff(period).payday.slice(8) === "10" && cutoff(period).end < today ? (
                      <div className="payroll-net-value">
                        <span>AFTER TAX</span>
                        <strong>{money(Math.max(0, sum(inCutoff(shifts, period)) - deductionForPayday(cutoff(period).payday)))}</strong>
                      </div>
                    ) : finalSalaries.some((item) => item.cutoff_start === cutoff(period).start) ? (
                      <div className="payroll-net-value">
                        <span>FINAL SALARY</span>
                        <strong>{money(Number(finalSalaries.find((item) => item.cutoff_start === cutoff(period).start)?.amount ?? 0))}</strong>
                      </div>
                    ) : null}
                  </div>
                  <p>
                    {dateLabel(cutoff(period).start)} – {dateLabel(cutoff(period).end)}
                  </p>
                  <p>Payday: {dateLabel(cutoff(period).payday)}</p>
                  <Button variant="outline" onClick={async () => (await import("./pdf")).exportPDF(inCutoff(shifts, period))}>
                    <Download />
                    Download PDF
                  </Button>
                </div>
                {shiftList(inCutoff(shifts, period))}
              </>
            ) : (
              <>
                <p className="page-subtitle">Every cutoff. Every shift. All accounted for.</p>
                <div className="payroll-list">
                  {periods(shifts).map((p) => (
                    <Button variant="payroll" key={p.start} onClick={() => setPeriod(p.start)}>
                      <div className="payroll-card-top">
                        <span>
                          {dateLabel(p.start, { month: "long", day: "numeric" })} –{" "}
                          {`${Number(p.end.slice(8))}, ${p.end.slice(0, 4)}`}
                        </span>
                        <ChevronRight />
                      </div>
                      <div className="payroll-total-values">
                        <div className="payroll-gross-value">
                          <span>EXPECTED TOTAL</span>
                          <strong>{money(sum(p.shifts))}</strong>
                        </div>
                        {p.payday.slice(8) === "10" && p.end < today ? (
                          <div className="payroll-net-value">
                            <span>AFTER TAX</span>
                            <strong>{money(Math.max(0, sum(p.shifts) - deductionForPayday(p.payday)))}</strong>
                          </div>
                        ) : finalSalaries.some((item) => item.cutoff_start === p.start) ? (
                          <div className="payroll-net-value">
                            <span>FINAL SALARY</span>
                            <strong>{money(Number(finalSalaries.find((item) => item.cutoff_start === p.start)?.amount ?? 0))}</strong>
                          </div>
                        ) : null}
                      </div>
                      <div className="payroll-card-bottom">
                        <span>
                          {p.shifts.length} shifts{p.start === c.start && <em>Active cutoff</em>}
                        </span>
                        <span>Payday · {dateLabel(p.payday)}</span>
                      </div>
                    </Button>
                  ))}
                </div>
                <div className="history-summary">
                  <span>{shifts.length} recorded shifts</span>
                  <span>
                    Total earned <strong>{money(sum(shifts))}</strong>
                  </span>
                </div>
              </>
            )}
          </>
        )}
        {view === "completed" && (
          <>
            <Button asChild variant="ghost" className="back-control">
              <Link to="/payrolls">
                <ArrowLeft />
                All payrolls
              </Link>
            </Button>
            <div className="page-heading">
              <h1>Completed shifts</h1>
              <Button variant="outline" onClick={async () => (await import("./pdf")).exportPDF(shifts, true)}>
                <Download />
                Export all
              </Button>
            </div>
            <p className="page-subtitle">
              All recorded shifts · {shifts.length} shifts · Total earned {money(sum(shifts))}
            </p>
            {shiftList(shifts)}
          </>
        )}
        {view === "settings" && (
          <>
            <div className="page-heading">
              <h1>Settings</h1>
            </div>
            <section className="settings-section">
              <h2>Appearance</h2>
              <label>
                App background
                <select
                  value={backgroundMode}
                  onChange={(e) => setBackgroundMode(e.target.value === "black" ? "black" : "image")}
                >
                  <option value="image">Custom background image</option>
                  <option value="black">Pure black</option>
                </select>
              </label>
              <p className="page-subtitle">This also controls the background included in saved payroll images.</p>
            </section>
            <section className="settings-section">
              <h2>Payroll defaults</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void mutate(async () => {
                    const valid = settingsSchema.parse(draft);
                    const { error } = await supabase
                      .from("payroll_settings")
                      .upsert({ ...valid, user_id: user.id });
                    if (error) throw error;
                  }, "Settings saved. Historical rates are unchanged.");
                }}
              >
                <label>
                  Daily salary
                  <span className="input-unit">
                    PHP
                    <input
                      type="number"
                      min="0"
                      value={draft.daily_salary}
                      onChange={(e) => setDraft({ ...draft, daily_salary: Number(e.target.value) })}
                    />
                  </span>
                </label>
                <label>
                  Overtime rate
                  <span className="input-unit">
                    PHP / hour
                    <input
                      type="number"
                      min="0"
                      value={draft.overtime_rate}
                      onChange={(e) =>
                        setDraft({ ...draft, overtime_rate: Number(e.target.value) })
                      }
                    />
                  </span>
                </label>
                <label>
                  Standard time in
                  <input
                    type="time"
                    value={draft.time_in}
                    onChange={(e) => setDraft({ ...draft, time_in: e.target.value })}
                  />
                </label>
                <label>
                  Regular shift end
                  <input
                    type="time"
                    value={draft.regular_end}
                    onChange={(e) => setDraft({ ...draft, regular_end: e.target.value })}
                  />
                </label>
                <label>
                  Time format
                  <select
                    value={draft.time_format}
                    onChange={(e) =>
                      setDraft({ ...draft, time_format: e.target.value === "24" ? "24" : "12" })
                    }
                  >
                    <option value="12">12-hour (7:00 AM)</option>
                    <option value="24">24-hour (07:00)</option>
                  </select>
                </label>
                <div className="settings-tax-group">
                  <h3>Tax &amp; deductions</h3>
                  <label>
                    Monthly deduction for 10th payday
                    <span className="input-unit">
                      PHP
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={draft.monthly_tax_deduction}
                        onChange={(e) =>
                          setDraft({ ...draft, monthly_tax_deduction: Number(e.target.value) })
                        }
                      />
                    </span>
                  </label>
                  <p className="page-subtitle">
                    This amount is deducted from cutoffs paid on the 10th. Changes apply to the current and upcoming 10th paydays; past paydays keep the previous ₱308 calculation.
                  </p>
                </div>
                <label className="setting-toggle">
                  <input
                    type="checkbox"
                    checked={draft.multi_shift_enabled}
                    onChange={(e) => setDraft({ ...draft, multi_shift_enabled: e.target.checked })}
                  />
                  <span className="setting-toggle-copy">
                    <strong>Multi-shift recording</strong>
                    <small>Allow more than one shift on the same date. When off, the add-shift bar disappears after the first saved shift.</small>
                  </span>
                </label>
                <Button type="submit" disabled={pending}>
                  <Check />
                  Save settings
                </Button>
              </form>
            </section>
            <section className="settings-section">
              <h2>Data & exports</h2>
              <div className="data-actions">
                <Button variant="secondary" onClick={downloadBackup}>
                  <Download />
                  Back up data
                  <ChevronRight />
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    fileRef.current?.click();
                  }}
                >
                  <Upload />
                  Restore backup
                  <ChevronRight />
                </Button>
                <input
                  type="file"
                  accept="application/json,.json"
                  hidden
                  ref={fileRef}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void restore(f);
                    e.target.value = "";
                  }}
                />
                <Button variant="secondary" onClick={async () => (await import("./pdf")).exportPDF(current)}>
                  <Download />
                  Current payroll PDF
                  <ChevronRight />
                </Button>
                <Button variant="secondary" onClick={async () => (await import("./pdf")).exportPDF(shifts, true)}>
                  <Download />
                  All payrolls PDF
                  <ChevronRight />
                </Button>
              </div>
            </section>
            <section className="settings-section">
              <h2>Storage</h2>
              <p className="page-subtitle">Your payroll is automatically saved to Supabase. No account or sign-in required.</p>
            </section>
            <p className="settings-footer"></p>
          </>
        )}
      </main>
      {view === "home" && (
        <div className="cutoff-estimate" aria-label="Estimated cutoff payroll">
          <span>EST. CUTOFF PAY · 13 DAYS · 2H OT DAILY</span>
          <strong>{money(13 * (settings.daily_salary + 2 * settings.overtime_rate))}</strong>
        </div>
      )}
      <nav className="bottom-nav" aria-label="Main navigation">
        {(
          [
            { to: "/", label: "Home", icon: Home, key: "home" },
            { to: "/payrolls", label: "Payrolls", icon: Wallet, key: "payrolls" },
            { to: "/expenses", label: "Expenses", icon: Receipt, key: "expenses" },
            { to: "/settings", label: "Settings", icon: SettingsIcon, key: "settings" },
          ] as const
        ).map((item) => (
          <Button
            asChild
            variant="nav"
            key={item.key}
            className={view === item.key || (view === "completed" && item.key === "payrolls") ? "nav-active" : ""}
          >
            <Link to={item.to}>
              <item.icon />
              <span>{item.label}</span>
            </Link>
          </Button>
        ))}
      </nav>
      {notice && (
        <div className="notice" role="status">
          <span>{notice}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Dismiss notification"
            onClick={() => setNotice("")}
          >
            <X />
          </Button>
        </div>
      )}
      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) {
            setSelected(null);
            setEditing(false);
          }
        }}
      >
        <DialogContent>
          <DialogTitle>{selected ? dateLabel(selected.date) : "Shift"}</DialogTitle>
          <DialogDescription>
            Recorded shift breakdown{selected?.note ? ` · ${selected.note}` : ""}
          </DialogDescription>
          {selected && (
            <>
              {editing && (
                <div className="form-grid">
                  <label>
                    Time in
                    <input type="time" value={timeIn} onChange={(e) => setTimeIn(e.target.value)} />
                  </label>
                  <label>
                    Time out
                    <input
                      aria-label="Edit time out"
                      value={timeOut}
                      onChange={(e) => setTimeOut(e.target.value)}
                    />
                  </label>
                  <label>
                    Regular salary (PHP)
                    <input
                      type="number"
                      min="0"
                      value={regular}
                      onChange={(e) => setRegular(Number(e.target.value))}
                    />
                  </label>
                  <label>
                    Rate note
                    <input value={note} onChange={(e) => setNote(e.target.value)} />
                  </label>
                </div>
              )}
              <Breakdown
                shift={editing ? preview : selected}
                date={selected.date}
                settings={settings}
              />
              <div className="dialog-actions">
                {editing && (
                  <Button disabled={pending} onClick={submit}>
                    <Check />
                    Save changes
                  </Button>
                )}
                <Button
                  variant="outline"
                  onClick={() => {
                    if (requireUser() && selected) edit(selected);
                  }}
                >
                  <Pencil />
                  Edit shift
                </Button>
                <Button
                  variant="destructive"
                  disabled={pending}
                  onClick={() => {
                    if (!selected) return;
                    const s = selected;
                    setConfirm({
                      title: "Delete this shift?",
                      description: `Remove ${dateLabel(s.date)} and ${money(calculate(s).total)} from this cutoff?`,
                      run: async () => {
                              await mutate(async () => {
                          const { error } = await supabase
                            .from("payroll_shifts")
                            .delete()
                            .eq("user_id", user.id)
                            .eq("date", s.date)
                            .eq("time_in", s.time_in);
                          if (error) throw error;
                          setSelected(null);
                        }, "Shift deleted.");
                      },
                    });
                  }}
                >
                  <Trash2 />
                  Delete
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={customTimeOpen} onOpenChange={setCustomTimeOpen}>
        <DialogContent>
          <DialogTitle>Custom time out</DialogTitle>
          <DialogDescription>Type your time out, for example 7:30 PM or 19:30.</DialogDescription>
          <label className="custom-time-field">
            Time out
            <input
              type="text"
              inputMode="text"
              autoFocus
              placeholder="e.g. 7:30 PM"
              value={customTimeValue}
              onChange={(e) => setCustomTimeValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && customTimeValue.trim()) {
                  setTimeOut(customTimeValue.trim());
                  setCustomTimeOpen(false);
                }
              }}
            />
          </label>
          <div className="dialog-actions">
            <Button variant="outline" onClick={() => setCustomTimeOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!customTimeValue.trim()}
              onClick={() => {
                setTimeOut(customTimeValue.trim());
                setCustomTimeOpen(false);
              }}
            >
              Use time
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!confirm}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
      >
        <DialogContent>
          <DialogTitle>{confirm?.title}</DialogTitle>
          <DialogDescription>{confirm?.description}</DialogDescription>
          <div className="dialog-actions">
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              disabled={pending}
              onClick={async () => {
                const action = confirm;
                if (!action) return;
                await action.run();
                setConfirm(null);
              }}
            >
              Confirm
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
function Breakdown({
  shift,
  shifts,
  date,
  settings,
}: {
  shift?: Shift | null;
  shifts?: Shift[];
  date: string;
  settings: Settings;
}) {
  const items = shifts ?? (shift ? [shift] : []);
  const calculations = items.map(calculate);
  const total = calculations.reduce((value, item) => value + item.total, 0);
  const regularTotal = items.reduce((value, item) => value + item.regular, 0);
  const overtimeTotal = calculations.reduce((value, item) => value + item.overtime, 0);
  const overtimeMinutes = calculations.reduce((value, item) => value + item.overtimeMinutes, 0);
  const duration = items.length
    ? `${Math.floor(overtimeMinutes / 60)}h ${overtimeMinutes % 60}m`
    : "-";
  const firstShift = items[0] ?? null;
  return (
    <dl className="breakdown-grid">
      <div>
        <dt>Date</dt>
        <dd>{dateLabel(date, { month: "short", day: "numeric", year: "numeric" })}</dd>
      </div>
      <div>
        <dt>Start time</dt>
        <dd>
          {items.length > 1
            ? "Multiple shifts"
            : timeLabel(firstShift?.time_in ?? settings.time_in, settings.time_format)}
        </dd>
      </div>
      <div>
        <dt>Time out</dt>
        <dd>
          {items.length > 1
            ? "Multiple shifts"
            : firstShift
              ? timeLabel(firstShift.time_out, settings.time_format)
              : "-"}
        </dd>
      </div>
      <div>
        <dt>Regular salary</dt>
        <dd>{items.length ? money(regularTotal) : "-"}</dd>
      </div>
      <div>
        <dt>Overtime duration</dt>
        <dd>{duration}</dd>
      </div>
      <div>
        <dt>Overtime earnings</dt>
        <dd>{items.length ? money(overtimeTotal) : "-"}</dd>
      </div>
      <div className="breakdown-total">
        <dt>{date === manilaToday() ? "Today's total" : "Daily total"}</dt>
        <dd>{money(total)}</dd>
      </div>
    </dl>
  );
}
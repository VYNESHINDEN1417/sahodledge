import { Suspense, useEffect, useRef, useState } from "react";
import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import {
  Home,
  Wallet,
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
  LogOut,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { seedQuery } from "./queries";
import {
  backupSchema,
  calculate,
  cutoff,
  dateLabel,
  defaults,
  inCutoff,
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
import { exportPDF } from "./pdf";
export type View = "home" | "payrolls" | "completed" | "settings";
const privateQuery = (id: string) =>
  queryOptions({
    queryKey: ["ledger", id],
    queryFn: async () => {
      const [a, b] = await Promise.all([
        supabase
          .from("payroll_shifts")
          .select("*")
          .eq("user_id", id)
          .order("date", { ascending: false }),
        supabase.from("payroll_settings").select("*").eq("user_id", id).single(),
      ]);
      if (a.error) throw a.error;
      if (b.error) throw b.error;
      return {
        shifts: a.data.map((s) => shiftSchema.parse(s)),
        settings: settingsSchema.parse(b.data),
      };
    },
  });
export function PayrollApp({ view }: { view: View }) {
  const { data: seed } = useSuspenseQuery(seedQuery);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const qc = useQueryClient();
  useEffect(() => {
    let live = true;
    supabase.auth.getUser().then(({ data }) => {
      if (live) {
        setUser(data.user);
        setReady(true);
      }
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        setUser(session?.user ?? null);
        qc.invalidateQueries({ queryKey: ["ledger"] });
      }
    });
    return () => {
      live = false;
      subscription.unsubscribe();
    };
  }, [qc]);
  return (
    <Suspense fallback={<Loading />}>
      {user ? (
        <PrivateLedger view={view} user={user} />
      ) : (
        <Ledger view={view} shifts={seed} settings={defaults} user={null} ready={ready} />
      )}
    </Suspense>
  );
}
function PrivateLedger({ view, user }: { view: View; user: User }) {
  const { data } = useSuspenseQuery(privateQuery(user.id));
  return <Ledger view={view} shifts={data.shifts} settings={data.settings} user={user} ready />;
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
      <p>{error instanceof Error ? error.message : String(error)}</p>
      <Button onClick={() => router.invalidate()}>Try again</Button>
    </div>
  );
}
export const PayrollNotFound = () => <div className="loading-page">Payroll not found.</div>;
function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}
function Ledger({
  view,
  shifts,
  settings,
  user,
  ready,
}: {
  view: View;
  shifts: Shift[];
  settings: Settings;
  user: User | null;
  ready: boolean;
}) {
  const qc = useQueryClient();
  const [today, setToday] = useState(manilaToday);
  const [date, setDate] = useState(today);
  const [timeIn, setTimeIn] = useState(settings.time_in);
  const [timeOut, setTimeOut] = useState("");
  const [regular, setRegular] = useState(settings.daily_salary);
  const [note, setNote] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<Shift | null>(null);
  const [editing, setEditing] = useState(false);
  const [period, setPeriod] = useState<string | null>(null);
  const [login, setLogin] = useState(false);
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
  useEffect(() => {
    const timer = setInterval(() => setToday(manilaToday()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    setDraft(settings);
  }, [settings]);
  const current = inCutoff(shifts, today);
  const c = cutoff(today);
  const latest = current[0];
  const todayShift = shifts.find((s) => s.date === today);
  const activeShift = shifts.find((s) => s.date === date);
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
  const requireUser = () => {
    if (!user) {
      setLogin(true);
      return false;
    }
    return true;
  };
  const saveShift = async (s: Shift) => {
    if (!user) return;
    await mutate(async () => {
      const { error } = await supabase
        .from("payroll_shifts")
        .upsert({ ...s, user_id: user.id }, { onConflict: "user_id,date" });
      if (error) throw error;
      setTimeOut("");
      setSelected(null);
    }, "Shift saved.");
  };
  const submit = () => {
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
    if (activeShift)
      setConfirm({
        title: "Replace this shift?",
        description: `A shift is already recorded for ${dateLabel(date)}. Its earnings will be recalculated.`,
        run: () => saveShift(result.data),
      });
    else void saveShift(result.data);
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
  const loginWith = async (provider: "google" | "lovable") => {
    setPending(true);
    const result = await lovable.auth.signInWithOAuth(provider, {
      redirect_uri: window.location.origin,
    });
    if (result.error) setNotice(result.error.message);
    else setLogin(false);
    setPending(false);
  };
  const saveDashboardImage = async () => {
    const target = captureRef.current;
    if (!target || savingImage) return;
    setSavingImage(true);
    target.classList.add("image-capture-mode");
    try {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const clone = target.cloneNode(true) as HTMLElement;

      const copyComputedStyles = (source: Element, destination: Element) => {
        const computed = window.getComputedStyle(source);
        for (let i = 0; i < computed.length; i += 1) {
          const property = computed.item(i);
          (destination as HTMLElement).style.setProperty(
            property,
            computed.getPropertyValue(property),
            computed.getPropertyPriority(property),
          );
        }
        const sourceChildren = Array.from(source.children);
        const destinationChildren = Array.from(destination.children);
        sourceChildren.forEach((child, index) => {
          if (destinationChildren[index]) copyComputedStyles(child, destinationChildren[index]);
        });
      };
      copyComputedStyles(target, clone);

      // SVG foreignObject exports can taint the canvas when the document's
      // remote DM Sans webfont is referenced while the SVG is decoded as an
      // image. Use a local system font for this self-contained PNG snapshot.
      // Also strip external media and CSS URL resources from the clone.
      const captureElements = [clone, ...Array.from(clone.querySelectorAll("*"))];
      for (const element of captureElements) {
        const styled = element as HTMLElement;
        styled.style.setProperty("font-family", "Arial, Helvetica, sans-serif", "important");
        for (let i = styled.style.length - 1; i >= 0; i -= 1) {
          const property = styled.style.item(i);
          const value = styled.style.getPropertyValue(property);
          if (/url\s*\(/i.test(value) && !/url\s*\(\s*["']?data:/i.test(value)) {
            styled.style.removeProperty(property);
          }
        }
        if (element instanceof HTMLImageElement) {
          const source = element.getAttribute("src");
          if (source && !source.startsWith("data:")) element.remove();
        } else if (
          element instanceof HTMLVideoElement ||
          element instanceof HTMLCanvasElement ||
          element instanceof HTMLIFrameElement
        ) {
          element.remove();
        } else if (element instanceof SVGElement) {
          for (const attribute of ["href", "xlink:href"]) {
            const value = element.getAttribute(attribute);
            if (value && !value.startsWith("#") && !value.startsWith("data:")) {
              element.removeAttribute(attribute);
            }
          }
        }
      }
      clone.querySelector(".entry-section")?.remove();
      clone.querySelector(".save-image-control")?.remove();
      const width = Math.ceil(target.getBoundingClientRect().width);
      clone.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
      clone.style.width = `${width}px`;
      clone.style.height = "auto";
      clone.style.maxHeight = "none";
      clone.style.overflow = "visible";
      clone.style.paddingBottom = "24px";
      clone.style.background = getComputedStyle(document.body).backgroundColor || "#f8f8f8";
      // A detached clone reports zero scrollHeight in mobile browsers. Mount it
      // off-screen (still participating in layout) before measuring/serializing.
      clone.style.position = "absolute";
      clone.style.left = "-100000px";
      clone.style.top = "0";
      clone.style.visibility = "hidden";
      clone.style.pointerEvents = "none";
      clone.style.zIndex = "-1";
      document.body.appendChild(clone);

      const height = Math.ceil(clone.getBoundingClientRect().height || clone.scrollHeight);
      const markup = new XMLSerializer().serializeToString(clone);
      clone.remove();
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xhtml="http://www.w3.org/1999/xhtml" width="${width * 2}" height="${height * 2}" viewBox="0 0 ${width} ${height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml">${markup}</div></foreignObject></svg>`;
      const svgUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
      try {
        const image = new Image();
        await new Promise<void>((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = () => reject(new Error("Could not render the payroll image."));
          image.src = svgUrl;
        });
        // Keep the bitmap within mobile-browser canvas limits and avoid
        // exhausting memory on phones with long payroll histories.
        const scale = Math.min(
          1,
          8192 / Math.max(width, height),
          Math.sqrt(16000000 / Math.max(1, width * height)),
        );
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Image export is not supported by this browser.");
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const png = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error("Could not create the PNG image."));
          }, "image/png");
        });
        const pngUrl = URL.createObjectURL(png);
        const link = document.createElement("a");
        link.href = pngUrl;
        link.download = `payroll-${today}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        // Android Chrome may not consume the download blob until after the
        // click handler returns; revoking immediately can produce an empty file.
        window.setTimeout(() => URL.revokeObjectURL(pngUrl), 30000);
      } finally {
        URL.revokeObjectURL(svgUrl);
      }
      setNotice("Payroll image saved.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to save the payroll image.");
    } finally {
      target.classList.remove("image-capture-mode");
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
      if (!requireUser()) return;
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
      setNotice("Invalid backup. Select a Pay Ledger JSON backup with unique, valid shifts.");
    }
  };
  const shiftList = (list: Shift[]) =>
    list.length ? (
      <div className="shift-list">
        {list.map((s) => (
          <Button
            key={s.date}
            variant="shift"
            onClick={() => {
              setEditing(false);
              setSelected(s);
            }}
          >
            <span className="shift-date">
              <strong>{dateLabel(s.date, { month: "short", day: "numeric" })}</strong>
              <span>
                {timeLabel(s.time_in, settings.time_format)} <span className="dash">–</span>{" "}
                {timeLabel(s.time_out, settings.time_format)}
                {s.note && <em>{s.note}</em>}
              </span>
            </span>
            <span className="shift-amount">
              {money(calculate(s).total)}
              <ChevronRight />
            </span>
          </Button>
        ))}
      </div>
    ) : (
      <div className="empty-state">
        <Clock3 />
        <p>No shifts recorded in this cutoff.</p>
      </div>
    );
  return (
    <div className={`app-shell ${view === "home" ? "home-view" : ""}`}>
      <main className="main-content" ref={captureRef}>
        {view === "home" && (
          <>
            <div className="page-heading">
              <h1>Payroll</h1>
              <span className="active-badge">
                <span />
                ACTIVE CUTOFF
              </span>
            </div>
            <section className="earnings-panel" aria-label="Earnings">
              <div className="earnings-inner">
                <p className="earnings-label">TODAY’S EARNINGS</p>
                <div className="daily-amount">
                  {money(todayShift ? calculate(todayShift).total : 0)}
                </div>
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
            <div className="cutoff-line">
              <span>
                <CalendarDays />
                {dateLabel(c.start, { month: "short", day: "numeric" })} – {dateLabel(c.end)}
              </span>
              <span>
                Payday <strong>{dateLabel(c.payday, { month: "short", day: "numeric" })}</strong>
              </span>
            </div>
            <section className="entry-section">
              <div className="section-eyebrow">RECORD A SHIFT</div>
              <div className="time-entry">
                <Clock3 />
                <input
                  aria-label="Time out"
                  placeholder="Enter time out..."
                  value={timeOut}
                  onChange={(e) => setTimeOut(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") submit();
                  }}
                />
                <Button
                  variant="default"
                  className="submit-shift"
                  aria-label="Save shift"
                  onClick={submit}
                  disabled={pending || !ready}
                >
                  <Plus />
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
            <section className="breakdown-section">
              <div className="section-heading">
                <h2>Pay breakdown</h2>
                <span>{breakdown ? "SHIFT DETAILS" : "TODAY"}</span>
              </div>
              <Breakdown shift={breakdown} date={date} settings={settings} />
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
              <Button variant="outline" onClick={() => exportPDF(shifts, true)}>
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
                  <h2>{money(sum(inCutoff(shifts, period)))}</h2>
                  <p>
                    {dateLabel(cutoff(period).start)} – {dateLabel(cutoff(period).end)}
                  </p>
                  <p>Payday: {dateLabel(cutoff(period).payday)}</p>
                  <Button variant="outline" onClick={() => exportPDF(inCutoff(shifts, period))}>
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
                      <strong>{money(sum(p.shifts))}</strong>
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
            <div className="page-heading">
              <h1>Completed shifts</h1>
              <Button variant="outline" onClick={() => exportPDF(current)}>
                <Download />
                Export PDF
              </Button>
            </div>
            <p className="page-subtitle">
              Active cutoff · {dateLabel(c.start, { month: "short", day: "numeric" })} – {dateLabel(c.end)}
            </p>
            {shiftList(current)}
          </>
        )}
        {view === "settings" && (
          <>
            <div className="page-heading">
              <h1>Settings</h1>
              <span className="muted-label">PHP · MANILA</span>
            </div>
            <section className="settings-section">
              <h2>Payroll defaults</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!requireUser()) return;
                  void mutate(async () => {
                    const valid = settingsSchema.parse(draft);
                    if (!user) return;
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
                    if (requireUser()) fileRef.current?.click();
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
                <Button variant="secondary" onClick={() => exportPDF(current)}>
                  <Download />
                  Current payroll PDF
                  <ChevronRight />
                </Button>
                <Button variant="secondary" onClick={() => exportPDF(shifts, true)}>
                  <Download />
                  All payrolls PDF
                  <ChevronRight />
                </Button>
              </div>
            </section>
            <section className="settings-section">
              <h2>Account</h2>
              {user ? (
                <>
                  <p className="page-subtitle">Signed in · {user.email}</p>
                  <Button variant="outline" onClick={() => supabase.auth.signOut()}>
                    <LogOut />
                    Sign out
                  </Button>
                </>
              ) : (
                <Button variant="outline" onClick={() => setLogin(true)}>
                  <ShieldCheck />
                  Sign in to save privately
                </Button>
              )}
            </section>
            <p className="settings-footer">

            </p>
          </>
        )}
      </main>
      <nav className="bottom-nav" aria-label="Main navigation">
        {(
          [
            { to: "/", label: "Home", icon: Home, key: "home" },
            { to: "/payrolls", label: "Payrolls", icon: Wallet, key: "payrolls" },
            { to: "/completed", label: "Completed", icon: ClipboardList, key: "completed" },
            { to: "/settings", label: "Settings", icon: SettingsIcon, key: "settings" },
          ] as const
        ).map((item) => (
          <Button
            asChild
            variant="nav"
            key={item.key}
            className={view === item.key ? "nav-active" : ""}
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
      <Dialog open={login} onOpenChange={setLogin}>
        <DialogContent>
          <DialogTitle>{user ? "Your account" : "Save your payroll privately"}</DialogTitle>
          <DialogDescription>
            {user
              ? "Your shifts and settings are saved to your account."
              : "Sign in to record shifts and keep your payroll saved across visits. Your twelve historical shifts will be imported once."}
          </DialogDescription>
          {!user && (
            <div className="login-actions">
              <Button variant="google" disabled={pending} onClick={() => loginWith("google")}>
                <GoogleMark />
                Continue with Google
              </Button>
              <Button variant="outline" disabled={pending} onClick={() => loginWith("lovable")}>
                <LovableMark />
                Continue with Lovable
              </Button>
            </div>
          )}
          {user && (
            <Button
              variant="outline"
              onClick={() => {
                void supabase.auth.signOut();
                setLogin(false);
              }}
            >
              <LogOut />
              Sign out
            </Button>
          )}
        </DialogContent>
      </Dialog>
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
                    if (!requireUser() || !selected) return;
                    const s = selected;
                    setConfirm({
                      title: "Delete this shift?",
                      description: `Remove ${dateLabel(s.date)} and ${money(calculate(s).total)} from this cutoff?`,
                      run: async () => {
                        if (!user) return;
                        await mutate(async () => {
                          const { error } = await supabase
                            .from("payroll_shifts")
                            .delete()
                            .eq("user_id", user.id)
                            .eq("date", s.date);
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
  date,
  settings,
}: {
  shift: Shift | null;
  date: string;
  settings: Settings;
}) {
  const calc = shift ? calculate(shift) : null;
  const duration = calc
    ? `${Math.floor(calc.overtimeMinutes / 60)}h ${calc.overtimeMinutes % 60}m`
    : "—";
  return (
    <dl className="breakdown-grid">
      <div>
        <dt>Date</dt>
        <dd>{dateLabel(date, { month: "short", day: "numeric", year: "numeric" })}</dd>
      </div>
      <div>
        <dt>Start time</dt>
        <dd>{timeLabel(shift?.time_in ?? settings.time_in, settings.time_format)}</dd>
      </div>
      <div>
        <dt>Time out</dt>
        <dd>{shift ? timeLabel(shift.time_out, settings.time_format) : "—"}</dd>
      </div>
      <div>
        <dt>Regular salary</dt>
        <dd>{shift ? money(shift.regular) : "—"}</dd>
      </div>
      <div>
        <dt>Overtime duration</dt>
        <dd>{duration}</dd>
      </div>
      <div>
        <dt>Overtime earnings</dt>
        <dd>{calc ? money(calc.overtime) : "—"}</dd>
      </div>
      <div className="breakdown-total">
        <dt>{date === manilaToday() ? "Today's total" : "Daily total"}</dt>
        <dd>{calc ? money(calc.total) : money(0)}</dd>
      </div>
    </dl>
  );
}

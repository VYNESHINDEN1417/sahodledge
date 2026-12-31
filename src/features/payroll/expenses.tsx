import type { FormEvent } from "react";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Home, Wallet, Receipt, Settings as SettingsIcon, ChevronDown, Pencil, Trash2, Plus, Check, CalendarDays, X, ArrowRight, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { calculate, cutoff, dateLabel, manilaToday, money, shiftSchema, type Shift } from "./domain";

const SINGLE_USER_ID = "00000000-0000-4000-8000-000000000001";
const EXPENSE_CATEGORIES = ["Food", "Bus D2P", "Van D2P", "Victory Liner", "San ma Yellow J12", "Gapo Yellow J01"] as const;
type ExpenseCategory = typeof EXPENSE_CATEGORIES[number];
type TransportDirection = "Going to Work" | "Going Home";
type ExpenseDraft = { description: string; amount: string; category: ExpenseCategory; transportDirection: TransportDirection };
type Expense = { id: number; user_id: string; expense_date: string; description: string; amount: number; category: ExpenseCategory | null; transport_direction: TransportDirection | null; created_at: string; updated_at: string };
const newExpenseDraft = (): ExpenseDraft => ({ description: "", amount: "", category: "Food", transportDirection: "Going to Work" });
const isTransportCategory = (category: ExpenseCategory) => category !== "Food";

function makeDays(start: string, end: string) {
  const dates: string[] = [];
  const cursor = new Date(start + "T12:00:00Z");
  const last = new Date(end + "T12:00:00Z");
  while (cursor <= last) { dates.push(cursor.toISOString().slice(0, 10)); cursor.setUTCDate(cursor.getUTCDate() + 1); }
  return dates.reverse();
}

export function ExpensesApp() {
  const queryClient = useQueryClient();
  const [today, setToday] = useState(manilaToday);
  const [selectedStart, setSelectedStart] = useState(cutoff(manilaToday()).start);
  const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});
  const [expenseDraft, setExpenseDraft] = useState<ExpenseDraft>(newExpenseDraft());
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [excludeFoodAndDrinks, setExcludeFoodAndDrinks] = useState(false);
  const [selectedExpense, setSelectedExpense] = useState<Expense | null>(null);
  const [editDescription, setEditDescription] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editDate, setEditDate] = useState(today);
  const [editCategory, setEditCategory] = useState<ExpenseCategory>("Food");
  const [editTransportDirection, setEditTransportDirection] = useState<TransportDirection>("Going to Work");
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["expenses-ledger", SINGLE_USER_ID], staleTime: 30_000, refetchOnWindowFocus: true,
    queryFn: async () => {
      const [expenseResult, shiftResult] = await Promise.all([
        supabase.from("payroll_expenses").select("id,user_id,expense_date,description,amount,category,transport_direction,created_at,updated_at").eq("user_id", SINGLE_USER_ID).order("expense_date", { ascending: false }).order("id", { ascending: false }),
        supabase.from("payroll_shifts").select("date,time_in,time_out,regular,overtime_rate,regular_end,note").eq("user_id", SINGLE_USER_ID).order("date", { ascending: false }),
      ]);
      if (expenseResult.error) throw expenseResult.error;
      if (shiftResult.error) throw shiftResult.error;
      return {
        expenses: (expenseResult.data ?? []).map((row) => ({ ...row, amount: Number(row.amount) })) as Expense[],
        shifts: (shiftResult.data ?? []).map((row) => shiftSchema.parse(row)) as Shift[],
      };
    },
  });
  useEffect(() => {
    const timer = window.setInterval(() => setToday(manilaToday()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => { setSelectedStart(cutoff(today).start); }, [today]);

  const expenses = data?.expenses ?? [];
  const shifts = data?.shifts ?? [];
  const activeCutoff = cutoff(selectedStart);
  const cutoffExpenses = useMemo(() => expenses.filter((item) => item.expense_date >= activeCutoff.start && item.expense_date <= activeCutoff.end), [expenses, activeCutoff.start, activeCutoff.end]);
  const cutoffShifts = useMemo(() => shifts.filter((item) => item.date >= activeCutoff.start && item.date <= activeCutoff.end), [shifts, activeCutoff.start, activeCutoff.end]);
  const summaryExpenses = useMemo(() => excludeFoodAndDrinks ? cutoffExpenses.filter((item) => item.category !== "Food") : cutoffExpenses, [cutoffExpenses, excludeFoodAndDrinks]);
  const totalExpenses = Math.round(summaryExpenses.reduce((total, item) => total + item.amount, 0) * 100) / 100;
  const actualTotalExpenses = Math.round(cutoffExpenses.reduce((total, item) => total + item.amount, 0) * 100) / 100;
  const expenseSlices = useMemo(() => {
    const grouped = new Map<string, number>();
    for (const item of cutoffExpenses) {
      const label = item.category ?? "Uncategorized";
      grouped.set(label, (grouped.get(label) ?? 0) + item.amount);
    }
    const sorted = [...grouped.entries()].sort((left, right) => right[1] - left[1]);
    const visible = sorted.length > 4 ? [...sorted.slice(0, 3), ["Other", sorted.slice(3).reduce((sum, item) => sum + item[1], 0)] as [string, number]] : sorted;
    const colors = ["#60a5fa", "#f59e0b", "#34d399", "#c084fc"];
    let offset = 0;
    return visible.map(([label, value], index) => {
      const percentage = actualTotalExpenses > 0 ? (value / actualTotalExpenses) * 100 : 0;
      const slice = { label, value, percentage, color: colors[index % colors.length], start: offset, end: offset + percentage };
      offset += percentage;
      return slice;
    });
  }, [cutoffExpenses, actualTotalExpenses]);
  const expensePie = expenseSlices.length
    ? `conic-gradient(${expenseSlices.map((slice) => `${slice.color} ${slice.start}% ${slice.end}%`).join(", ")})`
    : "conic-gradient(var(--muted) 0% 100%)";
  const totalEarned = Math.round(cutoffShifts.reduce((total, item) => total + calculate(item).total, 0) * 100) / 100;
  const remainingPay = Math.round((totalEarned - actualTotalExpenses) * 100) / 100;
  const cutoffStarts = [...new Set([cutoff(today).start, ...expenses.map((item) => cutoff(item.expense_date).start), ...shifts.map((item) => cutoff(item.date).start)])].sort((a, b) => b.localeCompare(a));
  const visibleEnd = selectedStart === cutoff(today).start ? today : activeCutoff.end;
  const days = makeDays(activeCutoff.start, visibleEnd);
  const expensesByDate = useMemo(() => {
    const grouped: Record<string, Expense[]> = {};
    for (const item of cutoffExpenses) (grouped[item.expense_date] ??= []).push(item);
    return grouped;
  }, [cutoffExpenses]);
  const refresh = async (message: string) => { await queryClient.invalidateQueries({ queryKey: ["expenses-ledger", SINGLE_USER_ID] }); setNotice(message); };

  const addExpense = async (event: FormEvent<HTMLFormElement>, expenseDate: string) => {
    event.preventDefault();
    const row = expenseDraft;
    if (!row.description.trim()) return setNotice("Add a purchase name first.");
    if (!Number.isFinite(Number(row.amount)) || Number(row.amount) <= 0) return setNotice("Enter a valid cost greater than zero.");
    setPending(true);
    try {
      const { error: saveError } = await supabase.from("payroll_expenses").insert({
        user_id: SINGLE_USER_ID, expense_date: expenseDate, description: row.description.trim(), amount: Number(row.amount), category: row.category, transport_direction: isTransportCategory(row.category) ? row.transportDirection : null,
      });
      if (saveError) throw saveError;
      setExpenseDraft(newExpenseDraft());
      await refresh("Expense saved.");
    } catch (saveError) { setNotice(saveError instanceof Error ? saveError.message : "Unable to save these expenses."); }
    finally { setPending(false); }
  };
  const openEdit = (expense: Expense) => { setSelectedExpense(expense); setEditDescription(expense.description); setEditAmount(String(expense.amount)); setEditDate(expense.expense_date); setEditCategory(expense.category ?? "Food"); setEditTransportDirection(expense.transport_direction ?? "Going to Work"); };
  const saveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedExpense) return;
    const value = Number(editAmount);
    if (!editDescription.trim()) return setNotice("Add a short description first.");
    if (!Number.isFinite(value) || value <= 0) return setNotice("Enter an amount greater than zero.");
    setPending(true);
    try {
      const { error: saveError } = await supabase.from("payroll_expenses").update({ description: editDescription.trim(), amount: value, expense_date: editDate, category: editCategory, transport_direction: isTransportCategory(editCategory) ? editTransportDirection : null, updated_at: new Date().toISOString() }).eq("id", selectedExpense.id).eq("user_id", SINGLE_USER_ID);
      if (saveError) throw saveError;
      setSelectedExpense(null); await refresh("Expense updated.");
    } catch (saveError) { setNotice(saveError instanceof Error ? saveError.message : "Unable to update this expense."); }
    finally { setPending(false); }
  };
  const deleteExpense = async () => {
    if (!deleteTarget) return;
    setPending(true);
    try {
      const { error: deleteError } = await supabase.from("payroll_expenses").delete().eq("id", deleteTarget.id).eq("user_id", SINGLE_USER_ID);
      if (deleteError) throw deleteError;
      setDeleteTarget(null); await refresh("Expense deleted.");
    } catch (deleteError) { setNotice(deleteError instanceof Error ? deleteError.message : "Unable to delete this expense."); }
    finally { setPending(false); }
  };

  return (
    <div className="app-shell expenses-view">
      <main className="main-content expenses-main">
        <div className="expenses-heading">
          <div><p className="expenses-kicker">SAHOD LEDGER</p><h1>Expenses</h1></div>
          <label className="cutoff-picker">
            <CalendarDays aria-hidden="true" />
            <select value={selectedStart} onChange={(event) => { setSelectedStart(event.target.value); setExpandedDays({}); setExpenseDraft(newExpenseDraft()); }} aria-label="Select payroll cutoff">
              {cutoffStarts.map((start) => { const period = cutoff(start); return <option key={start} value={start}>{dateLabel(period.start, { month: "short", day: "numeric" })} – {dateLabel(period.end, { month: "short", day: "numeric", year: "numeric" })}</option>; })}
            </select>
            <ChevronDown aria-hidden="true" />
          </label>
        </div>
        <section className="expense-total-panel" aria-label="Total expenses this cutoff">
          <div className="expense-total-copy">
            <p>TOTAL EXPENSES THIS CUTOFF</p>
            <strong>{money(totalExpenses)}</strong>
            <div className="expense-total-meta">
              <span>{dateLabel(activeCutoff.start, { month: "short", day: "numeric" })} – {dateLabel(activeCutoff.end, { month: "short", day: "numeric", year: "numeric" })}</span>
              <span>{cutoffExpenses.length} {cutoffExpenses.length === 1 ? "expense" : "expenses"}</span>
            </div>
            <button type="button" className={`expense-food-filter ${excludeFoodAndDrinks ? "is-active" : ""}`} role="switch" aria-checked={excludeFoodAndDrinks} onClick={() => setExcludeFoodAndDrinks((value) => !value)}>
              <span className="expense-food-filter-track" aria-hidden="true"><span /></span>
              <span className="expense-food-filter-copy"><strong>Exclude food &amp; drinks</strong><small>{excludeFoodAndDrinks ? "Showing transportation only" : "Include all expenses"}</small></span>
            </button>
            <div className="expense-remaining-row"><span>REMAINING PAY</span><strong className={remainingPay < 0 ? "is-negative" : ""}>{money(remainingPay)}</strong></div>
            <div className="expense-earned-row"><span>Earned {money(totalEarned)}</span><span>Less expenses {money(actualTotalExpenses)}</span></div>
          </div>
          <div className="expense-breakdown" aria-label="Expense breakdown by description">
            <span className="expense-breakdown-title">SPENDING MIX</span>
            <div className="expense-pie" role="img" aria-label={expenseSlices.length ? expenseSlices.map((slice) => `${slice.label}: ${Math.round(slice.percentage)} percent`).join(", ") : "No expenses yet"} style={{ background: expensePie }} />
            <div className="expense-pie-legend">
              {expenseSlices.slice(0, 4).map((slice) => (
                <span key={slice.label}><i style={{ background: slice.color }} /> <b>{slice.label}</b><small>{Math.round(slice.percentage)}%</small></span>
              ))}
              {!expenseSlices.length && <small>No data yet</small>}
            </div>
          </div>
        </section>

        <section className="expense-ledger-section">
          <div className="expense-ledger-title"><h2>Daily Expense Ledger</h2><span>NEWEST FIRST</span></div>
          <div className="expense-ledger-scroll" key={selectedStart}>
            {days.map((day) => {
              const entries = expensesByDate[day] ?? [];
              const dailyTotal = entries.reduce((sum, item) => sum + item.amount, 0);
              const isExpanded = Boolean(expandedDays[day]);
              return (
                <article className={`expense-day-card ${isExpanded ? "is-expanded" : ""}`} key={day}>
                  <button type="button" className="expense-day-toggle" aria-expanded={isExpanded} onClick={() => {
                    const opening = !expandedDays[day];
                    setExpandedDays(opening ? { [day]: true } : {});
                    setExpenseDraft(newExpenseDraft());
                  }}>
                    <span className="expense-day-date"><strong>{dateLabel(day, { month: "short", day: "numeric" })}</strong><small>{dateLabel(day, { weekday: "long" })}</small></span>
                    <span className="expense-day-total"><strong>{money(dailyTotal)}</strong><small>{entries.length ? `${entries.length} ${entries.length === 1 ? "item" : "items"}` : "No expenses"}</small></span>
                    <ChevronDown className={isExpanded ? "is-rotated" : ""} />
                  </button>
                  {isExpanded && <div className="expense-day-details">
                    <form className="expense-day-entry-form" onSubmit={(event) => void addExpense(event, day)}>
                      <div className="expense-day-entry-heading"><strong>ADD EXPENSE</strong><span>{dateLabel(day, { weekday: "short", month: "short", day: "numeric" })}</span></div>
                      <div className="expense-purchase-row">
                        <label className="expense-purchase-name"><span>NAME</span><input aria-label="Purchase name" placeholder="Food name or expense" maxLength={200} value={expenseDraft.description} onChange={(event) => setExpenseDraft((row) => ({ ...row, description: event.target.value }))} /></label>
                        <label className="expense-purchase-cost"><span>COST</span><div><b>₱</b><input aria-label="Purchase cost" type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="0.00" value={expenseDraft.amount} onChange={(event) => setExpenseDraft((row) => ({ ...row, amount: event.target.value }))} /></div></label>
                        <label className="expense-purchase-category"><span>CATEGORY</span><select aria-label="Purchase category" value={expenseDraft.category} onChange={(event) => setExpenseDraft((row) => ({ ...row, category: event.target.value as ExpenseCategory }))}>{EXPENSE_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
                      </div>
                      {isTransportCategory(expenseDraft.category) && <div className="transport-direction-field"><span>TRIP DIRECTION</span><div className="transport-direction-toggle" role="group" aria-label="Transport direction"><button type="button" aria-pressed={expenseDraft.transportDirection === "Going to Work"} onClick={() => setExpenseDraft((row) => ({ ...row, transportDirection: "Going to Work" }))}>Going to Work</button><button type="button" aria-pressed={expenseDraft.transportDirection === "Going Home"} onClick={() => setExpenseDraft((row) => ({ ...row, transportDirection: "Going Home" }))}>Going Home</button></div></div>}
                      <div className="expense-day-entry-actions">
                        <Button type="submit" disabled={pending || !expenseDraft.description.trim() || Number(expenseDraft.amount) <= 0}><Check /> Save expense</Button>
                      </div>
                    </form>
                    {entries.length ? entries.map((expense) => (
                      <div className="expense-transaction" key={expense.id}>
                        <div className="expense-transaction-copy"><strong>{expense.transport_direction && <span className={`expense-direction-arrow expense-direction-leading ${expense.transport_direction === "Going to Work" ? "direction-to-work" : "direction-home"}`} title={expense.transport_direction} aria-label={expense.transport_direction}>{expense.transport_direction === "Going to Work" ? <ArrowRight aria-hidden="true" /> : <ArrowLeft aria-hidden="true" />}</span>}{expense.description}</strong><span>{expense.category ?? "Uncategorized"} · {money(expense.amount)}</span></div>
                        <div className="expense-transaction-actions">
                          <Button type="button" variant="ghost" size="icon" aria-label={`Edit ${expense.description}`} onClick={() => openEdit(expense)}><Pencil /></Button>
                          <Button type="button" variant="ghost" size="icon" aria-label={`Delete ${expense.description}`} onClick={() => setDeleteTarget(expense)}><Trash2 /></Button>
                        </div>
                      </div>
                    )) : <p className="expense-zero-note">No expenses recorded for this day.</p>}
                  </div>}
                </article>
              );
            })}
          </div>
        </section>
        {isLoading && <div className="expenses-loading">Loading expenses…</div>}
        {error && <div className="expenses-error">Could not load expenses: {error instanceof Error ? error.message : "Please try again."}</div>}
      </main>
      <nav className="bottom-nav" aria-label="Main navigation">
        <Button asChild variant="nav"><Link to="/"><Home /><span>Home</span></Link></Button>
        <Button asChild variant="nav"><Link to="/payrolls"><Wallet /><span>Payrolls</span></Link></Button>
        <Button asChild variant="nav" className="nav-active"><Link to="/expenses"><Receipt /><span>Expenses</span></Link></Button>
        <Button asChild variant="nav"><Link to="/settings"><SettingsIcon /><span>Settings</span></Link></Button>
      </nav>
      {notice && <div className="notice" role="status"><span>{notice}</span><Button variant="ghost" size="icon" aria-label="Dismiss notification" onClick={() => setNotice("")}><X /></Button></div>}
      <Dialog open={!!selectedExpense} onOpenChange={(open) => { if (!open) setSelectedExpense(null); }}>
        <DialogContent>
          <DialogTitle>Edit expense</DialogTitle><DialogDescription>Update the description, amount, or date of this expense.</DialogDescription>
          <form className="expense-edit-form" onSubmit={saveEdit}>
            <label>Description<input value={editDescription} maxLength={200} onChange={(event) => setEditDescription(event.target.value)} /></label>
            <label>Amount (PHP)<input type="number" min="0.01" step="0.01" inputMode="decimal" value={editAmount} onChange={(event) => setEditAmount(event.target.value)} /></label>
            <label>Expense date<input type="date" value={editDate} onChange={(event) => setEditDate(event.target.value)} /></label>
            <label>Category<select value={editCategory} onChange={(event) => setEditCategory(event.target.value as ExpenseCategory)}>{EXPENSE_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
            {isTransportCategory(editCategory) && <div className="transport-direction-field"><span>TRIP DIRECTION</span><div className="transport-direction-toggle" role="group" aria-label="Transport direction"><button type="button" aria-pressed={editTransportDirection === "Going to Work"} onClick={() => setEditTransportDirection("Going to Work")}>Going to Work</button><button type="button" aria-pressed={editTransportDirection === "Going Home"} onClick={() => setEditTransportDirection("Going Home")}>Going Home</button></div></div>}
            <div className="dialog-actions"><Button type="button" variant="outline" onClick={() => setSelectedExpense(null)}>Cancel</Button><Button type="submit" disabled={pending || !editDescription.trim() || Number(editAmount) <= 0}><Check /> Save changes</Button></div>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}>
        <DialogContent>
          <DialogTitle>Delete this expense?</DialogTitle>
          <DialogDescription>{deleteTarget ? `Remove “${deleteTarget.description}” for ${money(deleteTarget.amount)}?` : "This expense will be permanently deleted."}</DialogDescription>
          <div className="dialog-actions"><Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button><Button type="button" variant="destructive" disabled={pending} onClick={() => void deleteExpense()}><Trash2 /> Delete</Button></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

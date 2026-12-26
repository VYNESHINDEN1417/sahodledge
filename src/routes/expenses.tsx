import { createFileRoute } from "@tanstack/react-router";
import { ExpensesApp } from "@/features/payroll/expenses";

export const Route = createFileRoute("/expenses")({
  head: () => ({
    meta: [
      { title: "Sahod Ledger | Expenses" },
      { name: "description", content: "Track daily expenses and remaining pay by payroll cutoff." },
    ],
  }),
  component: ExpensesPage,
});

function ExpensesPage() {
  return <ExpensesApp />;
}

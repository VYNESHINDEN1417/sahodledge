import { createFileRoute } from "@tanstack/react-router";
import { PayrollApp, PayrollError, PayrollNotFound, Loading } from "@/features/payroll/app";
import { seedQuery } from "@/features/payroll/queries";
export const Route = createFileRoute("/settings")({
  loader: ({ context }) => context.queryClient.ensureQueryData(seedQuery),
  head: () => ({
    meta: [
      { title: "Pay Ledger — Payroll Settings" },
      {
        name: "description",
        content: "Manage salary, overtime rates, shift times, and payroll backup and restore.",
      },
      { property: "og:title", content: "Pay Ledger — Payroll Settings" },
      {
        property: "og:description",
        content: "Your personal payroll defaults, data backups, and PDF exports.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
  errorComponent: PayrollError,
  notFoundComponent: PayrollNotFound,
  pendingComponent: Loading,
});
function Page() {
  return <PayrollApp view="settings" />;
}

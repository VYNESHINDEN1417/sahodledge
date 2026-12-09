import { createFileRoute } from "@tanstack/react-router";
import { PayrollApp, PayrollError, PayrollNotFound, Loading } from "@/features/payroll/app";
import { seedQuery } from "@/features/payroll/queries";
export const Route = createFileRoute("/completed")({
  loader: ({ context }) => context.queryClient.ensureQueryData(seedQuery),
  head: () => ({
    meta: [
      { title: "Sahod Ledger | Completed Shifts" },
      {
        name: "description",
        content: "Review completed shifts in your active payroll cutoff and export them as a PDF.",
      },
      { property: "og:title", content: "Sahod Ledger | Completed Shifts" },
      {
        property: "og:description",
        content: "Your completed shifts for the active payroll cutoff.",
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
  return <PayrollApp view="completed" />;
}

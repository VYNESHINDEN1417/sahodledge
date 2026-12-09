import { createFileRoute } from "@tanstack/react-router";
import { PayrollApp, PayrollError, PayrollNotFound, Loading } from "@/features/payroll/app";
import { seedQuery } from "@/features/payroll/queries";
export const Route = createFileRoute("/payrolls")({
  loader: ({ context }) => context.queryClient.ensureQueryData(seedQuery),
  head: () => ({
    meta: [
      { title: "Sahod Ledger | Payroll History" },
      {
        name: "description",
        content:
          "Review recorded payroll cutoffs, shift details, paydays, and download payroll PDFs.",
      },
      { property: "og:title", content: "Sahod Ledger | Payroll History" },
      {
        property: "og:description",
        content: "Every recorded shift organized by payroll cutoff, with downloadable records.",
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
  return <PayrollApp view="payrolls" />;
}

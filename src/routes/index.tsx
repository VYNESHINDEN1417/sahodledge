import { createFileRoute } from "@tanstack/react-router";
import { PayrollApp, PayrollError, PayrollNotFound, Loading } from "@/features/payroll/app";
import { seedQuery } from "@/features/payroll/queries";
export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(seedQuery),
  head: () => ({
    meta: [
      { title: "Pay Ledger — Daily Earnings" },
      {
        name: "description",
        content: "Track today’s PHP earnings, overtime, and your active payroll cutoff.",
      },
      { property: "og:title", content: "Pay Ledger — Daily Earnings" },
      {
        property: "og:description",
        content: "Your daily earnings and active cutoff, accurately accounted for.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
  errorComponent: PayrollError,
  notFoundComponent: PayrollNotFound,
  pendingComponent: Loading,
});
function Index() {
  return <PayrollApp view="home" />;
}

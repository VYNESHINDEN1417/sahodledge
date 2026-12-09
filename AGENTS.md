<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Payroll architecture
- Keep payroll calculations and validation in the browser-safe domain module and store the rates on each shift; default changes must never rewrite historical earnings.
- Persist private payrolls with owner-scoped Cloud tables and atomic backup restoration; public seed records provide only the user-supplied initial preview, never a shared writable ledger.
- Import the SQL seed once through the account-creation trigger; never seed records on page load or through public server functions.
- Use separate Home, Payrolls, and Settings routes sharing the payroll feature and Query cache; URL navigation and payroll views remain consistent.
- Generate actual PDF files client-side with jsPDF and AutoTable; use PHP currency text so the built-in PDF font renders amounts reliably.
- Draw the payroll PNG directly on a canvas in image.ts (header through pay breakdown only); DOM/foreignObject capture taints or blanks on mobile.
- fetchSeed falls back to the built-in seed.ts copy when backend variables are missing or unreachable, so any host (e.g. Vercel) loads without config.

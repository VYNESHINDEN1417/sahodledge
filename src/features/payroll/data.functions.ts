import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
export const fetchSeed = createServerFn({ method: "GET" }).handler(async () => {
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  const url = process.env["SUPABASE_URL"];
  if (!key || !url) throw new Error("Payroll storage is unavailable.");
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`)
          headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
  const { data, error } = await client
    .from("payroll_seed")
    .select("date,time_in,time_out,regular,overtime_rate,regular_end,note")
    .order("date", { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
});

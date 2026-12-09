import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { fallbackSeed } from "./seed";
export const fetchSeed = createServerFn({ method: "GET" }).handler(async () => {
  const key =
    process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  const url = process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"];
  if (!key || !url) return fallbackSeed;
  try {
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
    if (error || !data?.length) return fallbackSeed;
    return data;
  } catch (e) {
    console.error(e);
    return fallbackSeed;
  }
});

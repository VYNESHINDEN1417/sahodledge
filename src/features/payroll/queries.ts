import { queryOptions } from "@tanstack/react-query";
import { fetchSeed } from "./data.functions";
import { shiftSchema } from "./domain";
export const seedQuery = queryOptions({
  queryKey: ["payroll-seed"],
  queryFn: async () => (await fetchSeed()).map((s) => shiftSchema.parse(s)),
  staleTime: Infinity,
});

import { useEffect } from "react";
import { useQuery, queryOptions } from "@tanstack/react-query";
import { getUpcoming, getAnticipated } from "./tmdb.functions";
import { calendarDay, type Contender } from "./upcoming";

type Calendar = Awaited<ReturnType<typeof getUpcoming>>;
const key = "playhub:release-calendar:v1";
const refresh = 5 * 60_000;

// The last successful public calendar can paint while the network refreshes.
// Never use this browser copy to decide which films are released on Home.
export function savedCalendar(): Calendar | undefined {
  if (typeof window === "undefined") return;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null") as Calendar | null;
    if (
      saved?.today === calendarDay() &&
      Array.isArray(saved.items) &&
      Array.isArray(saved.anticipated)
    )
      return saved;
  } catch {
    // Storage can be disabled or evicted.
  }
}

export const upcomingQ = queryOptions({
  queryKey: ["upcoming"],
  queryFn: ({ client }) =>
    getUpcoming().catch(() => client.getQueryData<Calendar>(["upcoming"]) ?? null),
  staleTime: (query) => (query.state.data ? refresh : 0),
  refetchInterval: refresh,
  refetchOnWindowFocus: true,
});

// Home already needs the calendar to filter postponed films. Use the same
// query and payload for both routes, including server-rendered results.
export function useCalendar() {
  const query = useQuery(upcomingQ);
  const data = query.data;
  useEffect(() => {
    if (!data?.items.length) return;
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch {
      // Continue with the in-memory query cache.
    }
  }, [data]);
  return query;
}

export const chartQ = queryOptions({
  queryKey: ["anticipated"],
  queryFn: async ({ client }) => {
    const items = await getAnticipated().catch(() => []);
    return items.length === 4
      ? items
      : (client.getQueryData<Contender[]>(["anticipated"]) ?? items);
  },
  staleTime: refresh,
  refetchInterval: refresh,
  refetchOnWindowFocus: true,
});

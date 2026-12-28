import { useQuery } from "@tanstack/react-query";
import type { PlayerTarget } from "@/lib/embed";
import { getDetails, getSeasonEpisodes } from "@/lib/tmdb.functions";
import { followingEpisode } from "@/lib/episode-playback";
import { calendarDay } from "@/lib/upcoming";

export function useNextEpisode(target: PlayerTarget | null) {
  const id = target?.id ?? 0;
  const season = target?.season ?? 1;
  const episode = target?.episode ?? 1;
  const enabled = target?.mediaType === "tv" && season > 0;
  const options = { staleTime: 5 * 60_000, retry: false, refetchOnWindowFocus: false };
  const { data: current } = useQuery({
    ...options,
    enabled,
    queryKey: ["episodes", id, season],
    queryFn: () => getSeasonEpisodes({ data: { id, season } }),
  });
  const finale =
    enabled &&
    current?.some((e) => e.episodeNumber === episode) &&
    !current.some((e) => e.episodeNumber > episode);
  const { data: details } = useQuery({
    ...options,
    enabled: !!finale,
    queryKey: ["details", "tv", id],
    queryFn: () => getDetails({ data: { id, mediaType: "tv" } }),
  });
  const { data: following } = useQuery({
    ...options,
    enabled: !!finale && !!details?.seasons.some((s) => s.seasonNumber === season + 1),
    queryKey: ["episodes", id, season + 1],
    queryFn: () => getSeasonEpisodes({ data: { id, season: season + 1 } }),
  });
  return target && enabled && current
    ? followingEpisode(target, current, following, calendarDay())
    : undefined;
}

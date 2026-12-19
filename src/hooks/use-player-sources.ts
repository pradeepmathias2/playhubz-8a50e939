import { useQuery } from "@tanstack/react-query";
import { embedSources, type PlayerTarget } from "@/lib/embed";

// Never block the default movie/TV source on the optional anime index.
export function usePlayerSources(target: PlayerTarget | null) {
  const { data: anime, isError } = useQuery({
    queryKey: ["anime-index"],
    queryFn: () => import("@/lib/anime-map"),
    enabled: !!target,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  return {
    sources: target ? embedSources(target, anime?.animeEpisode(target)) : [],
    pending: !anime && !isError,
  };
}

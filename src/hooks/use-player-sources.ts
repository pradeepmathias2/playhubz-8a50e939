import { useQuery } from "@tanstack/react-query";
import { embedSources, type PlayerTarget } from "@/lib/embed";

// Resolve mapped titles before opening the first iframe. On slow connections
// fall back to TMDB for this play, without swapping out a movie mid-stream.
async function loadAnimeIndex() {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      import("@/lib/anime-map"),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Anime index timed out")), 1800);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

export function usePlayerSources(target: PlayerTarget | null) {
  const { data: anime, isError } = useQuery({
    queryKey: ["anime-index"],
    queryFn: loadAnimeIndex,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    enabled: !!target,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  return {
    sources: target ? embedSources(target, anime?.animeEpisode(target)) : [],
    pending: !anime && !isError,
  };
}

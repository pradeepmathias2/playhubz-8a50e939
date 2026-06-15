# Fix the broken player by switching to vidlink.pro

## Problem
The player builds embed URLs against `https://vidsrc-embed.ru/embed` (in `src/lib/embed.ts`), which is no longer working. Your new provider, vidlink.pro, uses a different **path-based** URL format:

- Movies: `https://vidlink.pro/movie/{tmdbId}`
- TV: `https://vidlink.pro/tv/{tmdbId}/{season}/{episode}`

(The anime endpoint needs a MyAnimeList ID, which this app doesn't track — TMDB only — so anime is out of scope unless you later add MAL IDs.)

## Change

Edit `src/lib/embed.ts` so `buildEmbedUrls` returns vidlink.pro URLs first, with the old vidsrc URL kept as a second entry. The player already supports multiple sources: the "Try another source" button and the auto-advance timer cycle through the returned list, so keeping a fallback costs nothing.

New URL building:

```text
movie -> https://vidlink.pro/movie/{id}
tv    -> https://vidlink.pro/tv/{id}/{season}/{episode}
fallback (movie) -> https://vidsrc-embed.ru/embed/movie?tmdb={id}
fallback (tv)    -> https://vidsrc-embed.ru/embed/tv?tmdb={id}&season={s}&episode={e}
```

## What stays the same
- `PlayerProvider.tsx` needs no changes — it already maps over the URL array, shows a loading spinner, auto-advances after 12s, and exposes a manual "Try another source" button.
- Continue Watching, ratings, and auth are untouched.

## Notes
- The about:blank/cross-origin nature of these embeds means ad/popup behavior comes from the provider, not our code. The existing `sandbox` attributes already block popups escaping where possible.

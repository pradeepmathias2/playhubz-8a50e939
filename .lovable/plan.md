# Replace Trailers with VidSrc Full-Movie Player

Swap all YouTube trailer playback for a fullscreen VidSrc embed player, available everywhere (cards, hero, detail page), with provider fallbacks, Escape/close handling, and TV season/episode selection.

## What changes for you
- "Watch Now" / "Play" buttons stream the actual movie/show instead of a YouTube trailer.
- The hover Play icon on any poster opens the player instantly; clicking the rest of the card still opens the detail page.
- TV shows get a Season + Episode picker before playing; defaults to S1 E1.
- The player opens in a fade-in fullscreen overlay, closes via the ✕ button or Escape, and fully stops playback on close.
- If the primary streaming source is down, it auto-tries backup sources.

## New global player

Create a `PlayerProvider` (React context) mounted once in `src/routes/__root.tsx` so the player can be triggered from anywhere.

- Exposes `usePlayer()` returning `openPlayer({ mediaType, id, season?, episode? })`.
- Renders one shared modal (`PlayerModal`) — fullscreen overlay, `rgba(0,0,0,0.95)`, `z-index 9999`, flex-centered, fade-in (opacity 0→1 over 0.3s, via framer-motion `AnimatePresence`).
- Close button ✕: white, `2rem`, absolute top 20px / right 30px, `z-index 10000`. Escape key also closes.
- On close: set iframe `src=""` to stop playback, then unmount/hide.
- Loading state: "Loading…" / spinner shown until the iframe fires `onLoad`.

### Iframe
- `id="player-iframe"`, `width: 90vw`, `height: 80vh`, no border, `border-radius: 8px`, `allowFullScreen`, `allow="autoplay; encrypted-media"`, `referrerPolicy="origin"`.
- Mobile (`< 768px`): `width: 100vw`, `height: 50vh`.

### Provider fallback logic
A helper builds the ordered URL list per content type:
```text
Movie:
  1. https://vidsrc.cc/v2/embed/movie/{id}
  2. https://player.videasy.net/movie/{id}
  3. https://2embed.org/embed/movie/{id}
TV:
  1. https://vidsrc.cc/v2/embed/tv/{id}/{season}/{episode}
  2. https://player.videasy.net/tv/{id}/{season}/{episode}
  3. https://2embed.org/embed/tv/{id}/{season}/{episode}
```
The modal tracks a provider index. iframe `onError` (and a load-timeout safety net, since cross-origin iframes rarely fire `onError`) advances to the next provider. A small "Try another source" control is also shown so users can switch manually if a source loads but is broken.

## Detail page (`src/routes/title.$mediaType.$id.tsx`)
- Remove the embedded YouTube trailer iframe block and change the "Play Trailer" link into a "Play" button that calls `openPlayer(...)`.
- For movies: `openPlayer({ mediaType: "movie", id })`.
- For TV: render a Season + Episode selector (shadcn `Select`) populated from TMDB; "Play" uses the chosen season/episode (default S1 E1).
- Keep all existing TMDB data (banner, poster, overview, genres, rating, cast, director, similar) unchanged.

## Cards & hero
- `MovieCard`: the hover Play circle becomes a button that calls `openPlayer({ mediaType, id })` (stops link navigation); the card body still links to the detail page.
- `HeroCarousel`: "Watch Now" becomes a Play button that calls `openPlayer(...)`; "More Info" keeps linking to the detail page.

## TMDB data additions (`src/lib/tmdb.functions.ts` + `src/lib/tmdb.ts`)
- Extend `getDetails` to include `numberOfSeasons` and a `seasons` summary (season number + episode count) for TV.
- Add `getSeasonEpisodes` server function calling `/tv/{id}/season/{season}` returning episode numbers/names, used to populate the episode dropdown.

## Technical notes
- All TMDB calls stay server-side via `createServerFn`; VidSrc/Videasy/2embed URLs are plain client-side embeds (no API key).
- Player state lives in context; the modal is mounted inside `RootComponent` so `<Outlet />` remains intact.
- Responsive iframe sizing via Tailwind classes (`w-screen h-[50vh] md:w-[90vw] md:h-[80vh]`).

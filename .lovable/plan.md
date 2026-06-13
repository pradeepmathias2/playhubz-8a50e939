# Fix Streaming + Add Continue Watching

## Goal
1. Replace the streaming embed providers with **vidsrc-embed.ru**, mapped by TMDB id (matching the existing TMDB data).
2. Add a **Continue Watching** feature with a progress meter on cards.

## Part 1 — New embed provider

Rewrite `src/lib/embed.ts` so `buildEmbedUrls` returns vidsrc-embed.ru URLs only (old providers removed entirely):

```text
Movie:    https://vidsrc-embed.ru/embed/movie?tmdb={id}
TV show:  https://vidsrc-embed.ru/embed/tv?tmdb={id}&season={s}&episode={e}
```

Since there is now a single source, the player still keeps a small fallback list shape (just one URL) so the existing "Try another source" / auto-advance logic in `PlayerProvider.tsx` keeps working without crashing — the button simply reloads the same source. No other changes to the modal markup needed.

## Part 2 — Continue Watching (progress meter)

Because the player is a cross-origin iframe, exact playback position can't be read. We approximate progress by tracking watch sessions locally (no login required):

- New `src/lib/watch-progress.ts` — a small localStorage store:
  - On `openPlayer`, record the title (id, mediaType, title, poster, season/episode, `startedAt`).
  - While the player modal is open, increment an elapsed timer; map elapsed time to an approximate percent (capped, e.g. ~0–95%) and persist it.
  - Expose `getContinueWatching()` (most recent first), `getProgress(id)`, and `clearProgress(id)`.
  - Fire a `window` event on update so the UI refreshes.

- `PlayerProvider.tsx` — call into the store when a title opens and tick progress while open; save final progress on close.

- `MovieCard.tsx` — render a thin progress bar (meter) along the bottom of the thumbnail when a saved progress value exists for that title.

- Home page (`src/routes/index.tsx`) — add a **"Continue Watching"** row at the top (above other rows) that reads from the store and renders the watched titles with their meters; hidden when empty. Each card resumes via `openPlayer` (TV resumes the saved season/episode).

## Technical notes
- All progress data is client-side (localStorage) — works without authentication. If you later want it synced per-user across devices, we can add a Supabase table and server functions in a follow-up.
- No TMDB changes; the same ids already loaded feed straight into the new embed URLs.
- No database migration required for this plan.

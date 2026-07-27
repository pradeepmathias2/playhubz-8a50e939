## Goals
1. Keep the current `vidsrc-embed.ru` player as primary — don't touch what works.
2. Add `vidsrc.to` as a fallback so titles that fail on the primary still play.
3. Add a Hindi/Bollywood row on the home page.
4. Stop the same movies appearing in multiple rows.

## 1. Player: add vidsrc.to as fallback (no replacement)

In `src/lib/embed.ts`, `buildEmbedUrls(target)` returns an ordered list — primary first, fallback second:

```text
Movie:  [ vidsrc-embed.ru/embed/movie?tmdb={id},
          vidsrc.to/embed/movie/{id} ]

TV:     [ vidsrc-embed.ru/embed/tv?tmdb={id}&season={s}&episode={e},
          vidsrc.to/embed/tv/{id}/{s}/{e} ]
```

In `src/components/player/PlayerProvider.tsx`:
- Track `attemptIndex` state (default 0), reset when a new target opens.
- Render `urls[attemptIndex]` in the iframe.
- If the iframe fires `onError`, or hasn't fired `onLoad` within ~8s, advance `attemptIndex` to try the next URL. Keep the existing branded loader visible during the switch.
- If all URLs are exhausted, show the existing "Open in new tab" fallback UI.

Primary URL and all other player behavior (sandbox flags, Continue Watching progress writes, close handling) stay exactly as they are.

## 2. Hindi / Bollywood row

TMDB has no "Hindi" genre — it's a language. Add:
- `getBollywood()` in `src/lib/tmdb.functions.ts` calling `GET /discover/movie?with_original_language=hi&sort_by=popularity.desc&region=IN`.
- A `<ContentRow title="Bollywood & Hindi" …>` on `src/routes/index.tsx`, placed above the genre rows.

vidsrc-embed.ru already indexes by TMDB id, so Hindi titles play through the same primary URL — no player changes needed for language.

## 3. De-duplicate rows on home page

Cause: Trending / Popular / Now Playing / Top Rated / genre endpoints overlap, so blockbusters appear in 4–5 rows.

Fix (render-only, no extra API calls):
- Add `dedupeAgainst(seen: Set<string>, items: TmdbItem[])` in `src/lib/tmdb.ts` that filters items whose `${mediaType}-${id}` is already in `seen`, then adds survivors.
- In `src/routes/index.tsx`, walk rows top-to-bottom (Continue Watching → Trending → Bollywood → Popular → New Releases → Top Rated → each genre) and run each list through the deduper before passing to `<ContentRow>`.
- Hide a row if it ends up empty after dedupe.

## 4. Verify
- Play a movie known to work on vidsrc-embed.ru → primary loads, no fallback triggered.
- Play a movie that fails on the primary → fallback vidsrc.to loads automatically.
- Play a Hindi title from the new row and a TV episode → both work.
- Scroll `/` → no title appears in more than one row.

## Notes
- No schema / backend changes.
- Rating meter, Continue Watching, auth, and sandbox handling untouched.

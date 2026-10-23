# Architecture rules
- Derive sitemap static URLs from required route inclusion decisions; exclude auth and arbitrary external TMDB title IDs without an owned exhaustive public catalogue, and omit non-authoritative lastmod values.
- Keep single-provider player URL construction in browser-safe helpers; load errors and timeouts offer reload or a new tab rather than changing providers.
- Keep TMDB calls inside server functions; shared calendar/date helpers are browser-safe so the release-day rules can be tested independently.
- Persist the upcoming catalogue in a read-only public cache, with server-only refresh writes; discovery ranking must never delete an unreleased known title.
- Use Indian calendar days and each cinema's home-country theatrical dates (US English, JP Japanese, IN Indian), falling back to TMDB primary dates when unavailable, to avoid premiere dates evicting theatrical releases.
- Prime all homepage row queries concurrently and progressively reveal rows in deduplicated display order; unrelated slow rows must not delay the first posters.
- Keep rating labels and colours in the browser-safe shared module `src/lib/ratings.ts`; every surface that shows a vote (meter, card badges, counters) imports from it so a vote never renders in a colour that disagrees with the meter.
- Virtual Theatre rooms are CSS-3D DOM scenes (not WebGL); the host's tab is screen-captured and streamed to guests over the room WebRTC mesh (fixed voice/video/movie-audio slots, replaceTrack only) because the cross-origin player can't be controlled, synced or used as a texture; room codes persist in the database, while presence, show state and signalling travel over a per-room realtime channel.
- The app MCP server lives in src/lib/mcp (one tool per file) and verifies Supabase OAuth tokens; tools use the caller-scoped client so RLS decides access, never a service-role key.

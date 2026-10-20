# Architecture rules
- Keep player URL construction in browser-safe helpers; backup selection is explicit, never triggered by load errors or timeouts, so the primary stream stays untouched.
- Keep TMDB calls inside server functions; shared calendar/date helpers are browser-safe so the release-day rules can be tested independently.
- Persist the upcoming catalogue in a read-only public cache, with server-only refresh writes; discovery ranking must never delete an unreleased known title.
- Use Indian calendar days and each cinema's home-country theatrical dates (US English, JP Japanese, IN Indian), falling back to TMDB primary dates when unavailable, to avoid premiere dates evicting theatrical releases.
- Prime all homepage row queries concurrently and progressively reveal rows in deduplicated display order; unrelated slow rows must not delay the first posters.
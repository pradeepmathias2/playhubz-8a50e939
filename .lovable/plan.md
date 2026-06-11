# PlayHub — Premium OTT Streaming Platform

A Netflix-quality streaming UI built on this project's stack (TanStack Start + React 19 + Tailwind + Supabase), using **TMDB** for movie/show data, **Hugging Face Inference API** for natural-language recommendations and semantic search, and **Supabase** for auth, voting, watchlist, reviews, and admin.

## Stack reality (vs. your original spec)
- **Framework:** TanStack Start (not Next.js) — same SSR/full-stack capability, file-based routing.
- **AI (recommendations + search intelligence):** Hugging Face Inference API (you provide the token, stored as a server secret).
- **Content:** TMDB API — you provide the API key, stored as a server secret; all TMDB calls run server-side via TanStack server functions.
- **Search:** TMDB + Postgres, enhanced with Hugging Face semantic understanding (no Meilisearch infra).

## Brand & design system (applied first, used everywhere)
- Tokens in `src/styles.css`: primary Rose Pink `#FF4F8B`, base Black `#000`, surface Dark Gray `#121212`, text White. Cinematic dark theme only — no bright white backgrounds.
- Glassmorphism cards, premium gradients, soft shadows, smooth Framer Motion transitions.
- Distinctive type pairing (display + body), not default Inter.
- Fully responsive: desktop, tablet, mobile.

---

## Phase 1 — Foundation + cinematic browsing (TMDB)
**Goal:** A beautiful, working streaming front end powered by real TMDB data.
- Design system tokens + global dark theme + fonts.
- Store `TMDB_API_KEY` secret; build server functions wrapping TMDB (trending, popular, by-genre, details, credits, videos, search).
- **Homepage:** fullscreen auto-sliding hero carousel (poster backdrop, title, description, Watch / Watchlist buttons), then horizontal content rows (Trending, Popular, New Releases, Action, Comedy, Horror, Sci-Fi, Top Rated). Rows: drag, touch swipe, left/right arrows, Netflix hover (scale + rating/year/runtime/genres/play).
- **Movie/show details page:** large banner, trailer player (TMDB YouTube key), poster, description, genres, release date, runtime, cast, director, rating, similar content, action buttons.
- Loading skeletons, lazy loading, fade-in / scroll-triggered animations.
- **Search:** instant search against TMDB with real-time suggestions and a results page.

## Phase 2 — Auth + user features (Supabase)
- Supabase Auth: email/password, register, forgot/reset password, and **Google** (via Lovable OAuth broker). Managed `_authenticated` route gate.
- DB tables (with GRANTs + RLS): `profiles`, `watchlist`, `watch_history`, `votes`, `reviews`, `review_likes`, `search_history`, `user_roles` (separate roles table; you = admin).
- **Watchlist:** add/remove movies & series, persisted per user.
- **Profile page:** avatar, username, watch history, favorites, watchlist, your community votes.

## Phase 3 — Community voting + reviews (realtime)
- **Community meter** per title: 🔥 Perfect / 👍 Good / 😐 Timepass, one vote per user, live percentages + counts.
- Supabase Realtime so results update live for all viewers.
- **Reviews & comments:** star rating, text, like a review, sort by Most Helpful / Newest / Highest Rated.

## Phase 4 — AI recommendation engine + smart search (Hugging Face)
- Store `HUGGINGFACE_API_KEY` secret; all calls run server-side via TanStack server functions.
- "What are you in the mood to watch today?" box accepting natural language.
- Server function uses Hugging Face Inference API to analyze the query — sentiment/mood/genre intent/keywords (e.g. zero-shot classification + embeddings) — then maps the intent to TMDB queries and returns results with **why recommended**, **match %**, and **category**.
- **Smart search:** Hugging Face embeddings/semantic matching layered over TMDB + Postgres records for fuzzy, intent-aware results and suggestions.
- Graceful handling of HF API errors (rate limit / model cold-start / failures) surfaced in the UI.

## Phase 5 — Admin dashboard
- Role-gated admin area (your account only via `user_roles`).
- Since content comes from TMDB, admin focuses on: curating featured/hero titles and custom rows, moderating reviews/comments, managing users, and viewing analytics (popular titles, search analytics, vote activity).
- Optional custom-content upload (your own posters/banners/metadata via Supabase Storage) with auto slug generation, categorization, and search indexing — built here if you want manual content alongside TMDB.

---

## Technical notes
- All TMDB and Hugging Face calls go through `createServerFn` (keys stay server-side); loaders use TanStack Query (`ensureQueryData` + `useSuspenseQuery`).
- Each major surface (home, details, search, profile, admin) is its own route with route-specific SEO `head()` metadata.
- Realtime subscriptions live inside `useEffect` with cleanup.
- Roles stored in a dedicated `user_roles` table with a `has_role` security-definer function — never on profiles.

## What I need from you
- The **TMDB API key** (requested securely at Phase 1).
- The **Hugging Face API token** (requested securely at Phase 4).
- Confirm whether you also want the manual upload/Storage path in Phase 5, or TMDB-only content.

I'll build phase by phase, verifying each before moving on. Approving starts Phase 1.
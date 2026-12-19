# PlayHub Stream

Build a premium OTT streaming platform called PlayHub inspired by Netflix, Disney+, Prime Video, and modern streaming services.

BRAND IDENTITY

Website Name: PlayHub

Theme:

Luxury Streaming Platform

Premium Cinematic Experience

Modern Entertainment Hub

Color Scheme:

Primary: Rose Pink (#FF4F8B)

Secondary: Black (#000000)

Accent: Dark Gray (#121212)

Text: White (#FFFFFF)

Design Style:

Netflix-inspired UI

Glassmorphism effects

Smooth animations

Cinematic look

Premium gradients

Responsive on Desktop, Tablet, and Mobile

Fast-loading optimized experience

Avoid bright white backgrounds.

The entire platform should feel like a high-end streaming service.

HOMEPAGE

Create a cinematic homepage with:

Hero Banner

Large fullscreen hero slider.

Features:

Auto-sliding banners

Smooth transitions

Background movie posters

Movie title

Description

Watch Now button

Add to Watchlist button

Hero carousel should automatically slide every few seconds similar to Netflix.

CONTENT ROWS

Create horizontal scrolling content sections.

Examples:

Trending Now

Popular on PlayHub

New Releases

Recently Added

Action Movies

Comedy Movies

Horror Collection

Sci-Fi Collection

Top Rated

Recommended For You

Continue Watching

Each row should:

Scroll horizontally

Support mouse drag

Support touch swipe

Auto animate smoothly

Show left/right arrows

Netflix-style hover animation:

When hovering:

Card slightly enlarges

Shows rating

Shows year

Shows runtime

Shows genres

Shows play button

MOVIE DETAILS PAGE

When user clicks any movie/show:

Display:

Large banner

Trailer player

Movie poster

Description

Genres

Release date

Duration

Cast

Director

Rating

Similar content section

Buttons:

Play

Add to Watchlist

Share

Like

AI RECOMMENDATION ENGINE

Create a dedicated AI recommendation search box.

Title:

"What are you in the mood to watch today?"

User can type natural language:

Examples:

I want something funny

Give me a mind-blowing thriller

Something emotional

Feel-good movie

Dark psychological drama

Timepass action movie

Romantic movie with happy ending

Sci-fi similar to Interstellar

AI should analyze:

Sentiment

Mood

Genre intent

Keywords

Then recommend matching movies/shows.

Display:

Why this was recommended

Match percentage

Recommended category

Use OpenAI API integration.

COMMUNITY RATING SYSTEM

Integrate Supabase.

Every movie/show should have a public community meter.

Three voting options:

🔥 Perfect
👍 Good
😐 Timepass

Users can vote once.

Store votes in Supabase.

Display live results:

Perfect: 2,351 votes

Good: 1,842 votes

Timepass: 541 votes

Show percentages visually.

Example:

Perfect 55%

Good 35%

Timepass 10%

Results update in real-time for all users.

Voting should feel like a public community recommendation system.

WATCHLIST SYSTEM

Users can:

Save movies

Save series

Remove from watchlist

Store watchlist in Supabase.

USER ACCOUNTS

Authentication using Supabase Auth.

Features:

Email login

Password login

Google Login

Register

Forgot Password

Profile Page

Profile should display:

Avatar

Username

Watch History

Favorites

Watchlist

Community Votes

SEARCH SYSTEM

Create a fully functional search engine.

Search by:

Movie title

Series title

Genre

Tags

Actors

Directors

Features:

Instant search

Real-time suggestions

Fuzzy search

Search history

Trending searches

No fake results.

Search must query actual database records.

ADMIN DASHBOARD

Admin can:

Upload movies

Upload series

Upload posters

Upload banners

Edit metadata

Delete content

Manage users

View analytics

View search analytics

Moderate content

DATABASE

Use Supabase as primary backend.

Tables:

Users

Movies

Series

Genres

Cast

Directors

Ratings

Votes

Watchlist

WatchHistory

Comments

Reviews

Recommendations

Analytics

COMMENTS & REVIEWS

Movie page should include:

User Reviews

Star Rating

Comments

Like Review

Sort By:

Most Helpful

Newest

Highest Rated

Store everything in Supabase.

CONTENT MANAGEMENT

I will upload my own:

Posters

Banners

Metadata

Movie information

Create upload forms that automatically:

Store content

Generate slugs

Categorize content

Index content for search

Display across the entire platform automatically

ANIMATIONS

Premium OTT-level animations.

Include:

Smooth page transitions

Card hover effects

Hero banner transitions

Loading skeletons

Fade-in sections

Infinite scrolling

Lazy loading

Scroll-triggered animations

Everything should feel polished and premium.

TECH STACK

Frontend:

Next.js 15

TypeScript

Tailwind CSS

Framer Motion

Shadcn UI

Backend:

Supabase

PostgreSQL

Supabase Auth

Supabase Realtime

Search:

Meilisearch

AI:

OpenAI API

Storage:

Supabase Storage

Deployment:

Vercel

Architecture:

Production-ready

SEO optimized

Fast loading

Scalable

Mobile-first

The final result should feel like a professional Netflix-quality streaming platform with modern AI-powered recommendations, real-time community voting, beautiful animations, premium dark UI, and seamless user experience.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://playhubz.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/a78a6a6d-3b56-46a2-8df0-c3429586033f).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Watching together

Sign in, open a title, choose **Theatre**, and share the room code. Guests join from the Theatre page. The host selects **Source** before starting the show. No screen capture is required.

- **Synced video link** works across devices that can play the same public HTTPS MP4 or WebM. Use a direct, seekable URL without credentials, a query string, or a fragment. Everyone in the room can see it. Guests select **Join video** to approve the source. The host controls the timeline, including pauses and seeks. A guest may need to tap play once for browser audio permissions.
- **Play a file for everyone** is available on hosting browsers with media element capture and WebRTC support, such as desktop Chrome. Select a file you have permission to share and keep the tab open. Only the video's tracks travel to peers. Voice and video depend on WebRTC connectivity. The host needs enough upload bandwidth for each guest. If a connection stalls, guests can reconnect or follow along with their own copy.
- **Playback source** lets the host choose the same sandboxed player for everyone. Embedded players share the start countdown. Each viewer controls their own timeline. Use a direct link or a shared file for synchronized playback.
- The default is Cineverse Strange. The picker also offers Loki, Vision, Orion, Shuri, Hulk and Nxsha. A server can refuse embedding or show ads inside its frame. Switching servers always keeps the sandbox enabled.
- Anime options load on demand from the [PlexAniBridge mappings](https://github.com/eliasbenb/PlexAniBridge-Mappings) snapshot. Run `node scripts/anime-map.mjs` to rebuild the index. The [MIT license](src/lib/anime-map.LICENSE) accompanies the generated data.

## Catalog and checks

Set `TMDB_API_KEY` on the server for live discovery and search. The public Supabase client can read the upcoming calendar. Cache refresh writes require the server-side `SUPABASE_SERVICE_ROLE_KEY`. Keep both secrets out of client builds.

With Bun installed, use the committed lockfile for reproducible checks.

```sh
bun install --frozen-lockfile
bun test
npx tsc --noEmit
npm run build
npm run preview
```

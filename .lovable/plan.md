## Goal
Switch streaming to vidsrc-embed.ru, show a single custom loading animation, and reduce ad pop-ups as much as technically possible.

## 1. Swap the embed provider (`src/lib/embed.ts`)
Replace the vidlink.pro URL builder with vidsrc-embed.ru using its documented query format:

```text
Movie:   https://vidsrc-embed.ru/embed/movie?tmdb={id}&autoplay=1
TV/ep:   https://vidsrc-embed.ru/embed/tv?tmdb={id}&season={s}&episode={e}&autoplay=1
TV root: https://vidsrc-embed.ru/embed/tv?tmdb={id}
```

All other vidlink references are removed.

## 2. Single, custom loading animation (`src/components/player/PlayerProvider.tsx`)
Right now there are two spinners visible because:
- The app shows its own "Loading…" spinner.
- The provider site shows its own loader inside the iframe.

We can only control our own overlay (the iframe is cross-origin). To make it feel like one clean loader, I'll:
- Keep a single branded full-screen loader overlay that sits **on top** of the iframe and only disappears on `onLoad` (so the provider's internal loader is hidden behind ours until the page is ready).
- Replace the small generic spinner with one custom branded animation (pulsing logo-style loader + label), centered over a solid black backdrop.

This guarantees the user sees exactly one loading animation from our side.

## 3. Reduce ads (honest scope)
The ads come from inside the provider's own iframe (cross-origin), so the app **cannot** read or delete elements inside it — no external code can truly "black out" another site's iframe contents. What I *can* do to cut the random pop-ups/redirects:
- Add a `sandbox` attribute that allows playback (`allow-scripts allow-same-origin allow-forms allow-presentation`) but **omits** `allow-popups` / `allow-top-navigation`, which blocks the new-tab ad redirects that fire on pause/forward clicks.
- Keep `referrerPolicy` and an "Open in new tab" fallback in case a provider refuses sandboxed playback.

Trade-off to confirm: some providers refuse to run when sandboxed and show a "Please Disable Sandbox" screen (we hit this with vidlink). I'll test vidsrc-embed.ru both ways and use sandbox only if playback still works; if it doesn't, I'll fall back to no-sandbox so movies still play, since blocking in-iframe ads completely isn't possible from outside.

## 4. Verify
- Open a movie (e.g. tmdb 385687) and a TV episode in preview, confirm the embed URL is correct, only one loader shows, and playback works.

## Technical notes
- `buildEmbedUrls` keeps returning an array so the reload/next-source logic stays intact.
- No backend or schema changes.</content>
<summary>Switch to vidsrc-embed.ru, use one custom loader, and reduce ads via iframe sandbox where playback allows.</summary>
</invoke>

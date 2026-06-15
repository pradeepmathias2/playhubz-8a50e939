## What I found

- The app code is already using only `vidlink.pro`:
  - Movies: `https://vidlink.pro/movie/{tmdbId}`
  - TV: `https://vidlink.pro/tv/{tmdbId}/{season}/{episode}`
- I searched the app code and did not find any remaining `vidsrc` player URL.
- The player iframe in `src/components/player/PlayerProvider.tsx` currently has no `sandbox` attribute.
- I tested `/title/movie/931285` directly and the video started playing, so the current app iframe code can work.

## What is stopping it

The “Please Disable Sandbox” screen is coming from Vidlink itself. Since our iframe no longer has `sandbox`, the likely blocker is the Lovable/editor preview wrapper or a stale preview tab: the app can be running inside a sandboxed parent iframe, and Vidlink detects that ancestor sandbox even if our own iframe is clean.

In short: this is not a remaining `vidsrc` URL, and not a `sandbox` attribute left in the player file. It is the embed provider refusing to run inside a sandboxed preview/frame environment.

## How I will solve it

1. Keep the current Vidlink embed URLs and make sure `vidsrc` stays fully removed.
2. Add a safe fallback in the player modal:
   - If the app is running inside another iframe, show/open a direct Vidlink player option in a new tab.
   - A new tab is not inside the preview sandbox, so Vidlink will not show the sandbox warning.
3. Clean up the player controls:
   - Replace “Try another source” when there is only one Vidlink source with a clearer reload/open-source action.
   - Keep the normal inline modal player for the real direct/published site, where it already works.
4. Verify by opening the same movie again and checking that the Vidlink URL is correct and the sandbox workaround is available when preview framing blocks playback.

## Expected result

- Direct/published app: movie plays inline in the modal.
- Lovable/editor preview or any sandboxed parent frame: user gets a direct open-player fallback instead of being stuck on “Please Disable Sandbox”.
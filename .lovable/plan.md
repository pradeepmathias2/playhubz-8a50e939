# Easy, smooth theatre joining

## Where to type the code today
Right now the only way in is the small "Join with code" link on a movie page, which opens the Join a Theatre page. That's hard to find, and joining looks up the room twice, which causes the lag and the sudden cut.

## What changes
1. **Join button in the top bar** — a small ticket icon next to Upcoming and Watchlist, on phone and computer, that opens the Join a Theatre page from anywhere.
2. **Quick join on the home page** — a slim "Got a theatre code?" box under the top movie slider.
3. **Share an invite link, not just a code** — tapping the code inside the room copies a link (for example playhubz.lovable.app/theatre/ABC123), and on phones it opens the share menu. Friends tap the link and go straight into the room. The code still works the normal way too.
4. **Auto-join** — once the 6th letter is typed (or a code is pasted), it joins on its own, no button needed. Letters show in 6 separate boxes.
5. **No lag or sudden cut**
   - The room is looked up once and reused, so entering is instant.
   - A short "Entering theatre…" curtain animation plays while the room opens, then fades into the room. No blank screen in between.
   - The theatre page loads in the background as soon as you open the join page.
   - Clear messages for a wrong code or not being signed in. After signing in you come back to the room you were joining.

## Technical details
- Navbar: add a `/theatre` link (Ticket icon, label hidden on mobile).
- Home: small code form under the hero that reuses the join logic.
- Room lookups go through a shared query cache keyed by code (`["theatre-room", code]`). The join page fills the cache with `queryClient.ensureQueryData`, and `theatre.$code` reads the same entry, so it doesn't look the room up again.
- Join page: OTP-style 6-cell input that auto-submits, accepts pasted codes or full links, and preloads the `/theatre/$code` route.
- Room: entrance overlay of fading curtains about 600ms long. The copy button copies the full URL and uses `navigator.share` when it's available.
- Auth: if you're signed out, the room code is saved and you're sent back to it after signing in.

## Problem

Your "Perfect" vote is stored in `movie_votes` (confirmed via DB query), but the Community Rating meter still shows 0 votes. Root cause: the `get_vote_stats(text, integer)` Postgres function has EXECUTE privilege only for `service_role` — not `anon` or `authenticated`. `getVoteStats` calls it with the publishable (anon) key, so the RPC is rejected and the UI falls back to 0.

## Fix

Add a migration that grants EXECUTE on `public.get_vote_stats(text, integer)` to `anon` and `authenticated`. Function stays `SECURITY DEFINER` so it can read across users without exposing rows.

```sql
GRANT EXECUTE ON FUNCTION public.get_vote_stats(text, integer) TO anon, authenticated;
```

No app code changes needed. After the migration, revisit the title page — stats query will invalidate on next vote and the needle will swing to Perfect.

## Verification

- Re-run `SELECT * FROM get_vote_stats('movie', 1368337);` as the anon role equivalent (via server fn) and confirm it returns `{rating: 3, cnt: 1}`.
- Reload the title page: meter should show "Perfect · 1 vote".

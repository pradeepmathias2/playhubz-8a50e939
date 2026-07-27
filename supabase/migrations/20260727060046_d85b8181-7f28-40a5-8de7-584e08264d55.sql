REVOKE EXECUTE ON FUNCTION public.get_vote_stats(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_vote_stats(text, integer) TO service_role;
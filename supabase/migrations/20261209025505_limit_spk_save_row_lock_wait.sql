-- Prevent concurrent autosaves of the same SPK from exhausting the PostgREST pool.
-- Conflicting saves fail quickly; browser drafts remain available for retry.
ALTER FUNCTION public.save_spk(jsonb) SET lock_timeout = '5s';

-- Fase 1 · La función del bloqueo de apertura solo la usa el disparador; no debe poder llamarse desde la API.
revoke all on function public.store_settings_guard_live() from public, anon, authenticated;

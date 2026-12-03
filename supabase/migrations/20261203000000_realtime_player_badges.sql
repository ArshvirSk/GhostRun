-- Enable Supabase Realtime postgres_changes events for player_badges
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'player_badges'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.player_badges;
  END IF;
END
$$;

ALTER TABLE public.player_badges REPLICA IDENTITY FULL;

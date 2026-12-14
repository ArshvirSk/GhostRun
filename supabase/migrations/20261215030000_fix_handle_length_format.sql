-- Ensure auto-generated handles in standardize_profile_codename always satisfy profiles_handle_format:
-- 3..20 chars, alphanumeric start/end, no double underscores, collision-safe.
CREATE OR REPLACE FUNCTION public.standardize_profile_codename()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  base_handle text;
  candidate_handle text;
  tag_suffix text;
BEGIN
  IF NEW.display_name IS NOT NULL THEN
    NEW.display_name := upper(regexp_replace(trim(NEW.display_name), '\s+', ' ', 'g'));
  END IF;

  IF NEW.tagline IS NOT NULL THEN
    NEW.tagline := upper(regexp_replace(trim(NEW.tagline), '[^A-Za-z0-9]', '', 'g'));
  END IF;
  IF NEW.tagline IS NULL OR NEW.tagline = '' THEN
    NEW.tagline := upper(substr(replace(NEW.id::text, '-', ''), 1, 4));
  END IF;

  IF NEW.handle IS NULL AND NEW.display_name IS NOT NULL THEN
    base_handle := lower(regexp_replace(trim(NEW.display_name), '[^a-zA-Z0-9]+', '_', 'g'));
    base_handle := regexp_replace(base_handle, '_+', '_', 'g');
    base_handle := regexp_replace(base_handle, '^_+|_+$', '', 'g');
    IF base_handle = '' THEN
      base_handle := 'operative';
    END IF;

    tag_suffix := lower(substr(NEW.tagline, 1, 4));
    candidate_handle := regexp_replace(substr(base_handle, 1, 20), '_+$', '', 'g');

    IF char_length(candidate_handle) < 3 THEN
      candidate_handle := candidate_handle || '_' || tag_suffix;
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.handle = candidate_handle::citext AND p.id <> NEW.id
    ) THEN
      candidate_handle := regexp_replace(substr(base_handle, 1, 15), '_+$', '', 'g') || '_' || tag_suffix;
      IF EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.handle = candidate_handle::citext AND p.id <> NEW.id
      ) THEN
        candidate_handle := regexp_replace(substr(base_handle, 1, 11), '_+$', '', 'g') || '_' || substr(replace(NEW.id::text, '-', ''), 1, 8);
      END IF;
    END IF;

    NEW.handle := candidate_handle::citext;
  END IF;

  RETURN NEW;
END;
$$;

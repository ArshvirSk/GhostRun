-- NF-07 Upgrade: Team Radio Push-to-Talk Voice Clips (up to 8s)

-- 1. Extend team_messages schema for encrypted-channel voice notes
do $$
declare
  v_constraint text;
begin
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.team_messages'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%kind%'
  loop
    execute format('alter table public.team_messages drop constraint if exists %I', v_constraint);
  end loop;
end $$;

alter table public.team_messages
  add constraint team_messages_kind_check
  check (kind in ('text', 'chip', 'system', 'voice'));

alter table public.team_messages
  add column if not exists audio_url text,
  add column if not exists audio_duration_s integer check (audio_duration_s is null or (audio_duration_s between 1 and 8)),
  add column if not exists waveform jsonb not null default '[]'::jsonb;

-- 2. Provision storage bucket & RLS policies for ephemeral 7-day radio voice clips
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'radio-voice',
  'radio-voice',
  true,
  524288,
  array['audio/mp4', 'audio/m4a', 'audio/3gpp', 'audio/aac', 'audio/webm', 'audio/mpeg']
)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'radio_voice_insert_own'
  ) then
    create policy radio_voice_insert_own on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'radio-voice'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'radio_voice_select_auth'
  ) then
    create policy radio_voice_select_auth on storage.objects
      for select to authenticated
      using (bucket_id = 'radio-voice');
  end if;
end $$;

-- 3. Upgrade send_team_message RPC backward-compatibly for voice payloads
create or replace function public.send_team_message(
  p_game_id uuid,
  p_kind text,
  p_body text,
  p_audio_url text default null,
  p_audio_duration_s integer default null,
  p_waveform jsonb default null
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_caller_id uuid := auth.uid();
  v_player record;
  v_game record;
  v_recent_1s integer;
  v_recent_60s integer;
  v_clean_body text;
  v_clean_url text;
  v_clean_duration integer;
  v_clean_wave jsonb;
  v_new_msg record;
begin
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_game from public.games where id = p_game_id;
  if not found then
    raise exception 'Game not found';
  end if;

  select p.*, pr.display_name into v_player
  from public.players p
  join public.profiles pr on pr.id = p.user_id
  where p.game_id = p_game_id and p.user_id = v_caller_id;

  if not found then
    raise exception 'Player not in this game';
  end if;

  if v_player.status not in ('active', 'tagged') then
    raise exception 'Player cannot send messages in current status';
  end if;

  if p_kind not in ('text', 'chip', 'system', 'voice') then
    raise exception 'Invalid message kind';
  end if;

  v_clean_body := trim(coalesce(p_body, ''));
  if char_length(v_clean_body) < 1 or char_length(v_clean_body) > 200 then
    raise exception 'Message length must be between 1 and 200 characters';
  end if;

  if p_kind = 'voice' then
    v_clean_url := trim(coalesce(p_audio_url, ''));
    if v_clean_url !~* '^https://.+' then
      raise exception 'Voice message requires valid HTTPS audio URL';
    end if;
    v_clean_duration := coalesce(p_audio_duration_s, 1);
    if v_clean_duration < 1 or v_clean_duration > 8 then
      raise exception 'Voice note duration must be between 1 and 8 seconds';
    end if;
    v_clean_wave := coalesce(p_waveform, '[]'::jsonb);
  else
    v_clean_url := null;
    v_clean_duration := null;
    v_clean_wave := '[]'::jsonb;
  end if;

  -- Rate limit: max 1 per second
  select count(*) into v_recent_1s
  from public.team_messages
  where sender_player_id = v_player.id
    and created_at >= (now() - interval '1 second');

  if v_recent_1s >= 1 then
    raise exception 'Rate limit exceeded: wait a moment before sending again';
  end if;

  -- Rate limit: max 20 per minute
  select count(*) into v_recent_60s
  from public.team_messages
  where sender_player_id = v_player.id
    and created_at >= (now() - interval '60 seconds');

  if v_recent_60s >= 20 then
    raise exception 'Rate limit exceeded: too many radio messages this minute';
  end if;

  insert into public.team_messages (
    game_id,
    team,
    sender_player_id,
    sender_user_id,
    sender_name,
    kind,
    body,
    audio_url,
    audio_duration_s,
    waveform
  ) values (
    p_game_id,
    v_player.team::text,
    v_player.id,
    v_caller_id,
    v_player.display_name,
    p_kind,
    v_clean_body,
    v_clean_url,
    v_clean_duration,
    v_clean_wave
  )
  returning * into v_new_msg;

  return jsonb_build_object(
    'id', v_new_msg.id,
    'game_id', v_new_msg.game_id,
    'team', v_new_msg.team,
    'sender_player_id', v_new_msg.sender_player_id,
    'sender_user_id', v_new_msg.sender_user_id,
    'sender_name', v_new_msg.sender_name,
    'kind', v_new_msg.kind,
    'body', v_new_msg.body,
    'audio_url', v_new_msg.audio_url,
    'audio_duration_s', v_new_msg.audio_duration_s,
    'waveform', v_new_msg.waveform,
    'created_at', v_new_msg.created_at
  );
end;
$$;

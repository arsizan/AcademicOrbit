-- 25 Dec 2026: the mobile app's own notification sound.
--
-- The new app (APK) plays a voice instead of the phone's ringtone: "You have
-- a new notification from AcademicOrbit". On Android a notification's sound
-- belongs to its channel and is fixed when the channel is made, so the new
-- app makes two new channels with that sound:
--   ao_alerts_voice   ("Notifications")  instead of "default"
--   ao_messages_voice ("Messages")       instead of "messages"
-- and tells the server so with register_push_token_with_sound(..., 'voice').
-- From then on its pushes go to the new channels, with the sound file named
-- too (Android 7 and older read the sound from the push itself).
--
-- Phones with the older app keep calling register_push_token(), which now
-- saves 'default', so their pushes still go to the old channels with the
-- normal sound. Each phone (token) has its own setting, so a member with an
-- old and a new phone gets the right push on both.
--
-- Nothing else changes: the same pushes for the same notifications and
-- messages, the same limits; only send_push() picks channel and sound per
-- phone. The token table stays closed to members (only the functions).
--
-- Run it once in Supabase (SQL Editor -> paste -> Run), after
-- 20261206000000_push_notifications.sql. Running it again changes nothing.

do $$
begin
  if to_regclass('public.push_tokens') is null
     or to_regprocedure('public.send_push(uuid[], text, text, jsonb, text)') is null
     or to_regprocedure('public.register_push_token(text, text)') is null then
    raise exception 'Run supabase/migrations/20261206000000_push_notifications.sql first, then this file.';
  end if;
end $$;

-- ============================================================================
-- Each phone's sound: 'default' (older app, the phone's sound) or 'voice'
-- ============================================================================

alter table public.push_tokens add column if not exists sound text not null default 'default';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'push_tokens_sound'
       and conrelid = 'public.push_tokens'::regclass
  ) then
    alter table public.push_tokens
      add constraint push_tokens_sound check (sound in ('default', 'voice'));
  end if;
end $$;

-- The new app saves its phone's token together with its sound.
create or replace function public.register_push_token_with_sound(p_token text, p_platform text, p_sound text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Please sign in again.' using errcode = '42501';
  end if;
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[^][:space:]]{1,200}\]$' then
    raise exception 'This is not a push token.' using errcode = '22023';
  end if;
  if coalesce(p_platform, '') not in ('android', 'ios') then
    raise exception 'Unknown platform.' using errcode = '22023';
  end if;
  if coalesce(p_sound, '') not in ('default', 'voice') then
    raise exception 'Unknown sound.' using errcode = '22023';
  end if;

  insert into public.push_tokens as t (token, user_id, platform, sound)
  values (p_token, me, p_platform, p_sound)
  on conflict (token) do update
    set user_id = excluded.user_id,
        platform = excluded.platform,
        sound = excluded.sound,
        updated_at = now();

  -- At most 10 phones per member: the ones used longest ago go.
  delete from public.push_tokens t
   where t.user_id = me
     and t.token in (
       select x.token from public.push_tokens x
        where x.user_id = me
        order by x.updated_at desc
        offset 10
     );
end;
$$;

-- The older app (and anything else still calling it): same as before, the
-- phone's own sound.
create or replace function public.register_push_token(p_token text, p_platform text default 'android')
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.register_push_token_with_sound(p_token, p_platform, 'default');
end;
$$;

revoke all on function public.register_push_token_with_sound(text, text, text) from public, anon;
revoke all on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token_with_sound(text, text, text) to authenticated;
grant execute on function public.register_push_token(text, text) to authenticated;

-- ============================================================================
-- Sending: channel and sound per phone
-- ============================================================================

-- Same as before (100 per request, Expo's limit), except that a phone with
-- the new app gets the new channel ('default' -> ao_alerts_voice,
-- 'messages' -> ao_messages_voice) and the voice sound.
create or replace function public.send_push(
  p_user_ids uuid[],
  p_title text,
  p_body text,
  p_data jsonb,
  p_channel text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  batch jsonb;
begin
  if p_user_ids is null or cardinality(p_user_ids) = 0 then
    return;
  end if;

  for batch in
    select jsonb_agg(s.message)
      from (
        select jsonb_strip_nulls(jsonb_build_object(
                 'to', t.token,
                 'title', coalesce(public.push_text(p_title, 100), 'AcademicOrbit'),
                 'body', public.push_text(p_body, 200),
                 'data', coalesce(p_data, '{}'::jsonb),
                 'channelId', case
                                when t.sound = 'voice' and p_channel = 'messages' then 'ao_messages_voice'
                                when t.sound = 'voice' then 'ao_alerts_voice'
                                else p_channel
                              end,
                 'priority', 'high',
                 'sound', case when t.sound = 'voice' then 'ao_notification_voice.wav' else 'default' end
               )) as message,
               (row_number() over (order by t.token) - 1) / 100 as part
          from public.push_tokens t
         where t.user_id = any (p_user_ids)
      ) s
     group by s.part
  loop
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := batch,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
      timeout_milliseconds := 10000
    );
  end loop;
end;
$$;

-- Still only for the triggers, never for members.
revoke all on function public.send_push(uuid[], text, text, jsonb, text) from public, anon, authenticated;

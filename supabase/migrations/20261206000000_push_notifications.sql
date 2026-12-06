-- 6 Dec 2026: push notifications for the mobile app (AcademicOrbit for Android).
--
-- The installed app saves its phone's Expo push token with
-- register_push_token(); signing out removes it with unregister_push_token().
-- After that the database sends the pushes itself:
--   * a new row in notifications -> a push with the same title and text, to
--     the member it is for (the phone's "Notifications" channel);
--   * a new chat message          -> a push to every other member of the chat
--     who has not muted it (the "Messages" channel): the sender's name and
--     the start of the message, or "Photo", "Voice message", "File: name".
--     In a workspace or group chat the title is the chat's name and the text
--     starts with the sender's name.
--
-- The push goes to Expo's push service (https://exp.host), which hands it to
-- Google (Firebase Cloud Messaging). The call is made with pg_net only after
-- the row is saved, so sending a message or a notification never waits for
-- it, and never fails because of it: any problem here is only a warning.
--
-- Against floods: more than 5 notifications from one member to the same
-- member in a minute, or more than 10 messages from one member in a chat in
-- 30 seconds: the extra ones still arrive in the app, just without a push.
-- Rows written without a signed-in member (SQL editor, data moves with the
-- service role) send no push.
--
-- Tokens are in a table nobody can read or write directly: only the two
-- functions above, each only for the signed-in member's own phone. A token
-- moves to whoever signs in on that phone last; at most 10 phones per member;
-- deleting an account deletes its tokens.
--
-- To see what Expo answered (kept 6 hours):
--   select id, status_code, content, created from net._http_response order by created desc limit 10;
--
-- Run it once in Supabase (SQL Editor -> paste -> Run). Running it again
-- changes nothing. It needs the earlier files up to Phase 4.

do $$
begin
  if to_regclass('public.notifications') is null
     or to_regclass('public.conversation_members') is null
     or not exists (
       select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'messages' and column_name = 'attachment_kind'
     ) then
    raise exception 'Run supabase/migrations/20261016000000_phase4.sql first, then this file.';
  end if;
end $$;

-- pg_net makes the web request after the transaction is saved.
create extension if not exists pg_net with schema extensions;

-- ============================================================================
-- Phones (Expo push tokens)
-- ============================================================================

create table if not exists public.push_tokens (
  token text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null default 'android',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint push_tokens_token_format check (token ~ '^Expo(nent)?PushToken\[[^][:space:]]{1,200}\]$'),
  constraint push_tokens_platform check (platform in ('android', 'ios'))
);

create index if not exists push_tokens_user_id_idx on public.push_tokens (user_id, updated_at desc);

alter table public.push_tokens enable row level security;
-- No policies on purpose: only the functions below touch this table.
revoke all on table public.push_tokens from public, anon, authenticated;

create or replace function public.register_push_token(p_token text, p_platform text default 'android')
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

  insert into public.push_tokens as t (token, user_id, platform)
  values (p_token, me, p_platform)
  on conflict (token) do update
    set user_id = excluded.user_id,
        platform = excluded.platform,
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

create or replace function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens t
   where t.token = p_token
     and t.user_id = (select auth.uid());
$$;

revoke all on function public.register_push_token(text, text) from public, anon;
revoke all on function public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;

-- ============================================================================
-- Sending
-- ============================================================================

-- Text cut to a length, with "…" when something was cut.
create or replace function public.push_text(p_text text, p_max integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when nullif(btrim(p_text), '') is null then null
           when char_length(btrim(p_text)) <= p_max then btrim(p_text)
           else rtrim(left(btrim(p_text), p_max - 1)) || '…'
         end;
$$;

-- One push to every phone of the given members, 100 per request (Expo's limit).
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
                 'channelId', p_channel,
                 'priority', 'high',
                 'sound', 'default'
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

-- Nobody may call send_push directly: only the triggers below use it.
revoke all on function public.push_text(text, integer) from public, anon, authenticated;
revoke all on function public.send_push(uuid[], text, text, jsonb, text) from public, anon, authenticated;

-- ============================================================================
-- A new notification -> push
-- ============================================================================

create or replace function public.notifications_send_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null
     or new.is_read
     or new.recipient_id is not distinct from new.actor_id then
    return new;
  end if;

  if new.actor_id is not null and (
       select count(*) from public.notifications n
        where n.recipient_id = new.recipient_id
          and n.actor_id = new.actor_id
          and n.created_at > now() - interval '1 minute'
     ) > 5 then
    return new;
  end if;

  perform public.send_push(
    array[new.recipient_id],
    new.title,
    new.body,
    jsonb_build_object('kind', 'notification', 'id', new.id::text, 'link', new.link_url),
    'default'
  );
  return new;
exception when others then
  raise warning 'No push for notification %: %', new.id, sqlerrm;
  return new;
end;
$$;

drop trigger if exists notifications_send_push on public.notifications;
create trigger notifications_send_push
  after insert on public.notifications
  for each row execute function public.notifications_send_push();

revoke all on function public.notifications_send_push() from public, anon, authenticated;

-- ============================================================================
-- A new chat message -> push
-- ============================================================================

create or replace function public.messages_send_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipients uuid[];
  chat_type text;
  chat_name text;
  member_count integer;
  sender_name text;
  preview text;
  data jsonb;
begin
  if (select auth.uid()) is null or new.is_deleted then
    return new;
  end if;

  if (select count(*) from public.messages x
       where x.conversation_id = new.conversation_id
         and x.sender_id = new.sender_id
         and x.created_at > now() - interval '30 seconds') > 10 then
    return new;
  end if;

  select array_agg(m.user_id) into recipients
    from public.conversation_members m
   where m.conversation_id = new.conversation_id
     and m.user_id <> new.sender_id
     and not coalesce(m.muted, false);
  if recipients is null then
    return new;
  end if;

  select c.conversation_type,
         coalesce(nullif(btrim(w.title), ''), nullif(btrim(ct.title), ''), nullif(btrim(c.title), ''))
    into chat_type, chat_name
    from public.conversations c
    left join public.workspaces w on w.id = c.workspace_id
    left join public.contents ct on ct.id = c.content_id
   where c.id = new.conversation_id;

  select count(*) into member_count
    from public.conversation_members m
   where m.conversation_id = new.conversation_id;

  select nullif(btrim(p.full_name), '') into sender_name
    from public.profiles p
   where p.id = new.sender_id;
  sender_name := coalesce(sender_name, 'A member');

  preview := coalesce(
    nullif(btrim(new.body), ''),
    nullif(btrim(new.message_text), ''),
    case new.attachment_kind
      when 'voice' then 'Voice message'
      when 'image' then 'Photo'
      when 'file' then 'File: ' || coalesce(new.attachment_name, '')
    end,
    'New message'
  );

  data := jsonb_build_object('kind', 'message', 'conversationId', new.conversation_id::text);

  if chat_type = 'workspace_group' or member_count > 2 then
    perform public.send_push(
      recipients,
      coalesce(chat_name, case when chat_type = 'workspace_group' then 'Workspace group' else 'Group chat' end),
      sender_name || ': ' || preview,
      data,
      'messages'
    );
  else
    perform public.send_push(recipients, sender_name, preview, data, 'messages');
  end if;
  return new;
exception when others then
  raise warning 'No push for message %: %', new.id, sqlerrm;
  return new;
end;
$$;

drop trigger if exists messages_send_push on public.messages;
create trigger messages_send_push
  after insert on public.messages
  for each row execute function public.messages_send_push();

revoke all on function public.messages_send_push() from public, anon, authenticated;

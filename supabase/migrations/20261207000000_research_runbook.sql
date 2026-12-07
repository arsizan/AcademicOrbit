-- Research Runbook (7 Dec 2026)
--
-- Next to its tasks, files and meetings, a workspace now keeps what the
-- research is about and what was tried:
--
-- 1. The research brief: workspaces.research_question, hypothesis and
--    target_track (thesis, course project, conference paper, journal article,
--    other). Any member changes it with update_workspace_brief(); the table's
--    own update rule stays as it was (owner only).
-- 2. workspace_seed_papers: the papers the team starts from, added from
--    Discover or by hand. Members see and add them; the person who added one,
--    or the workspace owner, edits its note or removes it.
-- 3. workspace_experiments: the experiment log. What was tried, the method,
--    the data, the setup, the result, whether it worked, failed or partly
--    worked, and why the team changed course. Members see and add entries;
--    the person who wrote an entry edits it; they or the owner delete it. An
--    entry can link the post its author shared it as (only their own post).
-- 4. export_my_data() also returns the seed papers you added and the
--    experiments you logged (the latest version of the function, from
--    20261110000000_academicorbit_rename.sql, with these two lists added).
--
-- Nothing that already exists is changed or removed. When someone deletes
-- their account, the papers they added and the experiments they logged stay
-- in the team's workspace without their name, like tasks and milestones.
--
-- Run it in the SQL Editor before deploying the code that uses it. Safe to
-- run more than once.

-- The earlier files must be in place: the export below is their latest version.
do $$
begin
  if to_regclass('public.user_consents') is null
     or to_regprocedure('public.take_rate_limit(text, interval)') is null
     or to_regprocedure('public.my_storage_objects()') is null
     or to_regprocedure('public.is_workspace_member(uuid)') is null
     or to_regprocedure('public.is_workspace_owner(uuid)') is null then
    raise exception 'Run the earlier migrations first (up to 20261110000000_academicorbit_rename.sql), then this file.';
  end if;
end $$;

-- ============================================================================
-- 1. The research brief
-- ============================================================================

alter table public.workspaces add column if not exists research_question text;
alter table public.workspaces add column if not exists hypothesis text;
alter table public.workspaces add column if not exists target_track text;

alter table public.workspaces drop constraint if exists workspaces_brief_check;
alter table public.workspaces add constraint workspaces_brief_check check (
  char_length(coalesce(research_question, '')) <= 1000
  and char_length(coalesce(hypothesis, '')) <= 2000
  and (target_track is null
       or target_track in ('thesis', 'course_project', 'conference', 'journal', 'other'))
);

-- Any member of the workspace (not only its owner) writes the brief. Empty
-- text clears a field.
create or replace function public.update_workspace_brief(
  p_workspace_id uuid,
  p_research_question text,
  p_hypothesis text,
  p_target_track text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  v_question text := nullif(btrim(coalesce(p_research_question, '')), '');
  v_hypothesis text := nullif(btrim(coalesce(p_hypothesis, '')), '');
  v_track text := nullif(btrim(coalesce(p_target_track, '')), '');
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = 'P0001';
  end if;

  if p_workspace_id is null
     or not (public.is_workspace_member(p_workspace_id) or public.is_workspace_owner(p_workspace_id)) then
    raise exception 'Only members of this workspace can change its research brief.' using errcode = '42501';
  end if;

  if char_length(coalesce(v_question, '')) > 1000 then
    raise exception 'Keep the research question to 1,000 characters.' using errcode = 'P0001';
  end if;

  if char_length(coalesce(v_hypothesis, '')) > 2000 then
    raise exception 'Keep the hypothesis to 2,000 characters.' using errcode = 'P0001';
  end if;

  if v_track is not null
     and v_track not in ('thesis', 'course_project', 'conference', 'journal', 'other') then
    raise exception 'Choose the target from the list.' using errcode = 'P0001';
  end if;

  update public.workspaces w
     set research_question = v_question,
         hypothesis = v_hypothesis,
         target_track = v_track,
         updated_at = now()
   where w.id = p_workspace_id;
end;
$$;

-- ============================================================================
-- 2. Seed papers
-- ============================================================================

create table if not exists public.workspace_seed_papers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  added_by uuid references public.profiles(id) on delete set null,
  -- OpenAlex work id ("W2741809807") when added from Discover.
  openalex_id text,
  doi text,
  title text not null,
  authors text,
  year integer,
  venue text,
  url text,
  note text,
  created_at timestamptz not null default now(),
  constraint workspace_seed_papers_title_check check (char_length(btrim(title)) between 1 and 500),
  constraint workspace_seed_papers_fields_check check (
    char_length(coalesce(openalex_id, '')) <= 40
    and char_length(coalesce(doi, '')) <= 200
    and char_length(coalesce(authors, '')) <= 1000
    and char_length(coalesce(venue, '')) <= 300
    and char_length(coalesce(note, '')) <= 1000
    and (year is null or year between 1000 and 2100)
  ),
  constraint workspace_seed_papers_url_check check (
    url is null or (char_length(url) <= 1000 and url ~* '^https?://')
  )
);

-- The same Discover paper only once per workspace.
create unique index if not exists workspace_seed_papers_work_idx
  on public.workspace_seed_papers (workspace_id, openalex_id) where openalex_id is not null;
create index if not exists workspace_seed_papers_workspace_idx
  on public.workspace_seed_papers (workspace_id, created_at desc);
create index if not exists workspace_seed_papers_added_by_idx
  on public.workspace_seed_papers (added_by);

alter table public.workspace_seed_papers enable row level security;

drop policy if exists "seed papers: members read" on public.workspace_seed_papers;
create policy "seed papers: members read" on public.workspace_seed_papers
  for select to authenticated
  using (public.is_workspace_member(workspace_id) or public.is_workspace_owner(workspace_id));

drop policy if exists "seed papers: members add" on public.workspace_seed_papers;
create policy "seed papers: members add" on public.workspace_seed_papers
  for insert to authenticated
  with check (
    added_by = (select auth.uid())
    and (public.is_workspace_member(workspace_id) or public.is_workspace_owner(workspace_id))
  );

drop policy if exists "seed papers: adder or owner edits" on public.workspace_seed_papers;
create policy "seed papers: adder or owner edits" on public.workspace_seed_papers
  for update to authenticated
  using (
    (added_by = (select auth.uid()) and public.is_workspace_member(workspace_id))
    or public.is_workspace_owner(workspace_id)
  )
  with check (
    (added_by = (select auth.uid()) and public.is_workspace_member(workspace_id))
    or public.is_workspace_owner(workspace_id)
  );

drop policy if exists "seed papers: adder or owner removes" on public.workspace_seed_papers;
create policy "seed papers: adder or owner removes" on public.workspace_seed_papers
  for delete to authenticated
  using (
    (added_by = (select auth.uid()) and public.is_workspace_member(workspace_id))
    or public.is_workspace_owner(workspace_id)
  );

-- Explicit, because Supabase no longer grants new tables to anyone. Only the
-- note can be changed; the paper itself is removed and added again.
revoke all on table public.workspace_seed_papers from anon, authenticated;
grant select, insert, delete on table public.workspace_seed_papers to authenticated;
grant update (note) on table public.workspace_seed_papers to authenticated;
grant all on table public.workspace_seed_papers to service_role;

-- ============================================================================
-- 3. The experiment log
-- ============================================================================

create table if not exists public.workspace_experiments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  -- What was tried, in a few words ("BiLSTM with GloVe embeddings").
  title text not null,
  method text,
  dataset text,
  setup text,
  result text,
  outcome text not null,
  -- Why it failed or what the team changed next.
  reason text,
  -- Code, notebook or data behind it.
  link text,
  -- The post its author shared it as (Feed > Negative Results, ...).
  shared_post_id uuid references public.contents(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint workspace_experiments_outcome_check check (outcome in ('worked', 'failed', 'partial')),
  constraint workspace_experiments_title_check check (char_length(btrim(title)) between 1 and 200),
  constraint workspace_experiments_text_check check (
    char_length(coalesce(method, '')) <= 2000
    and char_length(coalesce(dataset, '')) <= 500
    and char_length(coalesce(setup, '')) <= 2000
    and char_length(coalesce(result, '')) <= 2000
    and char_length(coalesce(reason, '')) <= 2000
  ),
  constraint workspace_experiments_link_check check (
    link is null or (char_length(link) <= 1000 and link ~* '^https?://')
  )
);

create index if not exists workspace_experiments_workspace_idx
  on public.workspace_experiments (workspace_id, created_at desc);
create index if not exists workspace_experiments_author_idx
  on public.workspace_experiments (author_id);
create index if not exists workspace_experiments_post_idx
  on public.workspace_experiments (shared_post_id);

-- The time of the last change, and only a post by the entry's author can be
-- linked to it.
create or replace function public.workspace_experiments_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  post_changed boolean := false;
begin
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;

  if new.shared_post_id is not null then
    if tg_op = 'INSERT' then
      post_changed := true;
    else
      post_changed := new.shared_post_id is distinct from old.shared_post_id;
    end if;

    if post_changed and not exists (
      select 1 from public.contents c
      where c.id = new.shared_post_id and c.user_id = new.author_id
    ) then
      raise exception 'Only a post by the person who logged this experiment can be linked to it.'
        using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists workspace_experiments_before_write on public.workspace_experiments;
create trigger workspace_experiments_before_write
  before insert or update on public.workspace_experiments
  for each row execute function public.workspace_experiments_before_write();

alter table public.workspace_experiments enable row level security;

drop policy if exists "experiments: members read" on public.workspace_experiments;
create policy "experiments: members read" on public.workspace_experiments
  for select to authenticated
  using (public.is_workspace_member(workspace_id) or public.is_workspace_owner(workspace_id));

drop policy if exists "experiments: members log" on public.workspace_experiments;
create policy "experiments: members log" on public.workspace_experiments
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (public.is_workspace_member(workspace_id) or public.is_workspace_owner(workspace_id))
  );

drop policy if exists "experiments: author edits" on public.workspace_experiments;
create policy "experiments: author edits" on public.workspace_experiments
  for update to authenticated
  using (
    author_id = (select auth.uid())
    and (public.is_workspace_member(workspace_id) or public.is_workspace_owner(workspace_id))
  )
  with check (
    author_id = (select auth.uid())
    and (public.is_workspace_member(workspace_id) or public.is_workspace_owner(workspace_id))
  );

drop policy if exists "experiments: author or owner deletes" on public.workspace_experiments;
create policy "experiments: author or owner deletes" on public.workspace_experiments
  for delete to authenticated
  using (
    (author_id = (select auth.uid()) and public.is_workspace_member(workspace_id))
    or public.is_workspace_owner(workspace_id)
  );

-- The workspace, the author and the time it was logged never change.
revoke all on table public.workspace_experiments from anon, authenticated;
grant select, insert, delete on table public.workspace_experiments to authenticated;
grant update (title, method, dataset, setup, result, outcome, reason, link, shared_post_id)
  on table public.workspace_experiments to authenticated;
grant all on table public.workspace_experiments to service_role;

-- ============================================================================
-- 4. Data export: also the seed papers you added and the experiments you logged
-- ============================================================================

create or replace function public.export_my_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  result jsonb;
begin
  if me is null then
    raise exception 'Sign in to download your data.' using errcode = 'P0001';
  end if;

  if not public.take_rate_limit('export_my_data', interval '1 minute') then
    raise exception 'You downloaded your data a moment ago. Try again in a minute.' using errcode = 'P0001';
  end if;

  select jsonb_build_object(
    'format', 'academicorbit-export-1',
    'exported_at', now(),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at)
                from auth.users u where u.id = me),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = me),
    'consent', (select jsonb_build_object('terms_version', x.terms_version, 'accepted_at', x.accepted_at,
                                          'age_confirmed', x.age_confirmed)
                from public.user_consents x where x.user_id = me),
    'posts', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at)
                       from public.contents c where c.user_id = me), '[]'::jsonb),
    'post_attachments', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at)
                                  from public.content_attachments a
                                  join public.contents c on c.id = a.content_id
                                  where c.user_id = me), '[]'::jsonb),
    'post_authors', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                              from public.content_authors x
                              where x.profile_id = me
                                 or exists (select 1 from public.contents c where c.id = x.content_id and c.user_id = me)), '[]'::jsonb),
    'comments', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                          from public.comments x where x.user_id = me), '[]'::jsonb),
    'saved_posts', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                             from public.saved_posts x where x.user_id = me), '[]'::jsonb),
    'hidden_posts', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                              from public.hidden_posts x where x.user_id = me), '[]'::jsonb),
    'post_reports', coalesce((select jsonb_agg(jsonb_build_object(
                                  'id', x.id, 'content_id', x.content_id, 'reason', x.reason,
                                  'details', x.details, 'status', x.status,
                                  'created_at', x.created_at, 'updated_at', x.updated_at)
                                  order by x.created_at)
                              from public.post_reports x where x.reporter_id = me), '[]'::jsonb),
    'research_requests', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                                   from public.research_requests x
                                   where me in (x.requester_id, x.receiver_id)), '[]'::jsonb),
    'profile_requests', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                                  from public.profile_requests x
                                  where me in (x.requester_id, x.receiver_id)), '[]'::jsonb),
    'paper_access_requests', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                                       from public.paper_access_requests x
                                       where me in (x.requester_id, x.owner_id)), '[]'::jsonb),
    'connections', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                             from public.user_connections x
                             where me in (x.user_one_id, x.user_two_id)), '[]'::jsonb),
    'conversations', coalesce((select jsonb_agg(jsonb_build_object(
                                  'id', c.id, 'type', c.conversation_type, 'title', c.title,
                                  'workspace_id', c.workspace_id, 'content_id', c.content_id,
                                  'created_at', c.created_at, 'joined_at', m.joined_at, 'muted', m.muted)
                                  order by c.created_at)
                               from public.conversation_members m
                               join public.conversations c on c.id = m.conversation_id
                               where m.user_id = me), '[]'::jsonb),
    'messages_sent', coalesce((select jsonb_agg(jsonb_build_object(
                                  'id', x.id, 'conversation_id', x.conversation_id,
                                  'text', coalesce(x.body, x.message_text), 'created_at', x.created_at,
                                  'deleted', x.is_deleted, 'attachment_name', x.attachment_name,
                                  'attachment_kind', x.attachment_kind, 'attachment_path', x.attachment_path)
                                  order by x.created_at)
                               from public.messages x where x.sender_id = me), '[]'::jsonb),
    'notifications', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                               from public.notifications x where x.recipient_id = me), '[]'::jsonb),
    'workspaces_owned', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                                  from public.workspaces x where x.owner_id = me), '[]'::jsonb),
    'workspace_memberships', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                                       from public.workspace_members x where x.user_id = me), '[]'::jsonb),
    -- Tasks and milestones are edited by the whole team: only from workspaces
    -- the caller still belongs to.
    'workspace_tasks', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                                 from public.workspace_tasks x
                                 where me in (x.created_by, x.assigned_to)
                                   and (public.is_workspace_member(x.workspace_id)
                                        or public.is_workspace_owner(x.workspace_id))), '[]'::jsonb),
    'workspace_milestones', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                                      from public.workspace_milestones x
                                      where x.created_by = me
                                        and (public.is_workspace_member(x.workspace_id)
                                             or public.is_workspace_owner(x.workspace_id))), '[]'::jsonb),
    'workspace_updates', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                                   from public.workspace_updates x where x.author_id = me), '[]'::jsonb),
    'workspace_files', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                                 from public.workspace_files x where x.uploaded_by = me), '[]'::jsonb),
    'workspace_meetings', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                                    from public.workspace_meetings x where x.created_by = me), '[]'::jsonb),
    'workspace_recordings', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                                      from public.workspace_recordings x where x.recorded_by = me), '[]'::jsonb),
    -- 7 Dec 2026: Research Runbook. The papers you added to a workspace and the
    -- experiments you logged (they stay in the workspace when you leave it).
    'workspace_seed_papers', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                                       from public.workspace_seed_papers x where x.added_by = me), '[]'::jsonb),
    'workspace_experiments', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                                       from public.workspace_experiments x where x.author_id = me), '[]'::jsonb),
    'search_history', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                                from public.search_events x where x.user_id = me), '[]'::jsonb),
    'profiles_viewed', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at)
                                 from public.profile_view_events x where x.viewer_id = me), '[]'::jsonb),
    'stored_files', coalesce((select jsonb_agg(jsonb_build_object('bucket', f.bucket_id, 'path', f.name))
                              from public.my_storage_objects() f), '[]'::jsonb)
  ) into result;

  perform public.write_audit('account.exported', 'user', me::text, '{}'::jsonb);

  return result;
end;
$$;

revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated, service_role;
revoke all on function public.update_workspace_brief(uuid, text, text, text) from public, anon;
grant execute on function public.update_workspace_brief(uuid, text, text, text) to authenticated, service_role;
revoke all on function public.workspace_experiments_before_write() from public, anon, authenticated;

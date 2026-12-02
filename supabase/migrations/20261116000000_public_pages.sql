-- 2 Dec 2026 (planned 16 Nov): public pages, and a check on post types.
--
-- 1. Public pages. People without an account (and search engines) can read a
--    member's public page and the posts that member published as "Public" (in
--    full) or "Abstract only" (title and abstract). Nothing else: no email
--    address, no private posts, no files, no restricted papers, no comments.
--
--    The tables stay closed to visitors. They get three functions instead,
--    which hand out a fixed list of fields:
--      public_profile(id)   a member's public page
--      public_post(id)      one public post
--      public_sitemap()     the addresses of all public pages, for /sitemap.xml
--
--    A member is shown only when all of this is true:
--      * profiles.public_profile is on (new column, on by default; the switch
--        is on the member's own profile page),
--      * the member accepted the Terms and Privacy Policy of 16 Nov 2026 or
--        later, which explain the public page (so nobody who joined earlier
--        becomes public before reading about it),
--      * the profile has a name, and the account is not banned or deleted.
--
-- 2. The Terms and Privacy Policy get the new date (the same date as
--    TERMS_VERSION in lib/legal.ts), so members are asked to accept them once.
--
-- 3. Post types. The app now offers more kinds of posts (preprint, conference
--    paper, thesis, poster, ...). A post's type is plain text, so nothing has
--    to change for them; a check is added so that a type is a short plain
--    name. (Each new type uses one of the eight categories the database
--    already allows.)
--
-- Run it once in Supabase (SQL Editor -> paste -> Run). Running it again
-- changes nothing. It needs the earlier files up to Phase 5.

do $$
begin
  if to_regclass('public.user_consents') is null
     or to_regprocedure('public.accept_terms(text, boolean)') is null then
    raise exception 'Run supabase/migrations/20261017000000_phase5.sql first, then this file.';
  end if;
end $$;

-- ============================================================================
-- 1. Public pages
-- ============================================================================

alter table public.profiles add column if not exists public_profile boolean not null default true;

comment on column public.profiles.public_profile is
  'The member''s public page (profile and public posts readable without an account). The member switches it on their profile page.';

-- Is this member shown to people without an account? Used only by the three
-- functions below.
create or replace function public.profile_is_public(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.profiles p
      join public.user_consents c on c.user_id = p.id
      join auth.users u on u.id = p.id
     where p.id = p_id
       and p.public_profile
       and nullif(btrim(p.full_name), '') is not null
       and c.terms_version >= '2026-11-16'c
       and u.deleted_at is null
       and (u.banned_until is null or u.banned_until <= now())
  );
$$;

revoke all on function public.profile_is_public(uuid) from public, anon, authenticated;
grant execute on function public.profile_is_public(uuid) to service_role;

-- A member's public page: who they are, their research links and numbers, and
-- their newest public posts. Null when the member is not shown.
create or replace function public.public_profile(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'full_name', btrim(p.full_name),
    'department', p.department,
    'user_role', p.user_role,
    'academic_level', p.academic_level,
    'current_position', p.current_position,
    'company_or_institution', p.company_or_institution,
    'research_area', p.research_area,
    'bio', p.bio,
    'skills', p.skills,
    'interests', p.interests,
    'expertise', p.expertise,
    'mentorship_available', coalesce(p.mentorship_available, false),
    'profile_pic_url', p.profile_pic_url,
    'cover_photo_url', p.cover_photo_url,
    -- An ORCID iD only once ORCID has confirmed it.
    'orcid_id', case when p.orcid_verified_at is not null then p.orcid_id end,
    'google_scholar_url', p.google_scholar_url,
    'researchgate_url', p.researchgate_url,
    'personal_website_url', p.personal_website_url,
    'publication_count', case when p.external_metrics_synced_at is not null then p.external_publication_count end,
    'citation_count', case when p.external_metrics_synced_at is not null then p.external_citation_count end,
    'h_index', case when p.external_metrics_synced_at is not null then p.external_h_index end,
    'updated_at', p.updated_at,
    'post_count', (
      select count(*)
        from public.contents c
       where c.user_id = p.id
         and coalesce(c.visibility_mode, 'public') in ('public', 'abstract_only')
    ),
    'posts', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.created_at desc)
        from (
          select c.id,
                 c.title,
                 c.post_type,
                 left(c.abstract, 600) as abstract,
                 -- the start of the text, for posts published in full
                 case when coalesce(c.visibility_mode, 'public') = 'public' then left(c.content, 320) end as excerpt,
                 c.keywords,
                 c.created_at
            from public.contents c
           where c.user_id = p.id
             and coalesce(c.visibility_mode, 'public') in ('public', 'abstract_only')
           order by c.created_at desc
           limit 30
        ) x
    ), '[]'::jsonb)
  )
    from public.profiles p
   where p.id = p_id
     and public.profile_is_public(p.id);
$$;

-- One public post. Null when the post is private, or its author is not shown.
-- The full text is included only for posts published as "Public"; files and
-- comments are only counted.
create or replace function public.public_post(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id,
    'title', c.title,
    'post_type', c.post_type,
    'content_category', c.content_category,
    'abstract', c.abstract,
    'content', case when coalesce(c.visibility_mode, 'public') = 'public' then left(c.content, 50000) end,
    'abstract_only', coalesce(c.visibility_mode, 'public') = 'abstract_only',
    'keywords', c.keywords,
    'doi', c.doi,
    'publisher_name', c.publisher_name,
    'publication_date', c.publication_date,
    'created_at', c.created_at,
    'updated_at', c.updated_at,
    'author', jsonb_build_object(
      'id', p.id,
      'full_name', btrim(p.full_name),
      'department', p.department,
      'current_position', p.current_position,
      'company_or_institution', p.company_or_institution,
      'profile_pic_url', p.profile_pic_url
    ),
    -- Co-authors typed in by name, and members who are shown publicly (with
    -- their page). Members who are not shown are only counted.
    'co_authors', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'name', coalesce(nullif(btrim(ap.full_name), ''), a.manual_name),
                 'id', ap.id
               ) order by a.author_order, a.created_at
             )
        from public.content_authors a
        left join public.profiles ap on ap.id = a.profile_id
       where a.content_id = c.id
         and a.profile_id is distinct from c.user_id
         and coalesce(nullif(btrim(ap.full_name), ''), nullif(btrim(a.manual_name), '')) is not null
         and (a.profile_id is null or public.profile_is_public(a.profile_id))
    ), '[]'::jsonb),
    'hidden_co_authors', (
      select count(*)
        from public.content_authors a
       where a.content_id = c.id
         and a.profile_id is not null
         and a.profile_id is distinct from c.user_id
         and not public.profile_is_public(a.profile_id)
    ),
    'comment_count', (select count(*) from public.comments x where x.content_id = c.id),
    'file_count', (select count(*) from public.content_attachments x where x.content_id = c.id)
  )
    from public.contents c
    join public.profiles p on p.id = c.user_id
   where c.id = p_id
     and coalesce(c.visibility_mode, 'public') in ('public', 'abstract_only')
     and public.profile_is_public(c.user_id);
$$;

-- The addresses of every public page (newest first), for /sitemap.xml.
create or replace function public.public_sitemap(p_limit integer default 5000)
returns table (kind text, id uuid, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select *
    from (
      select 'profile'::text as kind, p.id, coalesce(p.updated_at, now()) as updated_at
        from public.profiles p
       where public.profile_is_public(p.id)
      union all
      select 'post'::text, c.id, coalesce(c.updated_at, c.created_at, now())
        from public.contents c
       where coalesce(c.visibility_mode, 'public') in ('public', 'abstract_only')
         and public.profile_is_public(c.user_id)
    ) pages
   order by pages.updated_at desc
   limit least(greatest(coalesce(p_limit, 5000), 1), 20000);
$$;

-- These three are for everyone, visitors included: that is their purpose.
revoke all on function public.public_profile(uuid) from public;
revoke all on function public.public_post(uuid) from public;
revoke all on function public.public_sitemap(integer) from public;
grant execute on function public.public_profile(uuid) to anon, authenticated, service_role;
grant execute on function public.public_post(uuid) to anon, authenticated, service_role;
grant execute on function public.public_sitemap(integer) to anon, authenticated, service_role;

-- ============================================================================
-- 2. Terms and Privacy Policy of 16 Nov 2026 (they describe the public page)
-- ============================================================================

create or replace function public.current_terms_version()
returns text
language sql
immutable
set search_path = ''
as $$
  select '2026-11-16'::text;
$$;

revoke all on function public.current_terms_version() from public, anon;
grant execute on function public.current_terms_version() to authenticated, service_role;

-- ============================================================================
-- 3. Post types: short plain names only
-- ============================================================================
-- At most 40 letters, digits, spaces and _ / & . - (what the app has always
-- stored fits). "not valid": rows that are already there are not checked
-- now; the rule applies to posts made or changed from now on.

alter table public.contents drop constraint if exists contents_post_type_format;
alter table public.contents add constraint contents_post_type_format
  check (post_type is null or (char_length(post_type) <= 40 and post_type !~ '[^A-Za-z0-9 _/&.-]')) not valid;

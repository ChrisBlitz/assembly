-- PREVIEW ONLY sample data for trying the app. Run with scripts/deploy/seed-preview.mjs (never by hand on production).
-- Gives ONE existing account a founder project with a started sprint and two (fake, demo) teammates. Needs the demo seed (003) first.
-- The account is picked by handle or name, passed in as the psql variable "handle". Nothing is changed if it matches no one or several people.
\set ON_ERROR_STOP on
begin;
select set_config('assembly.handle', :'handle', true);
do $$
declare uid uuid; n int; pid uuid; a uuid; b uuid; h text := current_setting('assembly.handle');
begin
  select count(*) into n from public.profiles where lower(handle) = lower(h) or lower(name) = lower(h) or lower(handle) = lower(regexp_replace(h, '\s+', ''));
  if n <> 1 then raise exception 'Expected exactly one account matching "%", found %. Real (non-demo) accounts on this project: %', h, n, coalesce((select string_agg(p.handle || ' (' || p.name || ')', ', ') from public.profiles p join auth.users u on u.id = p.id where u.email not like '%@demo.engineered.app'), 'none'); end if;
  select id into uid from public.profiles where lower(handle) = lower(h) or lower(name) = lower(h) or lower(handle) = lower(regexp_replace(h, '\s+', ''));
  select id into a from auth.users where email = 'jordanlee@demo.engineered.app';
  select id into b from auth.users where email = 'mayachen@demo.engineered.app';
  if a is null or b is null then raise exception 'The demo seed (003) has not been applied: the demo teammates are missing'; end if;
  if exists (select 1 from public.projects where owner_id = uid and name = 'Campus Study Buddy') then raise exception 'The sample project already exists for this account'; end if;

  insert into public.projects (owner_id, name, tagline, description, category, stage, tech_stack, weekly_hours, experience)
  values (uid, 'Campus Study Buddy', 'Find a study partner for any course, in two taps',
          'A sample project so you can see the sprint dashboard. Students match with classmates for the same course, plan sessions and keep each other on track.',
          'Education', 'building', array['React Native','TypeScript','Supabase'], 8, 'Any') returning id into pid;
  insert into public.project_roles (project_id, title, description, skills, hours_per_week) values
    (pid, 'Frontend developer', 'Build the matching and session screens.', array['React Native','TypeScript'], 6),
    (pid, 'Product designer', 'Design the onboarding and the session flow.', array['Figma'], 4);
  insert into public.project_members (project_id, user_id, role_title) values (pid, a, 'Frontend developer'), (pid, b, 'Backend engineer') on conflict do nothing;

  -- start the sprint exactly as the app does: as the founder
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform public.start_project_sprint(pid);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
commit;
select 'ok: sample project created' as result;

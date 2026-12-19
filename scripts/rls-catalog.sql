-- Reports RLS state, policies and grants for every table with an access
-- contract: the per-person public.profiles, public.day_proposals,
-- public.session_confirmations and public.own_workouts, and the shared,
-- read-only catalogue (public.trainers, public.videos). Run it locally and
-- against hosted Supabase and diff the output.
with checked(tbl) as (
  values ('profiles'), ('day_proposals'), ('session_confirmations'), ('own_workouts'), ('trainers'), ('videos')
)
select ck.tbl as table_name, 'rls' as kind, c.relname::text as name, c.relrowsecurity::text as detail
from checked ck
join pg_class c on c.oid = ('public.' || ck.tbl)::regclass
union all
select p.tablename::text, 'policy', p.policyname::text, concat_ws(' | ', p.cmd, p.roles::text, p.qual, p.with_check)
from pg_policies p
join checked ck on ck.tbl = p.tablename
where p.schemaname = 'public'
union all
-- Grants are read from pg_class.relacl via aclexplode rather than
-- information_schema.role_table_grants on purpose: role_table_grants only
-- reports grants visible to the current user, so it can hide privileges that
-- are actually present. aclexplode returns the complete ACL, which is what
-- makes local and hosted output genuinely comparable.
select ck.tbl, 'grant',
  case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee)::text end,
  a.privilege_type::text
from checked ck
join pg_class c on c.oid = ('public.' || ck.tbl)::regclass
cross join lateral aclexplode(c.relacl) a
order by 1, 2, 3, 4;

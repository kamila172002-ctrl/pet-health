-- Proposed migration. DO NOT run on production until schema, existing policies,
-- constraints, triggers, backup and restore have been reviewed on a staging copy.
-- First inspect metadata (these queries do not read user diary rows):
-- select column_name, data_type, is_nullable, column_default
-- from information_schema.columns where table_schema='public' and table_name='pet_health_state';
-- select policyname, permissive, roles, cmd, qual, with_check
-- from pg_policies where schemaname='public' and tablename='pet_health_state';
-- select tgname, pg_get_triggerdef(oid) from pg_trigger
-- where tgrelid='public.pet_health_state'::regclass and not tgisinternal;
-- select relrowsecurity from pg_class where oid='public.pet_health_state'::regclass;
-- select grantee, privilege_type from information_schema.role_table_grants
-- where table_schema='public' and table_name='pet_health_state';
-- Confirm user_id UUID, payload JSONB and version integer/bigint; resolve existing
-- duplicates, malformed data and incompatible triggers privately BEFORE migration.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
alter table public.pet_health_state enable row level security;
alter table public.pet_health_state alter column user_id set not null;
alter table public.pet_health_state alter column payload set not null;
alter table public.pet_health_state alter column version set not null;
alter table public.pet_health_state alter column version set default 1;
create unique index if not exists lapy_state_one_per_user on public.pet_health_state(user_id);
alter table public.pet_health_state add constraint lapy_payload_shape check (
 case when jsonb_typeof(payload)='object'
       and jsonb_typeof(payload->'pets')='array'
       and jsonb_typeof(payload->'records')='array'
 then octet_length(payload::text)<=2097152
      and jsonb_array_length(payload->'pets')<=50
      and jsonb_array_length(payload->'records')<=2000
 else false end
);
-- Restrictive ownership is ANDed with other policies. Review/remove any obsolete
-- policies or grants, including on views/RPCs; this table is the only one inferred.
create policy lapy_owner_guard on public.pet_health_state as restrictive
 for all to authenticated
 using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy lapy_select_own on public.pet_health_state for select to authenticated
 using ((select auth.uid())=user_id);
create policy lapy_insert_own on public.pet_health_state for insert to authenticated
 with check ((select auth.uid())=user_id);
create policy lapy_update_own on public.pet_health_state for update to authenticated
 using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
revoke all on public.pet_health_state from public, anon, authenticated;
revoke all (user_id,payload,version) on public.pet_health_state from public, anon, authenticated;
grant select (user_id,payload,version), insert(user_id,payload), update(payload)
 on public.pet_health_state to authenticated;
-- Server-owned version and persisted per-account write throttling. Review
-- existing version triggers before installing; do not install alongside one
-- that conflicts. This does not rate-limit reads or auth.
alter table public.pet_health_state
 add column lapy_last_write timestamptz not null default 'epoch';
create function public.lapy_validate_state_write() returns trigger
 language plpgsql set search_path = pg_catalog, public as $$
declare
 p jsonb; r jsonb; wt record; ids text[] := array[]::text[]; record_ids text[] := array[]::text[];
begin
 if jsonb_typeof(new.payload) is distinct from 'object'
    or jsonb_typeof(new.payload->'pets') is distinct from 'array'
    or jsonb_typeof(new.payload->'records') is distinct from 'array'
    or octet_length(new.payload::text)>2097152 then
   raise exception 'invalid diary payload' using errcode='22023';
 end if;
 if jsonb_array_length(new.payload->'pets')>50 or jsonb_array_length(new.payload->'records')>2000 then
   raise exception 'diary quota exceeded' using errcode='22023';
 end if;
 if exists(select 1 from jsonb_object_keys(new.payload) k where k not in ('pets','records','current')) then
   raise exception 'invalid diary field' using errcode='22023';
 end if;
 if new.payload ? 'current' and new.payload->'current'<>'null'::jsonb and
    (jsonb_typeof(new.payload->'current')<>'string' or length(new.payload->>'current')>100) then
   raise exception 'invalid diary field' using errcode='22023';
 end if;
 for p in select value from jsonb_array_elements(new.payload->'pets') loop
   if jsonb_typeof(p) <> 'object' or coalesce(p->>'id','') !~ '^[A-Za-z0-9_-]{1,100}$'
      or jsonb_typeof(p->'id') is distinct from 'string'
      or (p->>'id')=any(ids)
      or jsonb_typeof(p->'name') is distinct from 'string'
      or length(p->>'name')>60 or length(btrim(p->>'name'))=0 then
      raise exception 'invalid pet' using errcode='22023';
   end if;
   if exists(select 1 from jsonb_object_keys(p) k where k not in ('id','name','type','breed','sex','birth','approx','photo','weights'))
     or exists(select 1 from jsonb_each(p) f where f.key in ('type','breed','sex','birth','photo') and
       f.value<>'null'::jsonb and jsonb_typeof(f.value)<>'string')
     or length(p->>'type')>60 or length(p->>'breed')>80 or length(p->>'sex')>60
     or length(p->>'birth')>10 or (coalesce(p->>'birth','')<>'' and p->>'birth' !~ '^\d{4}-\d{2}-\d{2}$')
     or (p ? 'approx' and p->'approx'<>'null'::jsonb and jsonb_typeof(p->'approx')<>'boolean')
     or length(p->>'photo')>1000000
     or (coalesce(p->>'photo','')<>'' and p->>'photo' !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$') then
      raise exception 'invalid pet fields' using errcode='22023';
   end if;
   if coalesce(p->>'birth','')<>'' then
     perform make_date(substr(p->>'birth',1,4)::int,substr(p->>'birth',6,2)::int,substr(p->>'birth',9,2)::int);
   end if;
   if p ? 'weights' and p->'weights'<>'null'::jsonb then
     if jsonb_typeof(p->'weights')<>'object' then raise exception 'invalid weights' using errcode='22023'; end if;
     if (select count(*) from jsonb_object_keys(p->'weights'))>2000 then raise exception 'weights quota exceeded' using errcode='22023'; end if;
     for wt in select * from jsonb_each(p->'weights') loop
       if wt.key !~ '^\d{4}-\d{2}-\d{2}$' or jsonb_typeof(wt.value)<>'number' then raise exception 'invalid weight' using errcode='22023'; end if;
       perform make_date(substr(wt.key,1,4)::int,substr(wt.key,6,2)::int,substr(wt.key,9,2)::int);
       if (wt.value::text)::numeric<=0 or (wt.value::text)::numeric>10000 then raise exception 'invalid weight' using errcode='22023'; end if;
     end loop;
   end if;
   ids:=array_append(ids,p->>'id');
 end loop;
 for r in select value from jsonb_array_elements(new.payload->'records') loop
   if jsonb_typeof(r)<>'object' or jsonb_typeof(r->'id') is distinct from 'string'
     or coalesce(r->>'id','') !~ '^[A-Za-z0-9_-]{1,100}$' or (r->>'id')=any(record_ids)
     or jsonb_typeof(r->'petId') is distinct from 'string' or not ((r->>'petId')=any(ids))
     or jsonb_typeof(r->'kind') is distinct from 'string' or length(r->>'kind')>100 or length(btrim(r->>'kind'))=0
     or jsonb_typeof(r->'date') is distinct from 'string' or (r->>'date') !~ '^\d{4}-\d{2}-\d{2}$' then
       raise exception 'invalid diary record' using errcode='22023';
   end if;
   if exists(select 1 from jsonb_object_keys(r) k where k not in ('id','petId','kind','date','note','reminder','period','done'))
     or exists(select 1 from jsonb_each(r) f where f.key in ('note','reminder','period') and f.value<>'null'::jsonb and jsonb_typeof(f.value)<>'string')
     or length(r->>'note')>500
     or (coalesce(r->>'reminder','')<>'' and r->>'reminder' !~ '^\d{4}-\d{2}-\d{2}(T([01]\d|2[0-3]):[0-5]\d)?$')
     or coalesce(r->>'period','') not in ('','7','30','90','180','365','manual')
     or (r ? 'done' and r->'done'<>'null'::jsonb and jsonb_typeof(r->'done')<>'boolean') then
       raise exception 'invalid diary record fields' using errcode='22023';
   end if;
   perform make_date(substr(r->>'date',1,4)::int,substr(r->>'date',6,2)::int,substr(r->>'date',9,2)::int);
   if coalesce(r->>'reminder','')<>'' then
     perform make_date(substr(r->>'reminder',1,4)::int,substr(r->>'reminder',6,2)::int,substr(r->>'reminder',9,2)::int);
   end if;
   record_ids:=array_append(record_ids,r->>'id');
 end loop;
 if tg_op='UPDATE' then
   if new.user_id is distinct from old.user_id then raise exception 'owner cannot change' using errcode='42501'; end if;
   if old.lapy_last_write > clock_timestamp()-interval '250 milliseconds' then raise exception 'write rate exceeded' using errcode='P0001'; end if;
   new.version:=old.version+1;
 else
   new.version:=1;
 end if;
 new.lapy_last_write:=clock_timestamp();
 return new;
end $$;
revoke execute on function public.lapy_validate_state_write() from public, anon, authenticated;
create trigger lapy_state_validate before insert or update on public.pet_health_state
 for each row execute function public.lapy_validate_state_write();
-- Replace ROLLBACK with COMMIT only after a staging review and successful tests.
rollback;

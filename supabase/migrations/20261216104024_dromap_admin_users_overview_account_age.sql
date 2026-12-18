create or replace view public.dromap_admin_users_overview
with (security_invoker = true)
as
select
  users.id as user_id,
  nullif(trim(profiles.first_name), '') as first_name,
  nullif(trim(profiles.last_name), '') as last_name,
  users.email,
  users.email_confirmed_at is not null as email_confirmed,
  project_stats.active_count as project_count,
  null::boolean as analytics_accepted,
  users.created_at as account_created_at,
  users.last_sign_in_at,
  billing.plan,
  users.email_confirmed_at,
  project_stats.trashed_count as trashed_project_count,
  project_stats.last_active_update_at as last_project_updated_at,
  case
    when inactivity.minutes is null then 'Aucune activité enregistrée'
    when inactivity.minutes < 1 then '< 1 min'
    when inactivity.minutes < 60 then inactivity.minutes || ' min'
    when inactivity.minutes < 1440 then (inactivity.minutes / 60) || ' h'
    else (inactivity.minutes / 1440) || ' j'
  end as inactive_for,
  case
    when elapsed.hours is null then null
    when elapsed.hours < 1 then '< 1 h'
    when elapsed.hours < 24 then elapsed.hours || ' h'
    when elapsed.as_of >= elapsed.created_at + interval '4 months' then
      (month_count.value - case
        when elapsed.as_of < elapsed.created_at + make_interval(months => month_count.value)
          then 1
        else 0
      end) || ' mois'
    else (elapsed.hours / 24) || ' j'
  end as account_age
from auth.users as users
left join public.dromap_profiles as profiles on profiles.user_id = users.id
left join public.dromap_billing_accounts as billing on billing.user_id = users.id
left join public.dromap_account_device_leases as device on device.owner_id = users.id
left join public.dromap_personal_library as library on library.owner_id = users.id
left join lateral (
  select
    count(*) filter (where projects.deleted_at is null) as active_count,
    count(*) filter (where projects.deleted_at is not null) as trashed_count,
    max(projects.updated_at) filter (where projects.deleted_at is null) as last_active_update_at,
    max(projects.updated_at) as last_update_at
  from public.dromap_projects as projects
  where projects.owner_id = users.id
) as project_stats on true
cross join lateral (
  select floor(extract(epoch from (statement_timestamp() - greatest(
    users.last_sign_in_at,
    device.last_seen_at,
    project_stats.last_update_at,
    library.updated_at
  ))) / 60)::bigint as minutes
) as inactivity
cross join lateral (
  select
    statement_timestamp() at time zone 'UTC' as as_of,
    users.created_at at time zone 'UTC' as created_at,
    floor(extract(epoch from (statement_timestamp() - users.created_at)) / 3600)::bigint as hours
) as elapsed
cross join lateral (
  select age(date_trunc('month', elapsed.as_of), date_trunc('month', elapsed.created_at)) as gap
) as calendar
cross join lateral (
  select (extract(year from calendar.gap) * 12 + extract(month from calendar.gap))::integer as value
) as month_count;

revoke all on public.dromap_admin_users_overview
from public, anon, authenticated, service_role;

comment on column public.dromap_admin_users_overview.account_age is
  'Temps écoulé depuis la création du compte, en heures, en jours de 24 heures puis en mois calendaires complets à partir de quatre mois (UTC).';

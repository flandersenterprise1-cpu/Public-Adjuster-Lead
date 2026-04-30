-- Row Level Security baseline.
-- Service-role key bypasses RLS, so server-side ingestion + enrichment
-- continue to function. Client reads are gated to the admin and field_agent
-- roles below.

alter table damage_events enable row level security;
alter table properties enable row level security;
alter table leads enable row level security;
alter table field_agents enable row level security;
alter table ca_proclamations enable row level security;
alter table carrier_intel enable row level security;
alter table api_usage_log enable row level security;
alter table script_templates enable row level security;
alter table campaigns enable row level security;
alter table event_attribution enable row level security;
alter table alert_subscriptions enable row level security;
alter table alerts_log enable row level security;
alter table suppressions enable row level security;
alter table integration_logs enable row level security;

-- Helper: app_role() reads role from JWT claims set by Supabase Auth.
create or replace function app_role() returns text
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'app_role', ''),
    'anon'
  );
$$;

-- Admins (Lindsay, Malysha, call center manager) get full read access.
create policy admin_read_damage_events on damage_events for select using (app_role() = 'admin');
create policy admin_read_properties on properties for select using (app_role() = 'admin');
create policy admin_read_leads on leads for select using (app_role() = 'admin');
create policy admin_read_field_agents on field_agents for select using (app_role() = 'admin');
create policy admin_read_proclamations on ca_proclamations for select using (app_role() = 'admin');
create policy admin_read_carrier_intel on carrier_intel for select using (app_role() = 'admin');
create policy admin_read_usage on api_usage_log for select using (app_role() = 'admin');
create policy admin_read_scripts on script_templates for select using (app_role() = 'admin');
create policy admin_read_campaigns on campaigns for select using (app_role() = 'admin');
create policy admin_read_attribution on event_attribution for select using (app_role() = 'admin');
create policy admin_read_alert_subs on alert_subscriptions for select using (app_role() = 'admin');
create policy admin_read_alerts_log on alerts_log for select using (app_role() = 'admin');
create policy admin_read_suppressions on suppressions for select using (app_role() = 'admin');
create policy admin_read_integration_logs on integration_logs for select using (app_role() = 'admin');

-- Field agents only see leads dispatched to them.
create policy field_agent_read_own_leads on leads for select
  using (
    app_role() = 'field_agent'
    and field_agent_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'field_agent_id')::uuid
  );

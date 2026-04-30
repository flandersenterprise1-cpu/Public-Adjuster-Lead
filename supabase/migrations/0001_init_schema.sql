-- Empire Damage Radar — initial schema (Sprint 1 + Stage 0)
-- Mirrors §6 of the locked spec.

create extension if not exists postgis;

-- Damage events ingested from external sources
create table damage_events (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  source_event_id text not null,
  event_type text not null,
  severity text,
  title text,
  description text,
  geometry geography(Geometry, 4326) not null,
  geometry_confidence text default 'estimated',
  geometry_method text,
  geometry_confidence_score numeric default 0.7,
  affected_zips text[],
  affected_counties text[],
  started_at timestamptz not null,
  ended_at timestamptz,
  paused boolean default false,
  paused_reason text,
  marked_false_positive boolean default false,
  marked_false_positive_by uuid,
  marked_false_positive_at timestamptz,
  raw_payload jsonb,
  created_at timestamptz default now(),
  unique(source, source_event_id)
);

create index idx_damage_events_started on damage_events(started_at desc);
create index idx_damage_events_geom on damage_events using gist(geometry);
create index idx_damage_events_active
  on damage_events(started_at desc)
  where paused = false and marked_false_positive = false;

-- Properties (three-stage enrichment tracking)
create table properties (
  id uuid primary key default gen_random_uuid(),
  address_normalized text not null,
  address_raw text not null,
  city text,
  state text default 'CA',
  zip text,
  county text,
  location geography(Point, 4326),
  apn text,

  -- Stage 1 (Data Axle)
  da_owner_name text,
  da_owner_phone text,
  da_owner_phone_alt text,
  da_owner_email text,
  da_owner_occupied boolean,
  da_estimated_value_range text,
  da_estimated_value_midpoint numeric,
  da_length_of_residence_years int,
  da_estimated_income_range text,
  da_age_range text,
  da_enriched_at timestamptz,

  -- Stage 2 (PropertyRadar)
  pr_estimated_value numeric,
  pr_estimated_equity numeric,
  pr_mortgage_balance numeric,
  pr_mortgage_holder text,
  pr_last_sale_date date,
  pr_last_sale_price numeric,
  pr_tax_delinquent boolean,
  pr_year_built int,
  pr_square_feet int,
  pr_property_type text,
  pr_enriched_at timestamptz,

  created_at timestamptz default now()
);

create unique index idx_properties_addr on properties(address_normalized);
create index idx_properties_zip on properties(zip);
create index idx_properties_location on properties using gist(location);

-- Leads
create table leads (
  id uuid primary key default gen_random_uuid(),
  damage_event_id uuid references damage_events(id) on delete cascade,
  property_id uuid references properties(id) on delete cascade,
  tier1_score int,
  tier2_score int,
  score_factors jsonb,
  tier2_triggered boolean default false,
  source_confidence_score numeric,
  match_reason text,
  call_priority_reason text,
  priority_score numeric,
  priority_score_computed_at timestamptz,
  status text default 'new',
  pushed_to_apex_flow_at timestamptz,
  apex_flow_lead_id text,
  apex_flow_sync_status text,
  apex_flow_rejection_reason text,
  apex_flow_synced_at timestamptz,
  excluded_from_apex_flow boolean default false,
  excluded_reason text,
  excluded_by uuid,
  sms_sent_at timestamptz,
  field_agent_dispatched_at timestamptz,
  field_agent_id uuid,
  disposition text,
  appointment_booked_at timestamptz,
  appointment_kept_at timestamptz,
  claim_signed_at timestamptz,
  claim_value_usd numeric,
  notes text,
  created_at timestamptz default now(),
  unique(damage_event_id, property_id)
);

create index idx_leads_tier1_score on leads(tier1_score desc);
create index idx_leads_tier2_score on leads(tier2_score desc);
create index idx_leads_priority on leads(priority_score desc nulls last);
create index idx_leads_status on leads(status);
create index idx_leads_signed on leads(claim_signed_at) where claim_signed_at is not null;
create index idx_leads_apex_sync on leads(apex_flow_sync_status);

-- Field agents
create table field_agents (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  email text,
  home_base_location geography(Point, 4326),
  service_radius_miles int default 50,
  active boolean default true,
  created_at timestamptz default now()
);

-- CDI proclamations
create table ca_proclamations (
  id uuid primary key default gen_random_uuid(),
  proclamation_number text unique,
  title text,
  declared_at date not null,
  reopen_window_ends date,
  affected_counties text[],
  affected_zips text[],
  source_url text,
  created_at timestamptz default now()
);

-- Carrier intel
create table carrier_intel (
  id uuid primary key default gen_random_uuid(),
  carrier text not null,
  zip text,
  denial_rate numeric,
  avg_settlement_ratio numeric,
  sample_size int,
  updated_at timestamptz default now(),
  unique(carrier, zip)
);

-- API usage log
create table api_usage_log (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  endpoint text,
  cost_usd numeric default 0,
  damage_event_id uuid,
  property_id uuid,
  success boolean,
  created_at timestamptz default now()
);

create index idx_usage_provider_date on api_usage_log(provider, created_at desc);

-- Script templates
create table script_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  peril_type text not null,
  variant text default 'standard',
  opening text not null,
  qualifying_questions jsonb not null,
  rebuttals jsonb,
  closing text not null,
  appointment_pitch text not null,
  legal_disclosures text not null,
  approved_by text,
  approved_at timestamptz,
  active boolean default true,
  created_at timestamptz default now()
);

-- Campaigns
create table campaigns (
  id uuid primary key default gen_random_uuid(),
  damage_event_id uuid references damage_events(id) on delete cascade,
  name text not null,
  script_template_id uuid references script_templates(id),
  cohort_filter jsonb,
  lead_count int default 0,
  call_window_start timestamptz,
  call_window_end timestamptz,
  status text default 'draft',
  gate_script_approved boolean default false,
  gate_dnc_screened boolean default false,
  gate_blacklist_screened boolean default false,
  gate_solicitation_hold_clear boolean default false,
  gate_call_window_set boolean default false,
  gate_admin_approved boolean default false,
  gates_last_checked_at timestamptz,
  gate_failure_reasons jsonb,
  paused boolean default false,
  paused_reason text,
  paused_by uuid,
  paused_at timestamptz,
  pushed_to_apex_flow_at timestamptz,
  apex_flow_campaign_id text,
  apex_flow_sync_summary jsonb,
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz default now()
);

create index idx_campaigns_event on campaigns(damage_event_id);
create index idx_campaigns_status on campaigns(status);

-- Per-event ROI rollup
create table event_attribution (
  id uuid primary key default gen_random_uuid(),
  damage_event_id uuid references damage_events(id) on delete cascade unique,
  properties_matched int default 0,
  tier1_leads int default 0,
  tier2_leads int default 0,
  campaigns_launched int default 0,
  dials_made int default 0,
  contacts int default 0,
  appointments_booked int default 0,
  appointments_kept int default 0,
  claims_signed int default 0,
  api_cost_usd numeric default 0,
  gross_commission_usd numeric default 0,
  net_margin_usd numeric default 0,
  last_updated_at timestamptz default now()
);

create index idx_attribution_event on event_attribution(damage_event_id);
create index idx_attribution_margin on event_attribution(net_margin_usd desc);

-- Alert subscriptions
create table alert_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  channel text not null,
  destination text not null,
  min_severity text default 'severe',
  min_hot_lead_count int default 10,
  event_types text[],
  counties text[],
  quiet_hours_start time,
  quiet_hours_end time,
  active boolean default true,
  created_at timestamptz default now()
);

create index idx_alert_subs_active on alert_subscriptions(active) where active = true;

-- Alerts log
create table alerts_log (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid references alert_subscriptions(id) on delete cascade,
  damage_event_id uuid references damage_events(id) on delete cascade,
  channel text not null,
  destination text not null,
  payload jsonb,
  sent_at timestamptz default now(),
  delivered boolean,
  unique(subscription_id, damage_event_id)
);

create index idx_alerts_log_event on alerts_log(damage_event_id);

-- Suppressions
create table suppressions (
  id uuid primary key default gen_random_uuid(),
  scope text not null,
  value text not null,
  reason text not null,
  expires_at timestamptz,
  created_by uuid,
  created_at timestamptz default now()
);

create index idx_suppressions_scope_value on suppressions(scope, value);
create index idx_suppressions_scope_value_expires on suppressions(scope, value, expires_at);

-- Integration audit log
create table integration_logs (
  id uuid primary key default gen_random_uuid(),
  direction text not null,
  provider text not null,
  related_id uuid,
  related_type text,
  endpoint text,
  http_method text,
  status_code int,
  payload jsonb,
  headers jsonb,
  success boolean,
  error_message text,
  duration_ms int,
  created_at timestamptz default now()
);

create index idx_integration_logs_provider_date on integration_logs(provider, created_at desc);
create index idx_integration_logs_related on integration_logs(related_type, related_id);
create index idx_integration_logs_failures on integration_logs(created_at desc) where success = false;

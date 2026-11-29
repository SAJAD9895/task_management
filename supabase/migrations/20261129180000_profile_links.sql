-- =============================================================================
-- Profile links: second foreign keys from "who did this" columns to profiles so
-- the API can embed names (profiles mirror auth.users 1:1 and are created by
-- trigger). Naming: <table>_<column>_profiles_fkey.
-- =============================================================================

alter table public.approval_requests add constraint approval_requests_requested_by_profiles_fkey
  foreign key (requested_by) references public.profiles (id) on delete restrict;
alter table public.approval_steps add constraint approval_steps_approver_user_id_profiles_fkey
  foreign key (approver_user_id) references public.profiles (id) on delete set null;
alter table public.approval_actions add constraint approval_actions_action_by_profiles_fkey
  foreign key (action_by) references public.profiles (id) on delete set null;
alter table public.tasks add constraint tasks_created_by_profiles_fkey
  foreign key (created_by) references public.profiles (id) on delete set null;
alter table public.projects add constraint projects_created_by_profiles_fkey
  foreign key (created_by) references public.profiles (id) on delete set null;
alter table public.financial_transactions add constraint financial_transactions_created_by_profiles_fkey
  foreign key (created_by) references public.profiles (id) on delete set null;
alter table public.financial_transactions add constraint financial_transactions_approved_by_profiles_fkey
  foreign key (approved_by) references public.profiles (id) on delete set null;
alter table public.account_transfers add constraint account_transfers_created_by_profiles_fkey
  foreign key (created_by) references public.profiles (id) on delete set null;
alter table public.daily_closings add constraint daily_closings_closed_by_profiles_fkey
  foreign key (closed_by) references public.profiles (id) on delete set null;
alter table public.transaction_reversals add constraint transaction_reversals_reversed_by_profiles_fkey
  foreign key (reversed_by) references public.profiles (id) on delete set null;
alter table public.stock_movements add constraint stock_movements_created_by_profiles_fkey
  foreign key (created_by) references public.profiles (id) on delete set null;
alter table public.stock_adjustments add constraint stock_adjustments_requested_by_profiles_fkey
  foreign key (requested_by) references public.profiles (id) on delete set null;
alter table public.stock_audits add constraint stock_audits_conducted_by_profiles_fkey
  foreign key (conducted_by) references public.profiles (id) on delete set null;
alter table public.stock_audit_items add constraint stock_audit_items_counted_by_profiles_fkey
  foreign key (counted_by) references public.profiles (id) on delete set null;
alter table public.audit_findings add constraint audit_findings_assigned_to_profiles_fkey
  foreign key (assigned_to) references public.profiles (id) on delete set null;
alter table public.audit_findings add constraint audit_findings_created_by_profiles_fkey
  foreign key (created_by) references public.profiles (id) on delete set null;
alter table public.audits add constraint audits_auditor_id_profiles_fkey
  foreign key (auditor_id) references public.profiles (id) on delete set null;
alter table public.fraud_alerts add constraint fraud_alerts_subject_user_id_profiles_fkey
  foreign key (subject_user_id) references public.profiles (id) on delete set null;
alter table public.fraud_alert_events add constraint fraud_alert_events_action_by_profiles_fkey
  foreign key (action_by) references public.profiles (id) on delete set null;
alter table public.support_tickets add constraint support_tickets_opened_by_profiles_fkey
  foreign key (opened_by) references public.profiles (id) on delete set null;
alter table public.support_messages add constraint support_messages_author_id_profiles_fkey
  foreign key (author_id) references public.profiles (id) on delete set null;
alter table public.user_sessions add constraint user_sessions_user_id_profiles_fkey
  foreign key (user_id) references public.profiles (id) on delete cascade;
alter table public.invitations add constraint invitations_invited_by_profiles_fkey
  foreign key (invited_by) references public.profiles (id) on delete set null;

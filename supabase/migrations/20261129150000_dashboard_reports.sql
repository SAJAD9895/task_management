-- =============================================================================
-- Phase 3 · Dashboard and reports (read models)
--
-- Aggregates run in SQL (exact NUMERIC maths, one round trip). Each function
-- checks permissions itself and returns money as text. The dashboard includes
-- only the sections the caller may see.
-- =============================================================================

create function private.business_today(p_business_id uuid)
returns date
language sql stable security definer set search_path = ''
as $$
  select (now() at time zone timezone)::date from public.businesses where id = p_business_id;
$$;

create function public.dashboard_summary(p_business_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_today date;
  v_result jsonb := '{}'::jsonb;
  v_view_all boolean;
begin
  perform private.require_member(p_business_id);
  v_today := private.business_today(p_business_id);
  v_view_all := private.has_permission(p_business_id, 'tasks.view_all') or private.has_permission(p_business_id, 'tasks.manage');

  -- Tasks (everyone: own work; managers: whole business)
  v_result := v_result || jsonb_build_object('tasks', (
    with scope as (
      select t.* from public.tasks t
      where t.business_id = p_business_id
        and (v_view_all or exists (select 1 from public.task_assignments a where a.task_id = t.id and a.user_id = v_user))
    )
    select jsonb_build_object(
      'scope', case when v_view_all then 'business' else 'mine' end,
      'due_today', (select count(*) from scope where due_date = v_today and status not in ('completed', 'cancelled')),
      'open', (select count(*) from scope where status in ('draft', 'assigned', 'in_progress', 'rejected')),
      'in_review', (select count(*) from scope where status = 'in_review'),
      'overdue', (select count(*) from scope where due_date < v_today and status not in ('completed', 'cancelled', 'in_review')),
      'completed_30d', (select count(*) from scope where status = 'completed' and completed_at >= now() - interval '30 days'),
      'on_time_30d', (select count(*) from scope where status = 'completed' and completed_at >= now() - interval '30 days'
                       and (due_date is null or completed_at::date <= due_date)),
      'today_list', coalesce((
        select jsonb_agg(x order by x.priority_rank, x.due_date nulls last) from (
          select s.id, s.title, s.status, s.priority, s.due_date,
                 array_position(array['urgent', 'high', 'medium', 'low'], s.priority::text) as priority_rank
          from scope s
          where s.status not in ('completed', 'cancelled') and (s.due_date <= v_today or s.status = 'in_progress')
          order by array_position(array['urgent', 'high', 'medium', 'low'], s.priority::text), s.due_date nulls last
          limit 8
        ) x
      ), '[]'::jsonb)
    )
  ));

  -- Finance
  if private.can_view_finance(p_business_id) then
    v_result := v_result || jsonb_build_object('finance', jsonb_build_object(
      'currency', (select currency from public.businesses where id = p_business_id),
      'today_income', (select coalesce(sum(amount), 0)::numeric(18, 2)::text from public.ledger_entries where business_id = p_business_id and entry_date = v_today and kind = 'income'),
      'today_expenses', (select coalesce(-sum(amount), 0)::numeric(18, 2)::text from public.ledger_entries where business_id = p_business_id and entry_date = v_today and kind = 'expense'),
      'cash_total', (select coalesce(sum(current_balance), 0)::numeric(18, 2)::text from public.financial_accounts where business_id = p_business_id and status = 'active' and account_type = 'cash'),
      'bank_total', (select coalesce(sum(current_balance), 0)::numeric(18, 2)::text from public.financial_accounts where business_id = p_business_id and status = 'active' and account_type <> 'cash'),
      'accounts', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'type', account_type, 'balance', current_balance::text) order by account_type, name)
                            from public.financial_accounts where business_id = p_business_id and status = 'active'), '[]'::jsonb),
      'monthly', coalesce((
        select jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'), 'income', inc::numeric(18, 2)::text, 'expenses', exp::numeric(18, 2)::text) order by m)
        from (
          select gs as m,
            coalesce((select sum(amount) from public.ledger_entries le where le.business_id = p_business_id and le.kind = 'income'
                        and date_trunc('month', le.entry_date) = gs), 0) as inc,
            coalesce((select -sum(amount) from public.ledger_entries le where le.business_id = p_business_id and le.kind = 'expense'
                        and date_trunc('month', le.entry_date) = gs), 0) as exp
          from generate_series(date_trunc('month', v_today::timestamp) - interval '5 months', date_trunc('month', v_today::timestamp), interval '1 month') gs
        ) series
      ), '[]'::jsonb),
      'pending_transactions', (select count(*) from public.financial_transactions where business_id = p_business_id and status = 'pending_approval'),
      'unclosed_accounts_yesterday', (
        select count(*) from public.financial_accounts a
        where a.business_id = p_business_id and a.status = 'active'
          and not exists (select 1 from public.daily_closings c where c.account_id = a.id and c.closing_date = v_today - 1 and c.status <> 'rejected')
      )
    ));
  end if;

  -- Inventory
  if private.can_view_inventory(p_business_id) then
    v_result := v_result || jsonb_build_object('inventory', jsonb_build_object(
      'products', (select count(*) from public.products where business_id = p_business_id and status = 'active'),
      'low_stock', coalesce((select jsonb_agg(to_jsonb(l)) from (select * from public.low_stock_products(p_business_id) limit 6) l), '[]'::jsonb),
      'low_stock_count', (select count(*) from public.low_stock_products(p_business_id)),
      'pending_adjustments', (select count(*) from public.stock_adjustments where business_id = p_business_id and status = 'pending_approval'),
      'movements_today', (select count(*) from public.stock_movements where business_id = p_business_id and created_at::date = v_today)
    ));
  end if;

  -- Approvals waiting for me
  v_result := v_result || jsonb_build_object('approvals', jsonb_build_object(
    'waiting_for_me', (
      select count(*) from public.approval_requests r
      join public.approval_steps s on s.approval_id = r.id and s.step_number = r.current_step
      where r.business_id = p_business_id and r.status = 'pending'
        and private.has_permission(p_business_id, 'approvals.act')
        and (s.approver_role = (select br.key from public.memberships m join public.business_roles br on br.id = m.role_id
                                where m.business_id = p_business_id and m.user_id = v_user)
             or private.is_business_owner(p_business_id))
        and not (r.separation_of_duties and r.requested_by = v_user)
    ),
    'my_pending', (select count(*) from public.approval_requests where business_id = p_business_id and requested_by = v_user and status = 'pending')
  ));

  -- Audit alerts
  if private.has_permission(p_business_id, 'audit.view') then
    v_result := v_result || jsonb_build_object('audit', jsonb_build_object(
      'open_alerts', (select count(*) from public.fraud_alerts where business_id = p_business_id and status in ('new', 'under_investigation')),
      'high_alerts', (select count(*) from public.fraud_alerts where business_id = p_business_id and status in ('new', 'under_investigation') and severity in ('high', 'critical')),
      'open_findings', (select count(*) from public.audit_findings where business_id = p_business_id and status in ('open', 'in_progress')),
      'recent_alerts', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'severity', severity, 'created_at', created_at) order by created_at desc)
                                 from (select * from public.fraud_alerts where business_id = p_business_id and status in ('new', 'under_investigation')
                                       order by created_at desc limit 5) a), '[]'::jsonb)
    ));
  end if;

  -- Recent activity (what the caller may see)
  v_result := v_result || jsonb_build_object('activity', coalesce((
    select jsonb_agg(x order by x.at desc) from (
      select l.created_at as at, l.entity_type, l.action, l.entity_id, p.full_name as actor
      from public.audit_logs l left join public.profiles p on p.id = l.actor_id
      where l.business_id = p_business_id
        and (private.has_permission(p_business_id, 'audit.view') or l.actor_id = v_user)
        and l.entity_type not in ('invitations')
      order by l.created_at desc limit 10
    ) x
  ), '[]'::jsonb));

  return v_result;
end;
$$;

-- -----------------------------------------------------------------------------
-- Reports
-- -----------------------------------------------------------------------------
create function private.require_report_access(p_business_id uuid, p_extra text default null)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_member(p_business_id);
  if not (private.has_permission(p_business_id, 'reports.view') or (p_extra is not null and private.has_permission(p_business_id, p_extra))) then
    raise exception 'You do not have permission to view this report' using errcode = '42501';
  end if;
end;
$$;

create function public.task_report(p_business_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_report_access(p_business_id, 'tasks.view_all');
  return jsonb_build_object(
    'by_status', coalesce((select jsonb_object_agg(status, n) from (
        select status, count(*) n from public.tasks where business_id = p_business_id and created_at::date between p_from and p_to group by status) s), '{}'::jsonb),
    'by_priority', coalesce((select jsonb_object_agg(priority, n) from (
        select priority, count(*) n from public.tasks where business_id = p_business_id and created_at::date between p_from and p_to group by priority) s), '{}'::jsonb),
    'completed_by_week', coalesce((select jsonb_agg(jsonb_build_object('week', w, 'completed', n) order by w) from (
        select to_char(date_trunc('week', completed_at), 'YYYY-MM-DD') w, count(*) n from public.tasks
        where business_id = p_business_id and status = 'completed' and completed_at::date between p_from and p_to group by 1) s), '[]'::jsonb),
    'by_person', coalesce((select jsonb_agg(x order by x.completed desc) from (
        select p.full_name as name,
          count(*) filter (where t.status = 'completed' and t.completed_at::date between p_from and p_to) as completed,
          count(*) filter (where t.status = 'completed' and t.completed_at::date between p_from and p_to and (t.due_date is null or t.completed_at::date <= t.due_date)) as on_time,
          count(*) filter (where t.due_date < current_date and t.status in ('assigned', 'in_progress', 'rejected')) as overdue,
          count(*) filter (where t.status in ('assigned', 'in_progress', 'rejected', 'in_review')) as open
        from public.task_assignments a join public.tasks t on t.id = a.task_id join public.profiles p on p.id = a.user_id
        where t.business_id = p_business_id group by p.full_name) x), '[]'::jsonb)
  );
end;
$$;

create function public.finance_report(p_business_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_report_access(p_business_id, 'finance.view');
  return jsonb_build_object(
    'currency', (select currency from public.businesses where id = p_business_id),
    'total_income', (select coalesce(sum(amount), 0)::numeric(18, 2)::text from public.ledger_entries where business_id = p_business_id and kind = 'income' and entry_date between p_from and p_to),
    'total_expenses', (select coalesce(-sum(amount), 0)::numeric(18, 2)::text from public.ledger_entries where business_id = p_business_id and kind = 'expense' and entry_date between p_from and p_to),
    'by_category', coalesce((select jsonb_agg(jsonb_build_object('category', c.name, 'type', c.type, 'total', x.total::numeric(18, 2)::text) order by c.type, x.total desc) from (
        select t.category_id, sum(case when le.kind = 'income' then le.amount else -le.amount end) total
        from public.ledger_entries le join public.financial_transactions t on t.id = le.transaction_id
        where le.business_id = p_business_id and le.kind in ('income', 'expense') and le.entry_date between p_from and p_to
        group by t.category_id) x join public.financial_categories c on c.id = x.category_id), '[]'::jsonb),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('date', d, 'income', inc::numeric(18, 2)::text, 'expenses', exp::numeric(18, 2)::text) order by d) from (
        select entry_date d,
          coalesce(sum(amount) filter (where kind = 'income'), 0) inc,
          coalesce(-sum(amount) filter (where kind = 'expense'), 0) exp
        from public.ledger_entries where business_id = p_business_id and entry_date between p_from and p_to group by entry_date) s), '[]'::jsonb),
    'closings', coalesce((select jsonb_agg(jsonb_build_object('date', closing_date, 'account', a.name, 'expected', expected_balance::text,
        'actual', actual_balance::text, 'difference', difference::text, 'status', c.status) order by closing_date desc)
        from public.daily_closings c join public.financial_accounts a on a.id = c.account_id
        where c.business_id = p_business_id and c.closing_date between p_from and p_to), '[]'::jsonb),
    'reversals', (select count(*) from public.transaction_reversals where business_id = p_business_id and created_at::date between p_from and p_to)
  );
end;
$$;

create function public.inventory_report(p_business_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_report_access(p_business_id, 'inventory.view');
  return jsonb_build_object(
    'stock', coalesce((select jsonb_agg(jsonb_build_object('sku', p.sku, 'name', p.name, 'unit', p.unit,
        'on_hand', coalesce(x.q, 0)::numeric(18, 3)::text, 'minimum', p.minimum_stock::text) order by p.name)
        from public.products p left join (select product_id, sum(quantity) q from public.stock_balances group by product_id) x on x.product_id = p.id
        where p.business_id = p_business_id and p.status = 'active'), '[]'::jsonb),
    'movements_by_type', coalesce((select jsonb_object_agg(movement_type, n) from (
        select movement_type, count(*) n from public.stock_movements where business_id = p_business_id and created_at::date between p_from and p_to group by 1) s), '{}'::jsonb),
    'adjustments', coalesce((select jsonb_agg(jsonb_build_object('product', p.name, 'change', a.quantity_change::text, 'reason', a.reason,
        'status', a.status, 'date', a.created_at) order by a.created_at desc)
        from public.stock_adjustments a join public.products p on p.id = a.product_id
        where a.business_id = p_business_id and a.created_at::date between p_from and p_to), '[]'::jsonb)
  );
end;
$$;

create function public.audit_report(p_business_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_permission(p_business_id, 'audit.view');
  return jsonb_build_object(
    'alerts_by_rule', coalesce((select jsonb_agg(jsonb_build_object('rule', rule_key, 'count', n, 'confirmed', c, 'false_positive', fp)) from (
        select rule_key, count(*) n, count(*) filter (where status = 'confirmed_issue') c, count(*) filter (where status = 'false_positive') fp
        from public.fraud_alerts where business_id = p_business_id and created_at::date between p_from and p_to group by rule_key) s), '[]'::jsonb),
    'findings_by_severity', coalesce((select jsonb_object_agg(severity, n) from (
        select severity, count(*) n from public.audit_findings where business_id = p_business_id and created_at::date between p_from and p_to group by 1) s), '{}'::jsonb),
    'findings_open', (select count(*) from public.audit_findings where business_id = p_business_id and status in ('open', 'in_progress')),
    'audits_completed', (select count(*) from public.audits where business_id = p_business_id and status = 'completed' and completed_at::date between p_from and p_to),
    'unverified_expenses', (select count(*) from public.financial_transactions where business_id = p_business_id and type = 'expense'
        and status = 'posted' and receipt_verified_at is null and transaction_date between p_from and p_to),
    'expenses_without_documents', (select count(*) from public.financial_transactions t where t.business_id = p_business_id and t.type = 'expense'
        and t.status = 'posted' and t.transaction_date between p_from and p_to
        and not exists (select 1 from public.financial_attachments f where f.transaction_id = t.id)),
    'changes_logged', (select count(*) from public.audit_logs where business_id = p_business_id and created_at::date between p_from and p_to)
  );
end;
$$;

revoke execute on all functions in schema private from public;
grant execute on function private.is_business_member(uuid), private.has_permission(uuid, text),
  private.is_business_owner(uuid), private.my_permissions(uuid), private.shares_business(uuid),
  private.is_platform_admin(), private.can_view_approval(uuid, uuid), private.can_view_task(uuid),
  private.is_task_assignee(uuid), private.can_view_finance(uuid), private.can_view_inventory(uuid)
  to authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'dashboard_summary(uuid)', 'task_report(uuid, date, date)', 'finance_report(uuid, date, date)',
    'inventory_report(uuid, date, date)', 'audit_report(uuid, date, date)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end;
$$;

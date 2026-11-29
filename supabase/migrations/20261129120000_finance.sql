-- =============================================================================
-- Phase 5 · Daily finance
--
-- Money is NUMERIC(18,2) end to end. Account balances are derived from an
-- append-only ledger; every posting runs in one transaction that locks the
-- account row(s) (FOR UPDATE, in id order for transfers) so concurrent postings
-- cannot corrupt balances. Idempotency keys stop duplicate submissions.
-- Posted transactions are never edited or deleted: corrections are reversals.
-- =============================================================================

create type public.fin_account_type as enum ('cash', 'bank', 'wallet');
create type public.fin_txn_type as enum ('income', 'expense');
create type public.fin_txn_status as enum ('draft', 'pending_approval', 'changes_requested', 'rejected', 'posted', 'reversed', 'cancelled');
create type public.fin_entry_kind as enum ('opening', 'income', 'expense', 'transfer_in', 'transfer_out');
create type public.closing_status as enum ('pending_approval', 'approved', 'rejected');

create table public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  account_type public.fin_account_type not null,
  currency char(3) not null,
  opening_balance numeric(18, 2) not null default 0,
  current_balance numeric(18, 2) not null default 0,
  bank_name text check (bank_name is null or char_length(bank_name) <= 120),
  account_number_last4 text check (account_number_last4 is null or account_number_last4 ~ '^\d{4}$'),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id)
);
create unique index financial_accounts_name_key on public.financial_accounts (business_id, lower(name));

create table public.financial_categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  type public.fin_txn_type not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, id)
);
create unique index financial_categories_name_key on public.financial_categories (business_id, type, lower(name));

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  contact text check (contact is null or char_length(contact) <= 120),
  email text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text check (phone is null or char_length(phone) <= 40),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, id)
);
create unique index vendors_name_key on public.vendors (business_id, lower(name));

create table public.financial_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  account_id uuid not null,
  category_id uuid not null,
  vendor_id uuid,
  type public.fin_txn_type not null,
  amount numeric(18, 2) not null check (amount > 0),
  currency char(3) not null,
  transaction_date date not null,
  description text check (description is null or char_length(description) <= 1000),
  reference text check (reference is null or char_length(reference) <= 120),
  status public.fin_txn_status not null default 'draft',
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 100),
  approval_request_id uuid references public.approval_requests (id) on delete set null,
  reversal_of uuid references public.financial_transactions (id) on delete restrict,
  created_by uuid references auth.users (id) on delete set null,
  approved_by uuid references auth.users (id) on delete set null,
  posted_by uuid references auth.users (id) on delete set null,
  posted_at timestamptz,
  receipt_verified_by uuid references auth.users (id) on delete set null,
  receipt_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, idempotency_key),
  foreign key (business_id, account_id) references public.financial_accounts (business_id, id) on delete restrict,
  foreign key (business_id, category_id) references public.financial_categories (business_id, id) on delete restrict,
  foreign key (business_id, vendor_id) references public.vendors (business_id, id) on delete restrict
);
create index financial_transactions_business_date_idx on public.financial_transactions (business_id, transaction_date desc);
create index financial_transactions_status_idx on public.financial_transactions (business_id, status);
create index financial_transactions_account_idx on public.financial_transactions (account_id, transaction_date);
create unique index financial_transactions_one_reversal on public.financial_transactions (reversal_of) where reversal_of is not null;

create table public.account_transfers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  from_account_id uuid not null,
  to_account_id uuid not null,
  amount numeric(18, 2) not null check (amount > 0),
  transfer_date date not null,
  reference text check (reference is null or char_length(reference) <= 120),
  status text not null default 'posted' check (status in ('pending_approval', 'posted', 'rejected', 'cancelled', 'reversed')),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 100),
  approval_request_id uuid references public.approval_requests (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, idempotency_key),
  check (from_account_id <> to_account_id),
  foreign key (business_id, from_account_id) references public.financial_accounts (business_id, id) on delete restrict,
  foreign key (business_id, to_account_id) references public.financial_accounts (business_id, id) on delete restrict
);

-- The ledger: one signed entry per balance movement. Append-only.
create table public.ledger_entries (
  id bigint generated always as identity primary key,
  business_id uuid not null,
  account_id uuid not null,
  entry_date date not null,
  kind public.fin_entry_kind not null,
  amount numeric(18, 2) not null check (amount <> 0),
  balance_after numeric(18, 2) not null,
  transaction_id uuid references public.financial_transactions (id) on delete restrict,
  transfer_id uuid references public.account_transfers (id) on delete restrict,
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (business_id, account_id) references public.financial_accounts (business_id, id) on delete restrict
);
create index ledger_entries_account_date_idx on public.ledger_entries (account_id, entry_date, id);
create index ledger_entries_business_date_idx on public.ledger_entries (business_id, entry_date);

create trigger ledger_entries_immutable before update or delete on public.ledger_entries
  for each row execute function private.audit_logs_immutable();

create table public.transaction_reversals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  original_transaction_id uuid not null unique references public.financial_transactions (id) on delete restrict,
  reversal_transaction_id uuid not null references public.financial_transactions (id) on delete restrict,
  reason text not null check (char_length(btrim(reason)) between 5 and 1000),
  reversed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.daily_closings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  account_id uuid not null,
  closing_date date not null,
  opening_balance numeric(18, 2) not null,
  total_income numeric(18, 2) not null,
  total_expenses numeric(18, 2) not null,
  transfers_net numeric(18, 2) not null default 0,
  expected_balance numeric(18, 2) not null,
  actual_balance numeric(18, 2) not null,
  difference numeric(18, 2) generated always as (actual_balance - expected_balance) stored,
  notes text check (notes is null or char_length(notes) <= 1000),
  status public.closing_status not null default 'pending_approval',
  approval_request_id uuid references public.approval_requests (id) on delete set null,
  closed_by uuid references auth.users (id) on delete set null,
  approved_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (business_id, account_id) references public.financial_accounts (business_id, id) on delete restrict
);
create unique index daily_closings_one_per_day on public.daily_closings (account_id, closing_date) where status <> 'rejected';

create table public.financial_attachments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  transaction_id uuid not null,
  storage_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 255),
  size_bytes bigint not null check (size_bytes between 1 and 26214400),
  content_type text,
  uploaded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (business_id, transaction_id) references public.financial_transactions (business_id, id) on delete restrict
);

create trigger financial_accounts_touch before update on public.financial_accounts for each row execute function private.touch_updated_at();
create trigger financial_transactions_touch before update on public.financial_transactions for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Guards
-- -----------------------------------------------------------------------------
-- Posted (or reversed) transactions are frozen. Only finance functions change status.
create function private.guard_financial_transaction()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Financial transactions cannot be deleted; reverse them instead' using errcode = '42501';
  end if;
  if current_user = 'authenticated' then
    if old.status not in ('draft', 'changes_requested') then
      raise exception 'This transaction can no longer be edited' using errcode = '42501';
    end if;
    if new.status <> old.status or new.business_id <> old.business_id or new.type <> old.type
       or new.idempotency_key <> old.idempotency_key or new.created_by is distinct from old.created_by then
      raise exception 'Use the finance workflow to change this transaction' using errcode = '42501';
    end if;
  end if;
  if not exists (
    select 1 from public.financial_categories c
    where c.id = new.category_id and c.business_id = new.business_id and c.type = new.type
  ) then
    raise exception 'The category does not match the transaction type' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger financial_transactions_guard before update or delete on public.financial_transactions
  for each row execute function private.guard_financial_transaction();

create function private.guard_financial_account()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user = 'authenticated' and (
    new.current_balance <> old.current_balance or new.opening_balance <> old.opening_balance
    or new.currency <> old.currency or new.business_id <> old.business_id
  ) then
    raise exception 'Balances change only through postings' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger financial_accounts_guard before update on public.financial_accounts
  for each row execute function private.guard_financial_account();

create function private.can_view_finance(p_business_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.has_permission(p_business_id, 'finance.view')
      or private.has_permission(p_business_id, 'finance.manage')
      or private.has_permission(p_business_id, 'audit.view');
$$;

-- No posting into a day that has an approved closing for that account.
create function private.assert_day_open(p_account_id uuid, p_date date)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from public.daily_closings
    where account_id = p_account_id and status = 'approved' and closing_date >= p_date
  ) then
    raise exception 'The day % is already closed for this account', to_char(p_date, 'DD Mon YYYY') using errcode = '22023';
  end if;
end;
$$;

-- Apply one signed amount to an account (lock held by caller or taken here).
create function private.apply_ledger_entry(
  p_business_id uuid, p_account_id uuid, p_date date, p_kind public.fin_entry_kind, p_amount numeric,
  p_transaction_id uuid default null, p_transfer_id uuid default null
)
returns numeric
language plpgsql security definer set search_path = ''
as $$
declare
  v_account public.financial_accounts;
  v_new numeric(18, 2);
begin
  select * into v_account from public.financial_accounts
  where id = p_account_id and business_id = p_business_id for update;
  if not found then raise exception 'Account not found' using errcode = 'P0002'; end if;
  if v_account.status <> 'active' and p_kind <> 'opening' then
    raise exception 'Account % is archived', v_account.name using errcode = '22023';
  end if;
  if p_kind <> 'opening' then
    perform private.assert_day_open(p_account_id, p_date);
  end if;
  v_new := v_account.current_balance + p_amount;
  if v_new < 0 and v_account.account_type = 'cash' then
    raise exception 'Not enough cash in %: balance would be %', v_account.name, v_new using errcode = '22023';
  end if;
  update public.financial_accounts set current_balance = v_new where id = p_account_id;
  insert into public.ledger_entries (business_id, account_id, entry_date, kind, amount, balance_after, transaction_id, transfer_id, created_by)
  values (p_business_id, p_account_id, p_date, p_kind, p_amount, v_new, p_transaction_id, p_transfer_id, (select auth.uid()));
  return v_new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Accounts
-- -----------------------------------------------------------------------------
create function public.create_financial_account(
  p_business_id uuid, p_name text, p_type public.fin_account_type, p_opening_balance text default '0',
  p_bank_name text default null, p_last4 text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_opening numeric(18, 2) := private.parse_money(p_opening_balance, 'Opening balance');
  v_currency char(3);
begin
  perform private.require_permission(p_business_id, 'finance.manage');
  if v_opening < 0 then raise exception 'Opening balance cannot be negative' using errcode = '22023'; end if;
  select currency into v_currency from public.businesses where id = p_business_id;
  insert into public.financial_accounts (business_id, name, account_type, currency, opening_balance, current_balance,
                                         bank_name, account_number_last4, created_by)
  values (p_business_id, btrim(p_name), p_type, v_currency, v_opening, 0,
          nullif(btrim(coalesce(p_bank_name, '')), ''), nullif(btrim(coalesce(p_last4, '')), ''), (select auth.uid()))
  returning id into v_id;
  if v_opening > 0 then
    perform private.apply_ledger_entry(p_business_id, v_id, current_date, 'opening', v_opening);
  end if;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Income & expenses
-- -----------------------------------------------------------------------------
create function private.post_transaction(p_transaction_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_txn public.financial_transactions;
begin
  select * into v_txn from public.financial_transactions where id = p_transaction_id for update;
  if v_txn.status = 'posted' then
    return; -- idempotent
  end if;
  perform private.apply_ledger_entry(
    v_txn.business_id, v_txn.account_id, v_txn.transaction_date, v_txn.type::text::public.fin_entry_kind,
    case when v_txn.type = 'income' then v_txn.amount else -v_txn.amount end, v_txn.id
  );
  update public.financial_transactions
  set status = 'posted', posted_at = now(), posted_by = (select auth.uid())
  where id = p_transaction_id;
end;
$$;

create function private.submit_transaction_internal(p_transaction_id uuid)
returns public.fin_txn_status
language plpgsql security definer set search_path = ''
as $$
declare
  v_txn public.financial_transactions;
  v_request uuid;
  v_label text;
begin
  select * into v_txn from public.financial_transactions where id = p_transaction_id for update;
  v_label := initcap(v_txn.type::text) || ' ' || v_txn.amount::text || ' ' || v_txn.currency
             || coalesce(' — ' || v_txn.description, '');
  v_request := private.start_approval(v_txn.business_id, v_txn.type::text, v_txn.id, v_label, v_txn.amount, v_txn.created_by);
  if v_request is null then
    perform private.post_transaction(v_txn.id);
    return 'posted';
  end if;
  update public.financial_transactions set status = 'pending_approval', approval_request_id = v_request where id = v_txn.id;
  return 'pending_approval';
end;
$$;

-- Create (and optionally submit) an income or expense. Re-sending the same
-- idempotency key returns the original transaction instead of a duplicate.
create function public.record_transaction(
  p_business_id uuid,
  p_type public.fin_txn_type,
  p_account_id uuid,
  p_category_id uuid,
  p_amount text,
  p_transaction_date date,
  p_idempotency_key text,
  p_description text default null,
  p_vendor_id uuid default null,
  p_reference text default null,
  p_submit boolean default true
)
returns table (transaction_id uuid, status public.fin_txn_status)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_amount numeric(18, 2) := private.parse_money(p_amount);
  v_existing public.financial_transactions;
  v_id uuid;
  v_status public.fin_txn_status := 'draft';
  v_category public.financial_categories;
begin
  perform private.require_permission(p_business_id, 'finance.create');
  if v_amount <= 0 then raise exception 'Amount must be greater than zero' using errcode = '22023'; end if;
  if p_transaction_date > current_date + 1 then
    raise exception 'Transactions cannot be dated in the future' using errcode = '22023';
  end if;

  select * into v_existing from public.financial_transactions
  where business_id = p_business_id and idempotency_key = p_idempotency_key;
  if found then
    return query select v_existing.id, v_existing.status;
    return;
  end if;

  select * into v_category from public.financial_categories where id = p_category_id and business_id = p_business_id;
  if not found or v_category.type <> p_type or not v_category.is_active then
    raise exception 'Choose an active % category', p_type using errcode = '22023';
  end if;
  if not exists (select 1 from public.financial_accounts where id = p_account_id and business_id = p_business_id and status = 'active') then
    raise exception 'Choose an active account' using errcode = '22023';
  end if;
  perform private.assert_day_open(p_account_id, p_transaction_date);

  insert into public.financial_transactions (business_id, account_id, category_id, vendor_id, type, amount, currency,
    transaction_date, description, reference, idempotency_key, created_by)
  select p_business_id, p_account_id, p_category_id, p_vendor_id, p_type, v_amount, b.currency,
         p_transaction_date, nullif(btrim(coalesce(p_description, '')), ''), nullif(btrim(coalesce(p_reference, '')), ''),
         p_idempotency_key, (select auth.uid())
  from public.businesses b where b.id = p_business_id
  returning id into v_id;

  if p_submit then
    v_status := private.submit_transaction_internal(v_id);
  end if;
  return query select v_id, v_status;
end;
$$;

-- Submit a draft (or a transaction sent back for changes) for approval / posting.
create function public.submit_transaction(p_transaction_id uuid)
returns public.fin_txn_status
language plpgsql security definer set search_path = ''
as $$
declare
  v_txn public.financial_transactions;
begin
  select * into v_txn from public.financial_transactions where id = p_transaction_id for update;
  if not found or not private.is_business_member(v_txn.business_id) then
    raise exception 'Transaction not found' using errcode = 'P0002';
  end if;
  if v_txn.created_by <> (select auth.uid()) and not private.has_permission(v_txn.business_id, 'finance.manage') then
    raise exception 'Only the person who recorded it can submit this transaction' using errcode = '42501';
  end if;
  if v_txn.status not in ('draft', 'changes_requested') then
    raise exception 'This transaction has already been submitted' using errcode = '22023';
  end if;
  return private.submit_transaction_internal(p_transaction_id);
end;
$$;

create function public.cancel_transaction(p_transaction_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_txn public.financial_transactions;
begin
  select * into v_txn from public.financial_transactions where id = p_transaction_id for update;
  if not found or not private.is_business_member(v_txn.business_id) then
    raise exception 'Transaction not found' using errcode = 'P0002';
  end if;
  if v_txn.created_by <> (select auth.uid()) and not private.has_permission(v_txn.business_id, 'finance.manage') then
    raise exception 'Only the person who recorded it can cancel this transaction' using errcode = '42501';
  end if;
  if v_txn.status = 'pending_approval' then
    update public.approval_requests set status = 'cancelled', decided_at = now()
    where id = v_txn.approval_request_id and status = 'pending';
  elsif v_txn.status not in ('draft', 'changes_requested') then
    raise exception 'Posted transactions cannot be cancelled; reverse them instead' using errcode = '22023';
  end if;
  update public.financial_transactions set status = 'cancelled' where id = p_transaction_id;
end;
$$;

create function private.finance_txn_hook(p_request_id uuid, p_decision text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_req public.approval_requests;
  v_last_approver uuid;
begin
  select * into v_req from public.approval_requests where id = p_request_id;
  if p_decision = 'approved' then
    select approver_user_id into v_last_approver from public.approval_steps
    where approval_id = p_request_id order by step_number desc limit 1;
    update public.financial_transactions set approved_by = v_last_approver where id = v_req.entity_id;
    perform private.post_transaction(v_req.entity_id);
  elsif p_decision = 'rejected' then
    update public.financial_transactions set status = 'rejected' where id = v_req.entity_id and status = 'pending_approval';
  elsif p_decision = 'changes_requested' then
    update public.financial_transactions set status = 'changes_requested' where id = v_req.entity_id and status = 'pending_approval';
  elsif p_decision = 'cancelled' then
    update public.financial_transactions set status = 'cancelled' where id = v_req.entity_id and status = 'pending_approval';
  end if;
end;
$$;

create function private.approval_hook_expense(p_request_id uuid, p_decision text)
returns void language sql security definer set search_path = ''
as $$ select private.finance_txn_hook(p_request_id, p_decision); $$;
create function private.approval_hook_income(p_request_id uuid, p_decision text)
returns void language sql security definer set search_path = ''
as $$ select private.finance_txn_hook(p_request_id, p_decision); $$;

-- Reversal: an equal and opposite posted transaction, linked to the original.
create function public.reverse_transaction(p_transaction_id uuid, p_reason text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_txn public.financial_transactions;
  v_rev uuid;
  v_user uuid := (select auth.uid());
  v_date date := current_date;
begin
  select * into v_txn from public.financial_transactions where id = p_transaction_id for update;
  if not found or not private.is_business_member(v_txn.business_id) then
    raise exception 'Transaction not found' using errcode = 'P0002';
  end if;
  perform private.require_permission(v_txn.business_id, 'finance.manage');
  if v_txn.status <> 'posted' or v_txn.reversal_of is not null then
    raise exception 'Only posted transactions can be reversed' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Give a reason for the reversal' using errcode = '22023';
  end if;

  insert into public.financial_transactions (business_id, account_id, category_id, vendor_id, type, amount, currency,
    transaction_date, description, reference, status, idempotency_key, reversal_of, created_by, approved_by)
  values (v_txn.business_id, v_txn.account_id, v_txn.category_id, v_txn.vendor_id, v_txn.type, v_txn.amount, v_txn.currency,
    v_date, 'Reversal: ' || coalesce(v_txn.description, v_txn.reference, v_txn.id::text), v_txn.reference, 'draft',
    'reversal:' || v_txn.id, v_txn.id, v_user, v_user)
  returning id into v_rev;

  perform private.apply_ledger_entry(v_txn.business_id, v_txn.account_id, v_date, v_txn.type::text::public.fin_entry_kind,
    case when v_txn.type = 'income' then -v_txn.amount else v_txn.amount end, v_rev);
  update public.financial_transactions set status = 'posted', posted_at = now(), posted_by = v_user where id = v_rev;
  update public.financial_transactions set status = 'reversed' where id = v_txn.id;
  insert into public.transaction_reversals (business_id, original_transaction_id, reversal_transaction_id, reason, reversed_by)
  values (v_txn.business_id, v_txn.id, v_rev, btrim(p_reason), v_user);
  return v_rev;
end;
$$;

-- -----------------------------------------------------------------------------
-- Transfers (never income or expense)
-- -----------------------------------------------------------------------------
create function private.post_transfer(p_transfer_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_t public.account_transfers;
begin
  select * into v_t from public.account_transfers where id = p_transfer_id for update;
  if v_t.status = 'posted' then return; end if;
  -- Lock both accounts in a stable order to avoid deadlocks.
  perform 1 from public.financial_accounts where id in (v_t.from_account_id, v_t.to_account_id) order by id for update;
  perform private.apply_ledger_entry(v_t.business_id, v_t.from_account_id, v_t.transfer_date, 'transfer_out', -v_t.amount, null, v_t.id);
  perform private.apply_ledger_entry(v_t.business_id, v_t.to_account_id, v_t.transfer_date, 'transfer_in', v_t.amount, null, v_t.id);
  update public.account_transfers set status = 'posted', posted_at = now() where id = p_transfer_id;
end;
$$;

create function public.create_transfer(
  p_business_id uuid, p_from_account_id uuid, p_to_account_id uuid, p_amount text, p_transfer_date date,
  p_idempotency_key text, p_reference text default null
)
returns table (transfer_id uuid, status text)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_amount numeric(18, 2) := private.parse_money(p_amount);
  v_existing public.account_transfers;
  v_id uuid;
  v_request uuid;
begin
  perform private.require_permission(p_business_id, 'finance.manage');
  if v_amount <= 0 then raise exception 'Amount must be greater than zero' using errcode = '22023'; end if;
  if p_from_account_id = p_to_account_id then raise exception 'Choose two different accounts' using errcode = '22023'; end if;
  select * into v_existing from public.account_transfers where business_id = p_business_id and idempotency_key = p_idempotency_key;
  if found then
    return query select v_existing.id, v_existing.status;
    return;
  end if;
  insert into public.account_transfers (business_id, from_account_id, to_account_id, amount, transfer_date, reference,
                                        status, idempotency_key, created_by)
  values (p_business_id, p_from_account_id, p_to_account_id, v_amount, p_transfer_date, nullif(btrim(coalesce(p_reference, '')), ''),
          'pending_approval', p_idempotency_key, (select auth.uid()))
  returning id into v_id;
  v_request := private.start_approval(p_business_id, 'transfer', v_id, 'Transfer ' || v_amount::text, v_amount, (select auth.uid()));
  if v_request is null then
    perform private.post_transfer(v_id);
    return query select v_id, 'posted'::text;
  else
    update public.account_transfers set approval_request_id = v_request where id = v_id;
    return query select v_id, 'pending_approval'::text;
  end if;
end;
$$;

create function private.approval_hook_transfer(p_request_id uuid, p_decision text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  select entity_id into v_id from public.approval_requests where id = p_request_id;
  if p_decision = 'approved' then
    perform private.post_transfer(v_id);
  else
    update public.account_transfers set status = case when p_decision = 'rejected' then 'rejected' else 'cancelled' end
    where id = v_id and status = 'pending_approval';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Daily closing: Expected = Opening + Income − Expenses (+ transfers in − out,
-- shown separately because transfers are not business income or expense).
-- -----------------------------------------------------------------------------
create function public.preview_daily_closing(p_account_id uuid, p_date date)
returns table (opening_balance text, total_income text, total_expenses text, transfers_net text, expected_balance text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_business uuid;
  v_open numeric(18, 2);
  v_in numeric(18, 2);
  v_out numeric(18, 2);
  v_tr numeric(18, 2);
begin
  select business_id into v_business from public.financial_accounts where id = p_account_id;
  if v_business is null or not (private.can_view_finance(v_business) or private.has_permission(v_business, 'finance.create')) then
    raise exception 'Account not found' using errcode = 'P0002';
  end if;
  select coalesce(sum(amount), 0) into v_open from public.ledger_entries where account_id = p_account_id and entry_date < p_date;
  select coalesce(sum(amount) filter (where kind = 'income'), 0),
         coalesce(-sum(amount) filter (where kind = 'expense'), 0),
         coalesce(sum(amount) filter (where kind in ('transfer_in', 'transfer_out', 'opening')), 0)
    into v_in, v_out, v_tr
  from public.ledger_entries where account_id = p_account_id and entry_date = p_date;
  return query select v_open::text, v_in::text, v_out::text, v_tr::text, (v_open + v_in - v_out + v_tr)::text;
end;
$$;

create function public.close_day(p_account_id uuid, p_date date, p_actual_balance text, p_notes text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_account public.financial_accounts;
  v_p record;
  v_actual numeric(18, 2) := private.parse_money(p_actual_balance, 'Actual balance');
  v_id uuid;
  v_request uuid;
  v_user uuid := (select auth.uid());
begin
  select * into v_account from public.financial_accounts where id = p_account_id for update;
  if not found then raise exception 'Account not found' using errcode = 'P0002'; end if;
  perform private.require_permission(v_account.business_id, 'finance.create');
  if p_date > current_date then raise exception 'You cannot close a future day' using errcode = '22023'; end if;
  if exists (select 1 from public.daily_closings where account_id = p_account_id and closing_date = p_date and status <> 'rejected') then
    raise exception 'This day has already been closed for this account' using errcode = '23505';
  end if;
  select * into v_p from public.preview_daily_closing(p_account_id, p_date);
  insert into public.daily_closings (business_id, account_id, closing_date, opening_balance, total_income, total_expenses,
                                     transfers_net, expected_balance, actual_balance, notes, closed_by)
  values (v_account.business_id, p_account_id, p_date, v_p.opening_balance::numeric, v_p.total_income::numeric,
          v_p.total_expenses::numeric, v_p.transfers_net::numeric, v_p.expected_balance::numeric, v_actual,
          nullif(btrim(coalesce(p_notes, '')), ''), v_user)
  returning id into v_id;
  v_request := private.start_approval(v_account.business_id, 'daily_closing', v_id,
    'Daily closing ' || v_account.name || ' ' || to_char(p_date, 'DD Mon YYYY'), abs(v_actual - v_p.expected_balance::numeric), v_user);
  if v_request is null then
    update public.daily_closings set status = 'approved', decided_at = now(), approved_by = v_user where id = v_id;
  else
    update public.daily_closings set approval_request_id = v_request where id = v_id;
  end if;
  return v_id;
end;
$$;

create function private.approval_hook_daily_closing(p_request_id uuid, p_decision text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  select entity_id into v_id from public.approval_requests where id = p_request_id;
  update public.daily_closings
  set status = case when p_decision = 'approved' then 'approved' else 'rejected' end::public.closing_status,
      approved_by = case when p_decision = 'approved' then (select auth.uid()) end,
      decided_at = now()
  where id = v_id and status = 'pending_approval';
end;
$$;

-- Auditors confirm the supporting document was checked.
create function public.verify_receipt(p_transaction_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_txn public.financial_transactions;
begin
  select * into v_txn from public.financial_transactions where id = p_transaction_id for update;
  if not found then raise exception 'Transaction not found' using errcode = 'P0002'; end if;
  perform private.require_permission(v_txn.business_id, 'audit.manage');
  if v_txn.created_by = (select auth.uid()) then
    raise exception 'You cannot verify a transaction you recorded' using errcode = '42501';
  end if;
  update public.financial_transactions set receipt_verified_by = (select auth.uid()), receipt_verified_at = now()
  where id = p_transaction_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Default categories (new and existing businesses)
-- -----------------------------------------------------------------------------
create function private.seed_finance_defaults(p_business_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.financial_categories where business_id = p_business_id) then return; end if;
  insert into public.financial_categories (business_id, name, type)
  select p_business_id, c.name, c.type::public.fin_txn_type
  from (values
    ('Sales', 'income'), ('Services', 'income'), ('Other income', 'income'),
    ('Rent', 'expense'), ('Salaries', 'expense'), ('Utilities', 'expense'), ('Supplies', 'expense'),
    ('Transport', 'expense'), ('Maintenance', 'expense'), ('Marketing', 'expense'), ('Other expenses', 'expense')
  ) as c(name, type);
end;
$$;

create or replace function private.on_business_created()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.seed_approval_defaults(new.id);
  perform private.seed_finance_defaults(new.id);
  return new;
end;
$$;

select private.seed_finance_defaults(id) from public.businesses;

-- -----------------------------------------------------------------------------
-- Audit triggers
-- -----------------------------------------------------------------------------
create trigger financial_accounts_audit after insert or update on public.financial_accounts for each row execute function private.record_audit();
create trigger financial_categories_audit after insert or update or delete on public.financial_categories for each row execute function private.record_audit();
create trigger vendors_audit after insert or update or delete on public.vendors for each row execute function private.record_audit();
create trigger financial_transactions_audit after insert or update on public.financial_transactions for each row execute function private.record_audit();
create trigger account_transfers_audit after insert or update on public.account_transfers for each row execute function private.record_audit();
create trigger daily_closings_audit after insert or update on public.daily_closings for each row execute function private.record_audit();
create trigger transaction_reversals_audit after insert on public.transaction_reversals for each row execute function private.record_audit();

-- -----------------------------------------------------------------------------
-- Privileges and RLS
-- -----------------------------------------------------------------------------
revoke all on public.financial_accounts, public.financial_categories, public.vendors, public.financial_transactions,
  public.account_transfers, public.ledger_entries, public.transaction_reversals, public.daily_closings,
  public.financial_attachments from anon, authenticated;

alter table public.financial_accounts enable row level security;
alter table public.financial_categories enable row level security;
alter table public.vendors enable row level security;
alter table public.financial_transactions enable row level security;
alter table public.account_transfers enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.transaction_reversals enable row level security;
alter table public.daily_closings enable row level security;
alter table public.financial_attachments enable row level security;



-- Accounts: viewers read; finance.manage renames/archives (balances via postings only).
grant select on public.financial_accounts to authenticated;
grant update (name, bank_name, account_number_last4, status) on public.financial_accounts to authenticated;
create policy financial_accounts_select on public.financial_accounts for select to authenticated
  using (private.can_view_finance(business_id) or private.has_permission(business_id, 'finance.create'));
create policy financial_accounts_update on public.financial_accounts for update to authenticated
  using (private.has_permission(business_id, 'finance.manage')) with check (private.has_permission(business_id, 'finance.manage'));

-- Categories & vendors: every finance user reads (to fill forms); finance.manage writes.
grant select on public.financial_categories, public.vendors to authenticated;
grant insert (business_id, name, type, is_active) on public.financial_categories to authenticated;
grant update (name, is_active) on public.financial_categories to authenticated;
grant insert (business_id, name, contact, email, phone, is_active) on public.vendors to authenticated;
grant update (name, contact, email, phone, is_active) on public.vendors to authenticated;
create policy financial_categories_select on public.financial_categories for select to authenticated
  using (private.can_view_finance(business_id) or private.has_permission(business_id, 'finance.create'));
create policy financial_categories_write on public.financial_categories for insert to authenticated
  with check (private.has_permission(business_id, 'finance.manage'));
create policy financial_categories_update on public.financial_categories for update to authenticated
  using (private.has_permission(business_id, 'finance.manage')) with check (private.has_permission(business_id, 'finance.manage'));
create policy vendors_select on public.vendors for select to authenticated
  using (private.can_view_finance(business_id) or private.has_permission(business_id, 'finance.create'));
create policy vendors_insert on public.vendors for insert to authenticated
  with check (private.has_permission(business_id, 'finance.manage') or private.has_permission(business_id, 'finance.create'));
create policy vendors_update on public.vendors for update to authenticated
  using (private.has_permission(business_id, 'finance.manage')) with check (private.has_permission(business_id, 'finance.manage'));

-- Transactions: viewers see all; recorders see their own. Edits to drafts by the creator.
grant select on public.financial_transactions to authenticated;
grant update (account_id, category_id, vendor_id, amount, transaction_date, description, reference) on public.financial_transactions to authenticated;
create policy financial_transactions_select on public.financial_transactions for select to authenticated
  using (private.can_view_finance(business_id) or (created_by = (select auth.uid()) and private.is_business_member(business_id)));
create policy financial_transactions_update on public.financial_transactions for update to authenticated
  using (created_by = (select auth.uid()) and private.is_business_member(business_id))
  with check (created_by = (select auth.uid()) and private.is_business_member(business_id));

grant select on public.account_transfers, public.ledger_entries, public.transaction_reversals, public.daily_closings,
  public.financial_attachments to authenticated;
create policy account_transfers_select on public.account_transfers for select to authenticated using (private.can_view_finance(business_id));
create policy ledger_entries_select on public.ledger_entries for select to authenticated using (private.can_view_finance(business_id));
create policy transaction_reversals_select on public.transaction_reversals for select to authenticated using (private.can_view_finance(business_id));
create policy daily_closings_select on public.daily_closings for select to authenticated
  using (private.can_view_finance(business_id) or closed_by = (select auth.uid()));
create policy financial_attachments_select on public.financial_attachments for select to authenticated
  using (private.can_view_finance(business_id) or exists (
    select 1 from public.financial_transactions t where t.id = transaction_id and t.created_by = (select auth.uid())
  ));

-- Attachments: the recorder (or finance.manage) attaches to a non-final transaction.
grant insert (business_id, transaction_id, storage_path, file_name, size_bytes, content_type) on public.financial_attachments to authenticated;
create policy financial_attachments_insert on public.financial_attachments for insert to authenticated
  with check (
    storage_path like business_id::text || '/finance/' || transaction_id::text || '/%'
    and exists (
      select 1 from public.financial_transactions t
      where t.id = transaction_id and t.business_id = financial_attachments.business_id
        and (t.created_by = (select auth.uid()) or private.has_permission(t.business_id, 'finance.manage'))
    )
  );
create trigger financial_attachments_stamp before insert on public.financial_attachments
  for each row when (current_user = 'authenticated') execute function private.stamp_uploaded_by();
create trigger financial_accounts_stamp before insert on public.financial_accounts
  for each row when (current_user = 'authenticated') execute function private.stamp_created_by();

grant select, insert, update on public.financial_accounts, public.financial_categories, public.vendors,
  public.financial_transactions, public.account_transfers, public.daily_closings, public.financial_attachments,
  public.transaction_reversals to service_role;
grant select on public.ledger_entries to service_role;

revoke execute on all functions in schema private from public;
grant execute on function private.is_business_member(uuid), private.has_permission(uuid, text),
  private.is_business_owner(uuid), private.my_permissions(uuid), private.shares_business(uuid),
  private.is_platform_admin(), private.can_view_approval(uuid, uuid), private.can_view_task(uuid),
  private.is_task_assignee(uuid), private.can_view_finance(uuid)
  to authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'create_financial_account(uuid, text, public.fin_account_type, text, text, text)',
    'record_transaction(uuid, public.fin_txn_type, uuid, uuid, text, date, text, text, uuid, text, boolean)',
    'submit_transaction(uuid)',
    'cancel_transaction(uuid)',
    'reverse_transaction(uuid, text)',
    'create_transfer(uuid, uuid, uuid, text, date, text, text)',
    'preview_daily_closing(uuid, date)',
    'close_day(uuid, date, text, text)',
    'verify_receipt(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end;
$$;

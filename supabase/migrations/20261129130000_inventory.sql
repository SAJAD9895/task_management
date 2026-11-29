-- =============================================================================
-- Phase 6 · Inventory
--
-- Stock balances change ONLY through stock movements, written by locked
-- functions. Adjustments and audit discrepancies require approval before they
-- post. Quantities are NUMERIC(18,3).
-- =============================================================================

create type public.stock_movement_type as enum ('opening', 'receive', 'issue', 'transfer_in', 'transfer_out', 'adjustment', 'audit_adjustment');
create type public.stock_adjustment_status as enum ('pending_approval', 'posted', 'rejected', 'changes_requested', 'cancelled');
create type public.stock_audit_status as enum ('in_progress', 'submitted', 'cancelled');

create table public.product_categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  created_at timestamptz not null default now(),
  unique (business_id, id)
);
create unique index product_categories_name_key on public.product_categories (business_id, lower(name));

create table public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  sku text not null check (sku ~ '^[A-Za-z0-9._/-]{1,40}$'),
  barcode text check (barcode is null or barcode ~ '^[0-9A-Za-z-]{4,64}$'),
  name text not null check (char_length(btrim(name)) between 2 and 160),
  category_id uuid,
  unit text not null default 'pcs' check (char_length(btrim(unit)) between 1 and 20),
  minimum_stock numeric(18, 3) not null default 0 check (minimum_stock >= 0),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, category_id) references public.product_categories (business_id, id) on delete set null (category_id)
);
create unique index products_sku_key on public.products (business_id, lower(sku));
create unique index products_barcode_key on public.products (business_id, barcode) where barcode is not null;

create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  location text check (location is null or char_length(location) <= 300),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  unique (business_id, id)
);
create unique index warehouses_name_key on public.warehouses (business_id, lower(name));

create table public.stock_balances (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  product_id uuid not null,
  warehouse_id uuid not null,
  quantity numeric(18, 3) not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now(),
  unique (product_id, warehouse_id),
  foreign key (business_id, product_id) references public.products (business_id, id) on delete restrict,
  foreign key (business_id, warehouse_id) references public.warehouses (business_id, id) on delete restrict
);
create index stock_balances_business_idx on public.stock_balances (business_id);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  product_id uuid not null,
  warehouse_id uuid not null,
  movement_type public.stock_movement_type not null,
  quantity numeric(18, 3) not null check (quantity <> 0),
  balance_after numeric(18, 3) not null,
  reference text check (reference is null or char_length(reference) <= 120),
  notes text check (notes is null or char_length(notes) <= 1000),
  transfer_group uuid,
  adjustment_id uuid,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (business_id, product_id) references public.products (business_id, id) on delete restrict,
  foreign key (business_id, warehouse_id) references public.warehouses (business_id, id) on delete restrict
);
create index stock_movements_business_idx on public.stock_movements (business_id, created_at desc);
create index stock_movements_product_idx on public.stock_movements (product_id, warehouse_id, created_at);

create trigger stock_movements_immutable before update or delete on public.stock_movements
  for each row execute function private.audit_logs_immutable();

create table public.stock_audits (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  warehouse_id uuid not null,
  audit_date date not null default current_date,
  status public.stock_audit_status not null default 'in_progress',
  notes text check (notes is null or char_length(notes) <= 1000),
  conducted_by uuid references auth.users (id) on delete set null,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, warehouse_id) references public.warehouses (business_id, id) on delete restrict
);
create unique index stock_audits_one_open on public.stock_audits (warehouse_id) where status = 'in_progress';

create table public.stock_audit_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  audit_id uuid not null,
  product_id uuid not null,
  system_quantity numeric(18, 3) not null,
  actual_quantity numeric(18, 3) check (actual_quantity is null or actual_quantity >= 0),
  difference numeric(18, 3) generated always as (actual_quantity - system_quantity) stored,
  reason text check (reason is null or char_length(reason) <= 500),
  verification_status text not null default 'pending' check (verification_status in ('pending', 'verified', 'disputed')),
  counted_by uuid references auth.users (id) on delete set null,
  verified_by uuid references auth.users (id) on delete set null,
  unique (audit_id, product_id),
  foreign key (business_id, audit_id) references public.stock_audits (business_id, id) on delete cascade,
  foreign key (business_id, product_id) references public.products (business_id, id) on delete restrict
);

create table public.stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  product_id uuid not null,
  warehouse_id uuid not null,
  quantity_change numeric(18, 3) not null check (quantity_change <> 0),
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  status public.stock_adjustment_status not null default 'pending_approval',
  source_audit_item_id uuid references public.stock_audit_items (id) on delete set null,
  approval_request_id uuid references public.approval_requests (id) on delete set null,
  requested_by uuid references auth.users (id) on delete set null,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, product_id) references public.products (business_id, id) on delete restrict,
  foreign key (business_id, warehouse_id) references public.warehouses (business_id, id) on delete restrict
);
create index stock_adjustments_business_idx on public.stock_adjustments (business_id, status, created_at desc);

create trigger products_touch before update on public.products for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Core: apply one movement under a row lock.
-- -----------------------------------------------------------------------------
create function private.apply_stock_movement(
  p_business_id uuid, p_product_id uuid, p_warehouse_id uuid, p_type public.stock_movement_type,
  p_quantity numeric, p_reference text default null, p_notes text default null,
  p_transfer_group uuid default null, p_adjustment_id uuid default null
)
returns numeric
language plpgsql security definer set search_path = ''
as $$
declare
  v_balance public.stock_balances;
  v_new numeric(18, 3);
  v_product public.products;
begin
  select * into v_product from public.products where id = p_product_id and business_id = p_business_id;
  if not found then raise exception 'Product not found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.warehouses where id = p_warehouse_id and business_id = p_business_id and status = 'active') then
    raise exception 'Warehouse not found or archived' using errcode = 'P0002';
  end if;

  insert into public.stock_balances (business_id, product_id, warehouse_id, quantity)
  values (p_business_id, p_product_id, p_warehouse_id, 0)
  on conflict (product_id, warehouse_id) do nothing;
  select * into v_balance from public.stock_balances
  where product_id = p_product_id and warehouse_id = p_warehouse_id for update;

  v_new := v_balance.quantity + p_quantity;
  if v_new < 0 then
    raise exception 'Not enough stock of %: % % available', v_product.name, v_balance.quantity, v_product.unit using errcode = '22023';
  end if;
  update public.stock_balances set quantity = v_new, updated_at = now() where id = v_balance.id;
  insert into public.stock_movements (business_id, product_id, warehouse_id, movement_type, quantity, balance_after,
                                      reference, notes, transfer_group, adjustment_id, created_by)
  values (p_business_id, p_product_id, p_warehouse_id, p_type, p_quantity, v_new,
          nullif(btrim(coalesce(p_reference, '')), ''), nullif(btrim(coalesce(p_notes, '')), ''),
          p_transfer_group, p_adjustment_id, (select auth.uid()));

  -- Low-stock alert (once per product per day) when a movement crosses below the minimum.
  if p_quantity < 0 and v_product.minimum_stock > 0 then
    if (select coalesce(sum(quantity), 0) from public.stock_balances where product_id = p_product_id) < v_product.minimum_stock then
      perform private.notify(p_business_id, u, 'inventory.low_stock', 'Low stock: ' || v_product.name,
        'Below the minimum of ' || v_product.minimum_stock || ' ' || v_product.unit || '.', '/inventory/stock',
        'lowstock:' || p_product_id || ':' || current_date)
      from private.members_with_permission(p_business_id, 'inventory.manage') u;
    end if;
  end if;
  return v_new;
end;
$$;

-- Receive / issue / transfer (inventory.operate).
create function public.record_stock_movement(
  p_business_id uuid,
  p_kind text,
  p_product_id uuid,
  p_warehouse_id uuid,
  p_quantity text,
  p_to_warehouse_id uuid default null,
  p_reference text default null,
  p_notes text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_qty numeric(18, 3) := private.parse_quantity(p_quantity);
  v_group uuid := gen_random_uuid();
begin
  if not (private.has_permission(p_business_id, 'inventory.operate') or private.has_permission(p_business_id, 'inventory.manage')) then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
  if v_qty <= 0 then raise exception 'Quantity must be greater than zero' using errcode = '22023'; end if;

  if p_kind = 'receive' then
    perform private.apply_stock_movement(p_business_id, p_product_id, p_warehouse_id, 'receive', v_qty, p_reference, p_notes);
  elsif p_kind = 'issue' then
    perform private.apply_stock_movement(p_business_id, p_product_id, p_warehouse_id, 'issue', -v_qty, p_reference, p_notes);
  elsif p_kind = 'transfer' then
    if p_to_warehouse_id is null or p_to_warehouse_id = p_warehouse_id then
      raise exception 'Choose a different destination warehouse' using errcode = '22023';
    end if;
    -- Lock both balance rows in a stable order to avoid deadlocks.
    perform 1 from public.stock_balances
    where product_id = p_product_id and warehouse_id in (p_warehouse_id, p_to_warehouse_id)
    order by warehouse_id for update;
    perform private.apply_stock_movement(p_business_id, p_product_id, p_warehouse_id, 'transfer_out', -v_qty, p_reference, p_notes, v_group);
    perform private.apply_stock_movement(p_business_id, p_product_id, p_to_warehouse_id, 'transfer_in', v_qty, p_reference, p_notes, v_group);
  else
    raise exception 'Unknown movement type' using errcode = '22023';
  end if;
  return v_group;
end;
$$;

-- Opening stock: once per product and warehouse, before any other movement.
create function public.set_opening_stock(p_product_id uuid, p_warehouse_id uuid, p_quantity text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_business uuid;
  v_qty numeric(18, 3) := private.parse_quantity(p_quantity);
begin
  select business_id into v_business from public.products where id = p_product_id;
  if v_business is null then raise exception 'Product not found' using errcode = 'P0002'; end if;
  perform private.require_permission(v_business, 'inventory.manage');
  if v_qty <= 0 then raise exception 'Quantity must be greater than zero' using errcode = '22023'; end if;
  if exists (select 1 from public.stock_movements where product_id = p_product_id and warehouse_id = p_warehouse_id) then
    raise exception 'Opening stock can only be set before any other movement' using errcode = '22023';
  end if;
  perform private.apply_stock_movement(v_business, p_product_id, p_warehouse_id, 'opening', v_qty, 'Opening stock');
end;
$$;

-- -----------------------------------------------------------------------------
-- Adjustments (approval required)
-- -----------------------------------------------------------------------------
create function private.post_stock_adjustment(p_adjustment_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_adj public.stock_adjustments;
begin
  select * into v_adj from public.stock_adjustments where id = p_adjustment_id for update;
  if v_adj.status = 'posted' then return; end if;
  perform private.apply_stock_movement(v_adj.business_id, v_adj.product_id, v_adj.warehouse_id,
    case when v_adj.source_audit_item_id is null then 'adjustment' else 'audit_adjustment' end::public.stock_movement_type,
    v_adj.quantity_change, 'Adjustment', v_adj.reason, null, v_adj.id);
  update public.stock_adjustments set status = 'posted', posted_at = now() where id = p_adjustment_id;
end;
$$;

create function private.create_stock_adjustment(
  p_business_id uuid, p_product_id uuid, p_warehouse_id uuid, p_change numeric, p_reason text, p_audit_item_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_request uuid;
  v_name text;
begin
  select name into v_name from public.products where id = p_product_id and business_id = p_business_id;
  if v_name is null then raise exception 'Product not found' using errcode = 'P0002'; end if;
  insert into public.stock_adjustments (business_id, product_id, warehouse_id, quantity_change, reason, source_audit_item_id, requested_by)
  values (p_business_id, p_product_id, p_warehouse_id, p_change, btrim(p_reason), p_audit_item_id, (select auth.uid()))
  returning id into v_id;
  v_request := private.start_approval(p_business_id, 'stock_adjustment', v_id,
    'Stock adjustment ' || case when p_change > 0 then '+' else '' end || p_change::text || ' ' || v_name, abs(p_change), (select auth.uid()));
  if v_request is null then
    perform private.post_stock_adjustment(v_id);
  else
    update public.stock_adjustments set approval_request_id = v_request where id = v_id;
  end if;
  return v_id;
end;
$$;

create function public.request_stock_adjustment(
  p_business_id uuid, p_product_id uuid, p_warehouse_id uuid, p_quantity_change text, p_reason text
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_change numeric(18, 3) := private.parse_quantity(p_quantity_change, 'Quantity change');
begin
  if not (private.has_permission(p_business_id, 'inventory.operate') or private.has_permission(p_business_id, 'inventory.manage')) then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
  if v_change = 0 then raise exception 'Enter a quantity change' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason for the adjustment' using errcode = '22023'; end if;
  return private.create_stock_adjustment(p_business_id, p_product_id, p_warehouse_id, v_change, p_reason);
end;
$$;

create function private.approval_hook_stock_adjustment(p_request_id uuid, p_decision text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  select entity_id into v_id from public.approval_requests where id = p_request_id;
  if p_decision = 'approved' then
    perform private.post_stock_adjustment(v_id);
  else
    update public.stock_adjustments
    set status = case p_decision when 'rejected' then 'rejected' when 'changes_requested' then 'changes_requested' else 'cancelled' end::public.stock_adjustment_status
    where id = v_id and status = 'pending_approval';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Physical stock audits
-- -----------------------------------------------------------------------------
create function public.start_stock_audit(p_warehouse_id uuid, p_notes text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_business uuid;
  v_id uuid;
begin
  select business_id into v_business from public.warehouses where id = p_warehouse_id and status = 'active';
  if v_business is null then raise exception 'Warehouse not found' using errcode = 'P0002'; end if;
  if not (private.has_permission(v_business, 'inventory.manage') or private.has_permission(v_business, 'audit.manage')) then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
  insert into public.stock_audits (business_id, warehouse_id, notes, conducted_by)
  values (v_business, p_warehouse_id, nullif(btrim(coalesce(p_notes, '')), ''), (select auth.uid()))
  returning id into v_id;
  -- Snapshot every active product (zero if never stocked here).
  insert into public.stock_audit_items (business_id, audit_id, product_id, system_quantity)
  select v_business, v_id, p.id, coalesce(b.quantity, 0)
  from public.products p
  left join public.stock_balances b on b.product_id = p.id and b.warehouse_id = p_warehouse_id
  where p.business_id = v_business and p.status = 'active';
  return v_id;
end;
$$;

create function public.record_stock_count(p_item_id uuid, p_actual text, p_reason text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_item public.stock_audit_items;
  v_audit public.stock_audits;
begin
  select * into v_item from public.stock_audit_items where id = p_item_id;
  if not found then raise exception 'Count line not found' using errcode = 'P0002'; end if;
  select * into v_audit from public.stock_audits where id = v_item.audit_id;
  if not (private.has_permission(v_audit.business_id, 'inventory.operate') or private.has_permission(v_audit.business_id, 'inventory.manage')
          or private.has_permission(v_audit.business_id, 'audit.manage')) then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
  if v_audit.status <> 'in_progress' then raise exception 'This count is closed' using errcode = '22023'; end if;
  update public.stock_audit_items
  set actual_quantity = private.parse_quantity(p_actual, 'Counted quantity'),
      reason = nullif(btrim(coalesce(p_reason, '')), ''),
      counted_by = (select auth.uid())
  where id = p_item_id;
end;
$$;

-- Submitting turns every discrepancy into an adjustment that still needs approval.
create function public.submit_stock_audit(p_audit_id uuid)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_audit public.stock_audits;
  v_item record;
  v_count integer := 0;
begin
  select * into v_audit from public.stock_audits where id = p_audit_id for update;
  if not found then raise exception 'Stock count not found' using errcode = 'P0002'; end if;
  if not (private.has_permission(v_audit.business_id, 'inventory.manage') or private.has_permission(v_audit.business_id, 'audit.manage')) then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
  if v_audit.status <> 'in_progress' then raise exception 'This count was already submitted' using errcode = '22023'; end if;
  if exists (select 1 from public.stock_audit_items where audit_id = p_audit_id and actual_quantity is null) then
    raise exception 'Count every product before submitting' using errcode = '22023';
  end if;
  for v_item in
    select * from public.stock_audit_items where audit_id = p_audit_id and difference <> 0
  loop
    if v_item.reason is null then
      raise exception 'Every discrepancy needs a reason' using errcode = '22023';
    end if;
    perform private.create_stock_adjustment(v_audit.business_id, v_item.product_id, v_audit.warehouse_id,
      v_item.difference, 'Stock count: ' || v_item.reason, v_item.id);
    v_count := v_count + 1;
  end loop;
  update public.stock_audits set status = 'submitted', submitted_at = now() where id = p_audit_id;
  return v_count;
end;
$$;

-- An auditor (not the counter) verifies a count line.
create function public.verify_stock_count(p_item_id uuid, p_status text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_item public.stock_audit_items;
begin
  select * into v_item from public.stock_audit_items where id = p_item_id;
  if not found then raise exception 'Count line not found' using errcode = 'P0002'; end if;
  perform private.require_permission(v_item.business_id, 'audit.manage');
  if p_status not in ('verified', 'disputed') then raise exception 'Unknown status' using errcode = '22023'; end if;
  if v_item.counted_by = (select auth.uid()) then
    raise exception 'You cannot verify your own count' using errcode = '42501';
  end if;
  update public.stock_audit_items set verification_status = p_status, verified_by = (select auth.uid()) where id = p_item_id;
end;
$$;

create function public.low_stock_products(p_business_id uuid)
returns table (product_id uuid, sku text, name text, unit text, minimum_stock text, on_hand text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.sku, p.name, p.unit, p.minimum_stock::text, coalesce(sum(b.quantity), 0)::numeric(18, 3)::text
  from public.products p
  left join public.stock_balances b on b.product_id = p.id
  where p.business_id = p_business_id and p.status = 'active' and p.minimum_stock > 0
    and private.is_business_member(p_business_id)
  group by p.id
  having coalesce(sum(b.quantity), 0) < p.minimum_stock
  order by coalesce(sum(b.quantity), 0) / nullif(p.minimum_stock, 0), p.name;
$$;

-- -----------------------------------------------------------------------------
-- Audit triggers
-- -----------------------------------------------------------------------------
create trigger products_audit after insert or update or delete on public.products for each row execute function private.record_audit();
create trigger warehouses_audit after insert or update or delete on public.warehouses for each row execute function private.record_audit();
create trigger stock_adjustments_audit after insert or update on public.stock_adjustments for each row execute function private.record_audit();
create trigger stock_audits_audit after insert or update on public.stock_audits for each row execute function private.record_audit();

-- -----------------------------------------------------------------------------
-- Privileges and RLS
-- -----------------------------------------------------------------------------
revoke all on public.product_categories, public.products, public.warehouses, public.stock_balances, public.stock_movements,
  public.stock_audits, public.stock_audit_items, public.stock_adjustments from anon, authenticated;

alter table public.product_categories enable row level security;
alter table public.products enable row level security;
alter table public.warehouses enable row level security;
alter table public.stock_balances enable row level security;
alter table public.stock_movements enable row level security;
alter table public.stock_audits enable row level security;
alter table public.stock_audit_items enable row level security;
alter table public.stock_adjustments enable row level security;

create function private.can_view_inventory(p_business_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.has_permission(p_business_id, 'inventory.view')
      or private.has_permission(p_business_id, 'inventory.operate')
      or private.has_permission(p_business_id, 'inventory.manage')
      or private.has_permission(p_business_id, 'audit.view');
$$;

grant select on public.product_categories, public.products, public.warehouses, public.stock_balances, public.stock_movements,
  public.stock_audits, public.stock_audit_items, public.stock_adjustments to authenticated;
create policy product_categories_select on public.product_categories for select to authenticated using (private.can_view_inventory(business_id));
create policy products_select on public.products for select to authenticated using (private.can_view_inventory(business_id));
create policy warehouses_select on public.warehouses for select to authenticated using (private.can_view_inventory(business_id));
create policy stock_balances_select on public.stock_balances for select to authenticated using (private.can_view_inventory(business_id));
create policy stock_movements_select on public.stock_movements for select to authenticated using (private.can_view_inventory(business_id));
create policy stock_audits_select on public.stock_audits for select to authenticated using (private.can_view_inventory(business_id));
create policy stock_audit_items_select on public.stock_audit_items for select to authenticated using (private.can_view_inventory(business_id));
create policy stock_adjustments_select on public.stock_adjustments for select to authenticated using (private.can_view_inventory(business_id));

-- Master data by inventory.manage.
grant insert (business_id, name), update (name), delete on public.product_categories to authenticated;
grant insert (business_id, sku, barcode, name, category_id, unit, minimum_stock, status) on public.products to authenticated;
grant update (sku, barcode, name, category_id, unit, minimum_stock, status) on public.products to authenticated;
grant insert (business_id, name, location, status) on public.warehouses to authenticated;
grant update (name, location, status) on public.warehouses to authenticated;
create policy product_categories_insert on public.product_categories for insert to authenticated with check (private.has_permission(business_id, 'inventory.manage'));
create policy product_categories_update on public.product_categories for update to authenticated
  using (private.has_permission(business_id, 'inventory.manage')) with check (private.has_permission(business_id, 'inventory.manage'));
create policy product_categories_delete on public.product_categories for delete to authenticated using (private.has_permission(business_id, 'inventory.manage'));
create policy products_insert on public.products for insert to authenticated with check (private.has_permission(business_id, 'inventory.manage'));
create policy products_update on public.products for update to authenticated
  using (private.has_permission(business_id, 'inventory.manage')) with check (private.has_permission(business_id, 'inventory.manage'));
create policy warehouses_insert on public.warehouses for insert to authenticated with check (private.has_permission(business_id, 'inventory.manage'));
create policy warehouses_update on public.warehouses for update to authenticated
  using (private.has_permission(business_id, 'inventory.manage')) with check (private.has_permission(business_id, 'inventory.manage'));
create trigger products_stamp before insert on public.products
  for each row when (current_user = 'authenticated') execute function private.stamp_created_by();

grant select, insert, update, delete on public.product_categories, public.products, public.warehouses to service_role;
grant select on public.stock_balances, public.stock_movements, public.stock_audits, public.stock_audit_items, public.stock_adjustments to service_role;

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
    'record_stock_movement(uuid, text, uuid, uuid, text, uuid, text, text)',
    'set_opening_stock(uuid, uuid, text)',
    'request_stock_adjustment(uuid, uuid, uuid, text, text)',
    'start_stock_audit(uuid, text)',
    'record_stock_count(uuid, text, text)',
    'submit_stock_audit(uuid)',
    'verify_stock_count(uuid, text)',
    'low_stock_products(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end;
$$;

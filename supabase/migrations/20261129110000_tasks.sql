-- =============================================================================
-- Phase 4 · Task management
-- Projects, tasks, multiple assignees, checklists, comments, attachments,
-- dependencies, recurring tasks, review workflow and an activity history.
--
-- Visibility: tasks.view_all, or the creator, or an assignee.
-- All status changes go through public.transition_task (workflow rules live in
-- one place); detail edits need tasks.manage.
-- =============================================================================

create type public.task_status as enum ('draft', 'assigned', 'in_progress', 'in_review', 'completed', 'rejected', 'cancelled');
create type public.task_priority as enum ('low', 'medium', 'high', 'urgent');
create type public.task_recurrence as enum ('none', 'daily', 'weekly', 'monthly');

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  description text check (description is null or char_length(description) <= 2000),
  status text not null default 'active' check (status in ('active', 'completed', 'archived')),
  start_date date,
  due_date date,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  check (due_date is null or start_date is null or due_date >= start_date)
);
create unique index projects_business_name_key on public.projects (business_id, lower(name));

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  project_id uuid,
  department_id uuid,
  title text not null check (char_length(btrim(title)) between 2 and 200),
  description text check (description is null or char_length(description) <= 5000),
  priority public.task_priority not null default 'medium',
  status public.task_status not null default 'draft',
  start_date date,
  due_date date,
  recurrence public.task_recurrence not null default 'none',
  recurrence_source_id uuid references public.tasks (id) on delete set null,
  requires_verification boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  completed_at timestamptz,
  verified_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  check (due_date is null or start_date is null or due_date >= start_date),
  foreign key (business_id, project_id) references public.projects (business_id, id) on delete set null (project_id),
  foreign key (business_id, department_id) references public.departments (business_id, id) on delete set null (department_id)
);
create index tasks_business_status_idx on public.tasks (business_id, status);
create index tasks_business_due_idx on public.tasks (business_id, due_date) where status not in ('completed', 'cancelled');
create index tasks_project_idx on public.tasks (project_id);

create table public.task_assignments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  task_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  assigned_by uuid references auth.users (id) on delete set null,
  assigned_at timestamptz not null default now(),
  unique (task_id, user_id),
  foreign key (business_id, task_id) references public.tasks (business_id, id) on delete cascade,
  constraint task_assignments_user_profile_fkey foreign key (user_id) references public.profiles (id) on delete cascade
);
create index task_assignments_user_idx on public.task_assignments (user_id);

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  task_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  comment text not null check (char_length(btrim(comment)) between 1 and 4000),
  created_at timestamptz not null default now(),
  foreign key (business_id, task_id) references public.tasks (business_id, id) on delete cascade,
  constraint task_comments_user_profile_fkey foreign key (user_id) references public.profiles (id) on delete cascade
);
create index task_comments_task_idx on public.task_comments (task_id, created_at);

create table public.task_checklists (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  task_id uuid not null,
  title text not null check (char_length(btrim(title)) between 1 and 300),
  position integer not null default 0,
  is_completed boolean not null default false,
  completed_by uuid references auth.users (id) on delete set null,
  completed_at timestamptz,
  foreign key (business_id, task_id) references public.tasks (business_id, id) on delete cascade
);
create index task_checklists_task_idx on public.task_checklists (task_id, position);

create table public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  task_id uuid not null,
  storage_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 255),
  size_bytes bigint not null check (size_bytes between 1 and 26214400),
  content_type text,
  uploaded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (business_id, task_id) references public.tasks (business_id, id) on delete cascade
);

create table public.task_dependencies (
  business_id uuid not null,
  task_id uuid not null,
  depends_on_task_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (task_id, depends_on_task_id),
  check (task_id <> depends_on_task_id),
  foreign key (business_id, task_id) references public.tasks (business_id, id) on delete cascade,
  foreign key (business_id, depends_on_task_id) references public.tasks (business_id, id) on delete cascade
);

create table public.task_activity (
  id bigint generated always as identity primary key,
  business_id uuid not null,
  task_id uuid not null,
  user_id uuid references auth.users (id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (business_id, task_id) references public.tasks (business_id, id) on delete cascade
);
create index task_activity_task_idx on public.task_activity (task_id, created_at);
create index task_activity_user_idx on public.task_activity (business_id, user_id, created_at desc);

create trigger projects_touch before update on public.projects for each row execute function private.touch_updated_at();
create trigger tasks_touch before update on public.tasks for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create function private.is_task_assignee(p_task_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.task_assignments a where a.task_id = p_task_id and a.user_id = (select auth.uid()));
$$;

create function private.can_view_task(p_task_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.tasks t
    where t.id = p_task_id
      and private.is_business_member(t.business_id)
      and (
        private.has_permission(t.business_id, 'tasks.view_all')
        or private.has_permission(t.business_id, 'tasks.manage')
        or t.created_by = (select auth.uid())
        or private.is_task_assignee(t.id)
      )
  );
$$;

create function private.log_task(p_business_id uuid, p_task_id uuid, p_action text, p_details jsonb default '{}'::jsonb)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.task_activity (business_id, task_id, user_id, action, details)
  values (p_business_id, p_task_id, (select auth.uid()), p_action, coalesce(p_details, '{}'::jsonb));
$$;

create function private.require_active_members(p_business_id uuid, p_users uuid[])
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from unnest(coalesce(p_users, '{}')) u(id)
    where not exists (select 1 from public.memberships m where m.business_id = p_business_id and m.user_id = u.id and m.status = 'active')
  ) then
    raise exception 'Assignees must be active members of this business' using errcode = '22023';
  end if;
end;
$$;

-- Detail edits: closed tasks are frozen.
create function private.guard_task_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.business_id <> old.business_id or new.created_by is distinct from old.created_by then
    raise exception 'Task identity cannot be changed' using errcode = '42501';
  end if;
  if current_user = 'authenticated' and old.status in ('completed', 'cancelled') then
    raise exception 'Completed or cancelled tasks cannot be edited' using errcode = '42501';
  end if;
  if current_user = 'authenticated' and new.status <> old.status then
    raise exception 'Use the task workflow to change status' using errcode = '42501';
  end if;
  new.title := btrim(new.title);
  return new;
end;
$$;
create trigger tasks_guard before update on public.tasks for each row execute function private.guard_task_update();

-- -----------------------------------------------------------------------------
-- RPCs
-- -----------------------------------------------------------------------------
create function public.create_task(
  p_business_id uuid,
  p_title text,
  p_description text default null,
  p_priority public.task_priority default 'medium',
  p_project_id uuid default null,
  p_department_id uuid default null,
  p_start_date date default null,
  p_due_date date default null,
  p_assignees uuid[] default '{}',
  p_checklist text[] default '{}',
  p_recurrence public.task_recurrence default 'none',
  p_requires_verification boolean default true,
  p_depends_on uuid[] default '{}'
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_task uuid;
  v_user uuid := (select auth.uid());
  v_assignees uuid[] := array(select distinct unnest(coalesce(p_assignees, '{}')));
  i integer := 0;
  v_item text;
begin
  perform private.require_permission(p_business_id, 'tasks.manage');
  perform private.require_active_members(p_business_id, v_assignees);
  if p_recurrence <> 'none' and p_due_date is null then
    raise exception 'Recurring tasks need a due date' using errcode = '22023';
  end if;

  insert into public.tasks (business_id, project_id, department_id, title, description, priority, status,
                            start_date, due_date, recurrence, requires_verification, created_by)
  values (p_business_id, p_project_id, p_department_id, p_title, nullif(btrim(coalesce(p_description, '')), ''), p_priority,
          case when cardinality(v_assignees) > 0 then 'assigned' else 'draft' end::public.task_status,
          p_start_date, p_due_date, p_recurrence, p_requires_verification, v_user)
  returning id into v_task;

  insert into public.task_assignments (business_id, task_id, user_id, assigned_by)
  select p_business_id, v_task, u, v_user from unnest(v_assignees) u;

  foreach v_item in array coalesce(p_checklist, '{}') loop
    if nullif(btrim(v_item), '') is not null then
      insert into public.task_checklists (business_id, task_id, title, position) values (p_business_id, v_task, btrim(v_item), i);
      i := i + 1;
    end if;
  end loop;

  insert into public.task_dependencies (business_id, task_id, depends_on_task_id)
  select p_business_id, v_task, d from unnest(coalesce(p_depends_on, '{}')) d;

  perform private.log_task(p_business_id, v_task, 'created', jsonb_build_object('assignees', v_assignees));
  perform private.notify(p_business_id, u, 'task.assigned', 'New task: ' || btrim(p_title),
           coalesce('Due ' || to_char(p_due_date, 'DD Mon YYYY'), ''), '/tasks/' || v_task)
  from unnest(v_assignees) u where u <> v_user;
  return v_task;
end;
$$;

create function public.set_task_assignees(p_task_id uuid, p_assignees uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_task public.tasks;
  v_user uuid := (select auth.uid());
  v_new uuid[] := array(select distinct unnest(coalesce(p_assignees, '{}')));
  v_added uuid[];
begin
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found then raise exception 'Task not found' using errcode = 'P0002'; end if;
  perform private.require_permission(v_task.business_id, 'tasks.manage');
  if v_task.status in ('completed', 'cancelled') then
    raise exception 'Completed or cancelled tasks cannot be reassigned' using errcode = '22023';
  end if;
  perform private.require_active_members(v_task.business_id, v_new);

  v_added := array(select u from unnest(v_new) u where not exists (select 1 from public.task_assignments a where a.task_id = p_task_id and a.user_id = u));
  delete from public.task_assignments where task_id = p_task_id and user_id <> all (v_new);
  insert into public.task_assignments (business_id, task_id, user_id, assigned_by)
  select v_task.business_id, p_task_id, u, v_user from unnest(v_added) u;

  if cardinality(v_new) > 0 and v_task.status = 'draft' then
    update public.tasks set status = 'assigned' where id = p_task_id;
  elsif cardinality(v_new) = 0 and v_task.status = 'assigned' then
    update public.tasks set status = 'draft' where id = p_task_id;
  end if;

  perform private.log_task(v_task.business_id, p_task_id, 'reassigned', jsonb_build_object('assignees', v_new));
  perform private.notify(v_task.business_id, u, 'task.assigned', 'New task: ' || v_task.title, '', '/tasks/' || p_task_id)
  from unnest(v_added) u where u <> v_user;
end;
$$;

create function private.next_occurrence(p_date date, p_recurrence public.task_recurrence)
returns date
language sql immutable set search_path = ''
as $$
  select case p_recurrence
    when 'daily' then p_date + 1
    when 'weekly' then p_date + 7
    when 'monthly' then (p_date + interval '1 month')::date
  end;
$$;

-- Workflow. Assignees: assigned→in_progress, in_progress→in_review|completed, rejected→in_progress.
-- Managers (tasks.manage): draft→assigned, in_review→completed|rejected, anything open→cancelled.
-- Verification is separated: an assignee cannot verify their own work.
create function public.transition_task(p_task_id uuid, p_to public.task_status, p_note text default null)
returns public.task_status
language plpgsql security definer set search_path = ''
as $$
declare
  v_task public.tasks;
  v_user uuid := (select auth.uid());
  v_is_assignee boolean;
  v_is_manager boolean;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_from public.task_status;
  v_next uuid;
  v_next_due date;
  v_target public.task_status := p_to;
begin
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found or not private.can_view_task(p_task_id) then
    raise exception 'Task not found' using errcode = 'P0002';
  end if;
  v_from := v_task.status;
  v_is_assignee := private.is_task_assignee(p_task_id);
  v_is_manager := private.has_permission(v_task.business_id, 'tasks.manage');

  if v_from = v_target then
    return v_from;
  end if;

  if v_target = 'in_progress' then
    if v_from not in ('assigned', 'rejected') or not v_is_assignee then
      raise exception 'Only an assignee can start this task' using errcode = '42501';
    end if;
    if exists (
      select 1 from public.task_dependencies d join public.tasks t on t.id = d.depends_on_task_id
      where d.task_id = p_task_id and t.status <> 'completed'
    ) then
      raise exception 'This task is waiting on other tasks to be completed first' using errcode = '22023';
    end if;
  elsif v_target in ('in_review', 'completed') and v_from = 'in_progress' then
    if not v_is_assignee then
      raise exception 'Only an assignee can submit this task' using errcode = '42501';
    end if;
    if exists (select 1 from public.task_checklists c where c.task_id = p_task_id and not c.is_completed) then
      raise exception 'Complete every checklist item first' using errcode = '22023';
    end if;
    v_target := case when v_task.requires_verification then 'in_review' else 'completed' end;
  elsif v_target = 'completed' and v_from = 'in_review' then
    if not v_is_manager then
      raise exception 'Only a manager can verify completed work' using errcode = '42501';
    end if;
    if v_is_assignee and not private.is_business_owner(v_task.business_id) then
      perform private.record_security_event(v_task.business_id, 'task.self_verification', 'task', p_task_id, '{}');
      raise exception 'You cannot verify a task assigned to you' using errcode = '42501';
    end if;
  elsif v_target = 'rejected' and v_from = 'in_review' then
    if not v_is_manager then
      raise exception 'Only a manager can send work back' using errcode = '42501';
    end if;
    if v_note is null then
      raise exception 'Explain what needs to change' using errcode = '22023';
    end if;
  elsif v_target = 'assigned' and v_from = 'draft' then
    if not v_is_manager then raise exception 'Only a manager can assign tasks' using errcode = '42501'; end if;
    if not exists (select 1 from public.task_assignments where task_id = p_task_id) then
      raise exception 'Assign someone first' using errcode = '22023';
    end if;
  elsif v_target = 'cancelled' and v_from not in ('completed', 'cancelled') then
    if not v_is_manager then raise exception 'Only a manager can cancel tasks' using errcode = '42501'; end if;
  else
    raise exception 'A task cannot move from % to %', replace(v_from::text, '_', ' '), replace(v_target::text, '_', ' ')
      using errcode = '22023';
  end if;

  update public.tasks
  set status = v_target,
      completed_at = case when v_target = 'completed' then now() else null end,
      verified_by = case when v_target = 'completed' and v_from = 'in_review' then v_user else verified_by end
  where id = p_task_id;

  perform private.log_task(v_task.business_id, p_task_id, 'status_changed',
    jsonb_build_object('from', v_from, 'to', v_target, 'note', v_note));

  if v_note is not null then
    insert into public.task_comments (business_id, task_id, user_id, comment)
    values (v_task.business_id, p_task_id, v_user, v_note);
  end if;

  -- Notifications
  if v_target = 'in_review' then
    perform private.notify(v_task.business_id, coalesce(v_task.created_by, v_user), 'task.review',
      'Ready for review: ' || v_task.title, '', '/tasks/' || p_task_id);
  elsif v_target in ('completed', 'rejected') and v_from = 'in_review' then
    perform private.notify(v_task.business_id, a.user_id, 'task.reviewed',
      case when v_target = 'completed' then 'Verified: ' else 'Needs changes: ' end || v_task.title,
      coalesce(v_note, ''), '/tasks/' || p_task_id)
    from public.task_assignments a where a.task_id = p_task_id and a.user_id <> v_user;
  end if;

  -- Recurring: schedule the next occurrence when one is completed.
  if v_target = 'completed' and v_task.recurrence <> 'none' and v_task.due_date is not null then
    v_next_due := private.next_occurrence(v_task.due_date, v_task.recurrence);
    insert into public.tasks (business_id, project_id, department_id, title, description, priority, status,
                              start_date, due_date, recurrence, recurrence_source_id, requires_verification, created_by)
    values (v_task.business_id, v_task.project_id, v_task.department_id, v_task.title, v_task.description, v_task.priority,
            case when exists (select 1 from public.task_assignments where task_id = p_task_id) then 'assigned' else 'draft' end::public.task_status,
            case when v_task.start_date is null then null else v_task.start_date + (v_next_due - v_task.due_date) end,
            v_next_due, v_task.recurrence, coalesce(v_task.recurrence_source_id, v_task.id), v_task.requires_verification, v_task.created_by)
    returning id into v_next;
    insert into public.task_assignments (business_id, task_id, user_id, assigned_by)
    select business_id, v_next, user_id, assigned_by from public.task_assignments where task_id = p_task_id;
    insert into public.task_checklists (business_id, task_id, title, position)
    select business_id, v_next, title, position from public.task_checklists where task_id = p_task_id;
    perform private.log_task(v_task.business_id, v_next, 'created', jsonb_build_object('recurring_from', p_task_id));
  end if;

  return v_target;
end;
$$;

create function public.toggle_checklist_item(p_item_id uuid, p_completed boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_item public.task_checklists;
  v_task public.tasks;
begin
  select * into v_item from public.task_checklists where id = p_item_id;
  if not found or not private.can_view_task(v_item.task_id) then
    raise exception 'Checklist item not found' using errcode = 'P0002';
  end if;
  select * into v_task from public.tasks where id = v_item.task_id;
  if not (private.is_task_assignee(v_task.id) or private.has_permission(v_task.business_id, 'tasks.manage')) then
    raise exception 'Only assignees can update the checklist' using errcode = '42501';
  end if;
  if v_task.status in ('completed', 'cancelled') then
    raise exception 'This task is closed' using errcode = '22023';
  end if;
  update public.task_checklists
  set is_completed = p_completed,
      completed_by = case when p_completed then (select auth.uid()) end,
      completed_at = case when p_completed then now() end
  where id = p_item_id;
  perform private.log_task(v_task.business_id, v_task.id, case when p_completed then 'checklist_done' else 'checklist_reopened' end,
    jsonb_build_object('item', v_item.title));
end;
$$;

create function public.add_task_comment(p_task_id uuid, p_comment text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_task public.tasks;
  v_id uuid;
  v_user uuid := (select auth.uid());
begin
  select * into v_task from public.tasks where id = p_task_id;
  if not found or not private.can_view_task(p_task_id) then
    raise exception 'Task not found' using errcode = 'P0002';
  end if;
  insert into public.task_comments (business_id, task_id, user_id, comment)
  values (v_task.business_id, p_task_id, v_user, btrim(p_comment))
  returning id into v_id;
  perform private.notify(v_task.business_id, u.id, 'task.comment', 'New comment on ' || v_task.title,
    left(btrim(p_comment), 200), '/tasks/' || p_task_id)
  from (
    select user_id as id from public.task_assignments where task_id = p_task_id
    union select v_task.created_by
  ) u where u.id is not null and u.id <> v_user;
  return v_id;
end;
$$;

-- Idempotent: one overdue notice per task per day for each assignee.
create function public.refresh_overdue_notifications(p_business_id uuid)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer := 0;
  r record;
  v_tz text;
  v_today date;
begin
  perform private.require_member(p_business_id);
  select timezone into v_tz from public.businesses where id = p_business_id;
  v_today := (now() at time zone v_tz)::date;
  for r in
    select t.id, t.title, a.user_id
    from public.tasks t join public.task_assignments a on a.task_id = t.id
    where t.business_id = p_business_id and t.due_date < v_today
      and t.status in ('assigned', 'in_progress', 'rejected')
  loop
    perform private.notify(p_business_id, r.user_id, 'task.overdue', 'Overdue: ' || r.title, '',
      '/tasks/' || r.id, 'overdue:' || r.id || ':' || v_today);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Optional approval for task sign-off (if a business defines a task_completion rule,
-- verified tasks are additionally routed through it — hook keeps status in sync).
create function private.approval_hook_task_completion(p_request_id uuid, p_decision text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1; -- task completion is verified by the review workflow; rule kept for future policies
end;
$$;

-- -----------------------------------------------------------------------------
-- Audit triggers
-- -----------------------------------------------------------------------------
create trigger projects_audit after insert or update or delete on public.projects for each row execute function private.record_audit();
create trigger tasks_audit after insert or update or delete on public.tasks for each row execute function private.record_audit();
create trigger task_assignments_audit after insert or delete on public.task_assignments for each row execute function private.record_audit();

create trigger task_activity_immutable before update or delete on public.task_activity
  for each row execute function private.audit_logs_immutable();

-- -----------------------------------------------------------------------------
-- Privileges and RLS
-- -----------------------------------------------------------------------------
revoke all on public.projects, public.tasks, public.task_assignments, public.task_comments, public.task_checklists,
  public.task_attachments, public.task_dependencies, public.task_activity from anon, authenticated;

alter table public.projects enable row level security;
alter table public.tasks enable row level security;
alter table public.task_assignments enable row level security;
alter table public.task_comments enable row level security;
alter table public.task_checklists enable row level security;
alter table public.task_attachments enable row level security;
alter table public.task_dependencies enable row level security;
alter table public.task_activity enable row level security;

grant select, delete on public.projects to authenticated;
grant insert (business_id, name, description, status, start_date, due_date) on public.projects to authenticated;
grant update (name, description, status, start_date, due_date) on public.projects to authenticated;
create policy projects_select on public.projects for select to authenticated using (private.is_business_member(business_id));
create policy projects_insert on public.projects for insert to authenticated
  with check (private.has_permission(business_id, 'tasks.manage'));
create policy projects_update on public.projects for update to authenticated
  using (private.has_permission(business_id, 'tasks.manage')) with check (private.has_permission(business_id, 'tasks.manage'));
create policy projects_delete on public.projects for delete to authenticated using (private.has_permission(business_id, 'tasks.manage'));

-- created_by is not grantable to clients; it is stamped from the session.
create function private.stamp_created_by()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.created_by := (select auth.uid());
  return new;
end;
$$;
create trigger projects_stamp_created_by before insert on public.projects
  for each row when (current_user = 'authenticated') execute function private.stamp_created_by();

-- Tasks: read when visible; detail edits by tasks.manage; inserts and status via RPCs.
grant select on public.tasks to authenticated;
grant update (project_id, department_id, title, description, priority, start_date, due_date, recurrence, requires_verification)
  on public.tasks to authenticated;
create policy tasks_select on public.tasks for select to authenticated using (private.can_view_task(id));
create policy tasks_update on public.tasks for update to authenticated
  using (private.has_permission(business_id, 'tasks.manage')) with check (private.has_permission(business_id, 'tasks.manage'));

grant select on public.task_assignments, public.task_comments, public.task_checklists, public.task_dependencies,
  public.task_activity, public.task_attachments to authenticated;
create policy task_assignments_select on public.task_assignments for select to authenticated using (private.can_view_task(task_id));
create policy task_comments_select on public.task_comments for select to authenticated using (private.can_view_task(task_id));
create policy task_checklists_select on public.task_checklists for select to authenticated using (private.can_view_task(task_id));
create policy task_dependencies_select on public.task_dependencies for select to authenticated using (private.can_view_task(task_id));
create policy task_activity_select on public.task_activity for select to authenticated using (private.can_view_task(task_id));
create policy task_attachments_select on public.task_attachments for select to authenticated using (private.can_view_task(task_id));

-- Checklist structure (add/rename/remove items) by managers; ticking goes through the RPC.
grant insert (business_id, task_id, title, position), delete on public.task_checklists to authenticated;
grant update (title, position) on public.task_checklists to authenticated;
create policy task_checklists_insert on public.task_checklists for insert to authenticated
  with check (private.has_permission(business_id, 'tasks.manage') and private.can_view_task(task_id));
create policy task_checklists_update on public.task_checklists for update to authenticated
  using (private.has_permission(business_id, 'tasks.manage')) with check (private.has_permission(business_id, 'tasks.manage'));
create policy task_checklists_delete on public.task_checklists for delete to authenticated
  using (private.has_permission(business_id, 'tasks.manage'));

-- Dependencies by managers.
grant insert, delete on public.task_dependencies to authenticated;
create policy task_dependencies_insert on public.task_dependencies for insert to authenticated
  with check (private.has_permission(business_id, 'tasks.manage'));
create policy task_dependencies_delete on public.task_dependencies for delete to authenticated
  using (private.has_permission(business_id, 'tasks.manage'));

-- Attachments metadata: anyone who can see the task may attach; uploader or manager may remove.
grant insert (business_id, task_id, storage_path, file_name, size_bytes, content_type), delete on public.task_attachments to authenticated;
create policy task_attachments_insert on public.task_attachments for insert to authenticated
  with check (private.can_view_task(task_id) and storage_path like business_id::text || '/tasks/' || task_id::text || '/%');
create policy task_attachments_delete on public.task_attachments for delete to authenticated
  using (uploaded_by = (select auth.uid()) or private.has_permission(business_id, 'tasks.manage'));

create function private.stamp_uploaded_by()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.uploaded_by := (select auth.uid());
  return new;
end;
$$;
create trigger task_attachments_stamp before insert on public.task_attachments
  for each row when (current_user = 'authenticated') execute function private.stamp_uploaded_by();

grant select, insert, update, delete on public.projects, public.tasks, public.task_assignments, public.task_comments,
  public.task_checklists, public.task_attachments, public.task_dependencies to service_role;
grant select on public.task_activity to service_role;

revoke execute on all functions in schema private from public;
grant execute on function private.is_business_member(uuid), private.has_permission(uuid, text),
  private.is_business_owner(uuid), private.my_permissions(uuid), private.shares_business(uuid),
  private.is_platform_admin(), private.can_view_approval(uuid, uuid), private.can_view_task(uuid),
  private.is_task_assignee(uuid)
  to authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'create_task(uuid, text, text, public.task_priority, uuid, uuid, date, date, uuid[], text[], public.task_recurrence, boolean, uuid[])',
    'set_task_assignees(uuid, uuid[])',
    'transition_task(uuid, public.task_status, text)',
    'toggle_checklist_item(uuid, boolean)',
    'add_task_comment(uuid, text)',
    'refresh_overdue_notifications(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end;
$$;

-- =============================================================================
-- Storage: private "attachments" bucket for task files and financial documents.
-- Object path: <business_id>/<tasks|finance>/<record_id>/<uuid>-<file name>
-- Access mirrors the record: if you can see the task / transaction, you can
-- read its files; uploads follow the same rule as attaching in the app.
-- =============================================================================

create function private.can_access_attachment(p_name text, p_write boolean)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_parts text[] := string_to_array(p_name, '/');
  v_business uuid;
  v_record uuid;
begin
  if cardinality(v_parts) < 4 or v_parts[1] !~ '^[0-9a-f-]{36}$' or v_parts[3] !~ '^[0-9a-f-]{36}$' then
    return false;
  end if;
  v_business := v_parts[1]::uuid;
  v_record := v_parts[3]::uuid;
  if not private.is_business_member(v_business) then
    return false;
  end if;
  if v_parts[2] = 'tasks' then
    return exists (select 1 from public.tasks t where t.id = v_record and t.business_id = v_business)
       and private.can_view_task(v_record);
  elsif v_parts[2] = 'finance' then
    return exists (
      select 1 from public.financial_transactions t
      where t.id = v_record and t.business_id = v_business
        and (t.created_by = (select auth.uid())
             or private.has_permission(v_business, 'finance.manage')
             or (not p_write and private.can_view_finance(v_business)))
    );
  end if;
  return false;
end;
$$;

revoke execute on function private.can_access_attachment(text, boolean) from public;
grant execute on function private.can_access_attachment(text, boolean) to authenticated;

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('attachments', 'attachments', false, 26214400,
            array['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'application/pdf', 'text/plain', 'text/csv',
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
    on conflict (id) do nothing;

    execute $p$create policy attachments_read on storage.objects for select to authenticated
      using (bucket_id = 'attachments' and private.can_access_attachment(name, false))$p$;
    execute $p$create policy attachments_upload on storage.objects for insert to authenticated
      with check (bucket_id = 'attachments' and private.can_access_attachment(name, true))$p$;
    execute $p$create policy attachments_delete on storage.objects for delete to authenticated
      using (bucket_id = 'attachments' and owner_id = (select auth.uid())::text and private.can_access_attachment(name, true))$p$;
  end if;
end;
$$;

-- A draft remembers its current saved record independently of its autosaved data.
alter table public.work_logs add column save_target jsonb;

create function public.save_workspace_work_log(
  p_id uuid, p_category text, p_title text, p_data jsonb, p_scope_key text,
  p_revision integer, p_expected_target jsonb
) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  draft public.work_logs;
  saved public.saved_work_logs;
begin
  if owner_id is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  select * into draft from public.work_logs
    where user_id = owner_id and category::text = p_category and scope_key = p_scope_key
    for update;
  if not found then raise exception 'WORK_LOG_NOT_FOUND' using errcode='P0002'; end if;

  if draft.save_target is distinct from p_expected_target then
    -- A response can be lost after commit. Retrying the same write is safe.
    select * into saved from public.saved_work_logs
      where id = p_id and id::text = draft.save_target->>'id' and user_id = owner_id
        and category = p_category and source_scope_key = p_scope_key and archived_at is null
        and revision::text = draft.save_target->>'revision'
        and title = btrim(p_title) and data = p_data;
    if found then return to_jsonb(saved); end if;
    raise exception 'WORK_LOG_CONFLICT' using errcode='P0001';
  end if;

  if draft.save_target ? 'id' and draft.save_target->>'id' <> p_id::text then
    raise exception 'WORK_LOG_CONFLICT' using errcode='P0001';
  end if;

  if p_revision is null then
    if draft.save_target ? 'id' then raise exception 'WORK_LOG_CONFLICT' using errcode='P0001'; end if;
    select * into saved from jsonb_populate_record(null::public.saved_work_logs,
      public.create_saved_work_log(p_id, p_category, p_title, p_data, p_scope_key));
  else
    select * into saved from public.saved_work_logs
      where id = p_id and user_id = owner_id and category = p_category and source_scope_key = p_scope_key;
    if not found then raise exception 'WORK_LOG_NOT_FOUND' using errcode='P0002'; end if;
    if saved.archived_at is not null then raise exception 'WORK_LOG_ARCHIVED' using errcode='55000'; end if;
    if saved.revision <> p_revision then raise exception 'WORK_LOG_CONFLICT' using errcode='P0001'; end if;
    if saved.title <> btrim(p_title) or saved.data is distinct from p_data then
      select * into saved from jsonb_populate_record(null::public.saved_work_logs,
        public.update_saved_work_log(p_id, p_revision, p_title, p_data));
    end if;
  end if;

  update public.work_logs set save_target = jsonb_build_object('id', saved.id, 'revision', saved.revision, 'title', saved.title)
    where id = draft.id;
  return to_jsonb(saved);
end;
$$;

revoke all on function public.save_workspace_work_log(uuid,text,text,jsonb,text,integer,jsonb) from public,anon;
grant execute on function public.save_workspace_work_log(uuid,text,text,jsonb,text,integer,jsonb) to authenticated;
notify pgrst,'reload schema';

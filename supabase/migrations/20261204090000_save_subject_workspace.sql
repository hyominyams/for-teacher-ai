-- Keep the per-subject records used by the editor/NEIS, but save the whole
-- workspace as one project in a single transaction. No historical rows move.
create function public.save_subject_workspace(
  p_id uuid, p_category text, p_title text, p_data jsonb, p_scope_key text,
  p_revision integer, p_expected_target jsonb
) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  current_draft public.work_logs;
  draft public.work_logs;
  saved public.saved_work_logs;
  group_id uuid;
  linked_project uuid;
  saved_id uuid;
  saved_revision integer;
  payload jsonb;
  merged_students jsonb;
  result jsonb;
  current_result jsonb;
  saved_count integer := 0;
begin
  if owner_id is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if p_category <> 'subject' then raise exception 'INVALID_WORK_LOG' using errcode='22023'; end if;
  -- Serialize saves from different subject tabs before taking draft locks.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text, 0));
  select * into current_draft from public.work_logs
    where user_id=owner_id and category='subject' and scope_key=p_scope_key;
  if not found then raise exception 'WORK_LOG_NOT_FOUND' using errcode='P0002'; end if;
  perform 1 from public.work_logs where user_id=owner_id and category='subject'
    and subject_project_id is not distinct from current_draft.subject_project_id
    order by scope_key for update;

  -- Reuse the chosen project or the project's already-linked sibling subjects.
  select link.project_id into group_id from public.subject_project_saved_logs link
    where link.user_id=owner_id and link.saved_log_id=p_id;
  for linked_project in
    select distinct link.project_id from public.work_logs d
    join public.subject_project_saved_logs link on link.saved_log_id::text=d.save_target->>'id' and link.user_id=d.user_id
    where d.user_id=owner_id and d.category='subject'
      and d.subject_project_id is not distinct from current_draft.subject_project_id
  loop
    if group_id is not null and group_id <> linked_project then
      raise exception 'WORK_LOG_CONFLICT' using errcode='P0001';
    end if;
    group_id := linked_project;
  end loop;
  if group_id is null then
    group_id := gen_random_uuid();
    insert into public.subject_projects(id,user_id,title,source_project_id)
      values(group_id,owner_id,btrim(p_title),current_draft.subject_project_id);
  end if;

  for draft in select * from public.work_logs
    where user_id=owner_id and category='subject'
      and subject_project_id is not distinct from current_draft.subject_project_id
    order by scope_key
  loop
    saved := null;
    if draft.scope_key=p_scope_key then
      saved_id := p_id;
      saved_revision := p_revision;
      payload := p_data;
    else
      saved_id := (draft.save_target->>'id')::uuid;
      saved_revision := (draft.save_target->>'revision')::integer;
      if saved_id is null and not coalesce(draft.save_target ? 'detached',false) then
        -- Older project saves predate save_target. Require an unambiguous match.
        if (select count(*) from public.saved_work_logs s
          join public.subject_project_saved_logs l on l.saved_log_id=s.id and l.user_id=s.user_id
          where l.project_id=group_id and s.user_id=owner_id and s.source_scope_key=draft.scope_key) > 1 then
          raise exception 'WORK_LOG_CONFLICT' using errcode='P0001';
        end if;
        select s.id,s.revision into saved_id,saved_revision from public.saved_work_logs s
          join public.subject_project_saved_logs l on l.saved_log_id=s.id and l.user_id=s.user_id
          where l.project_id=group_id and s.user_id=owner_id and s.source_scope_key=draft.scope_key;
      end if;
      payload := draft.data;
    end if;
    if saved_id is not null then
      select * into saved from public.saved_work_logs where id=saved_id and user_id=owner_id;
      if found and draft.scope_key<>p_scope_key then
        -- Preserve saved-only students and fields (including undo history).
        select coalesce(jsonb_agg(coalesce(old.value,'{}'::jsonb) || coalesce(new.value,'{}'::jsonb)
          order by coalesce(new.value->>'id',old.value->>'id')::integer),'[]'::jsonb)
        into merged_students
        from jsonb_array_elements(saved.data->'students') old
        full join jsonb_array_elements(payload->'students') new on old.value->>'id'=new.value->>'id';
        payload := saved.data || payload || jsonb_build_object(
          'globalConfig',coalesce(saved.data->'globalConfig','{}') || coalesce(payload->'globalConfig','{}'),
          'students',merged_students,'studentCount',jsonb_array_length(merged_students));
      end if;
    end if;
    saved_id := coalesce(saved_id,gen_random_uuid());
    result := public.save_workspace_work_log(saved_id,'subject',
      case when draft.scope_key=p_scope_key then p_title
        else coalesce(saved.title,nullif(btrim(draft.scope_label),''),'교과') end,
      payload,draft.scope_key,saved_revision,
      case when draft.scope_key=p_scope_key then p_expected_target else draft.save_target end);
    select l.project_id into linked_project from public.subject_project_saved_logs l
      where l.saved_log_id=saved_id and l.user_id=owner_id;
    if linked_project is not null and linked_project<>group_id then
      raise exception 'WORK_LOG_CONFLICT' using errcode='P0001';
    end if;
    insert into public.subject_project_saved_logs(saved_log_id,project_id,user_id)
      values(saved_id,group_id,owner_id) on conflict(saved_log_id) do nothing;
    if draft.scope_key=p_scope_key then current_result := result; end if;
    saved_count := saved_count+1;
  end loop;
  return current_result || jsonb_build_object('saved_subject_count',saved_count,'project',
    (select jsonb_build_object('id',p.id,'title',p.title) from public.subject_projects p where p.id=group_id and p.user_id=owner_id));
end;
$$;
revoke all on function public.save_subject_workspace(uuid,text,text,jsonb,text,integer,jsonb) from public,anon;
grant execute on function public.save_subject_workspace(uuid,text,text,jsonb,text,integer,jsonb) to authenticated;
notify pgrst,'reload schema';

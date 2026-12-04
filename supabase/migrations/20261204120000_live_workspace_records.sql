-- The workspace row is a cursor/cache for a saved record, not a separate save.
-- Old independent drafts remain untouched until explicitly converted.
alter table public.work_logs add column live_record boolean not null default false;
create function public.sync_live_workspace_record() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.archived_at is null then
    update public.work_logs set data=new.data,
      save_target=jsonb_build_object('id',new.id,'revision',new.revision,'title',new.title),
      updated_at=new.updated_at
    where user_id=new.user_id and live_record and save_target->>'id'=new.id::text;
  end if;
  return new;
end;
$$;
create trigger sync_live_workspace_record after update on public.saved_work_logs
  for each row execute function public.sync_live_workspace_record();

-- Names belong to the whole subject task; subject labels remain in globalConfig.
grant update(title) on public.subject_projects to authenticated;
create policy subject_projects_update_own on public.subject_projects for update to authenticated
  using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create function public.rename_live_subject_project(p_log_id uuid,p_title text) returns void
language plpgsql security invoker set search_path='' as $$
declare group_id uuid; item public.saved_work_logs;
begin
  select project_id into group_id from public.subject_project_saved_logs
    where saved_log_id=p_log_id and user_id=auth.uid();
  if group_id is null then return; end if;
  update public.subject_projects set title=btrim(p_title) where id=group_id and user_id=auth.uid() and title<>btrim(p_title);
  for item in select s.* from public.saved_work_logs s
    join public.subject_project_saved_logs l on l.saved_log_id=s.id and l.user_id=s.user_id
    where l.project_id=group_id and s.user_id=auth.uid() and s.archived_at is null and s.title<>btrim(p_title)
    order by s.id for update of s
  loop
    perform public.update_saved_work_log(item.id,item.revision,p_title,item.data);
  end loop;
end;
$$;

-- Match the existing subject-save merge: preserve saved-only students/undo fields.
create function public.merge_live_subject_data(p_saved jsonb,p_draft jsonb) returns jsonb
language sql immutable set search_path='' as $$
  select p_saved || p_draft || jsonb_build_object(
    'globalConfig',coalesce(p_saved->'globalConfig','{}') || coalesce(p_draft->'globalConfig','{}'),
    'students',students,'studentCount',jsonb_array_length(students))
  from (select coalesce(jsonb_agg(coalesce(old.value,'{}'::jsonb) || coalesce(new.value,'{}'::jsonb)
    order by coalesce(new.value->>'id',old.value->>'id')::integer),'[]'::jsonb) as students
    from jsonb_array_elements(p_saved->'students') old
    full join jsonb_array_elements(p_draft->'students') new on old.value->>'id'=new.value->>'id') merged;
$$;

create function public.save_live_workspace(
  p_id uuid,p_category text,p_title text,p_data jsonb,p_scope_key text,
  p_scope_label text,p_project_id uuid,p_expected_target jsonb,p_start_new boolean default false
) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  owner_id uuid := auth.uid(); draft public.work_logs; saved public.saved_work_logs;
  target jsonb; source_id uuid; group_id uuid; result jsonb; payload jsonb:=p_data;
begin
  if owner_id is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if p_category not in ('behavior','subject','creative') then raise exception 'INVALID_WORK_LOG' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text,0));
  select * into draft from public.work_logs where user_id=owner_id and category::text=p_category and scope_key=p_scope_key for update;
  if p_category='subject' and not p_start_new then
    select * into saved from public.saved_work_logs where id=p_id and user_id=owner_id and category='subject';
    if found then payload:=public.merge_live_subject_data(saved.data,p_data); end if;
  end if;
  if draft.id is not null and draft.save_target is distinct from p_expected_target then
    -- A committed response may be lost. Never apply an older payload again.
    select * into saved from public.saved_work_logs where id::text=draft.save_target->>'id' and user_id=owner_id
      and id=p_id and category=p_category and source_scope_key=p_scope_key and archived_at is null
      and data=payload and title=btrim(p_title) and revision::text=draft.save_target->>'revision';
    if not found then raise exception 'WORK_LOG_CONFLICT' using errcode='P0001'; end if;
    select project_id into group_id from public.subject_project_saved_logs where saved_log_id=saved.id and user_id=owner_id;
    return to_jsonb(saved) || jsonb_build_object('project',
      (select jsonb_build_object('id',id,'title',title) from public.subject_projects where id=group_id and user_id=owner_id));
  end if;
  if draft.id is null and p_expected_target is not null then raise exception 'WORK_LOG_NOT_FOUND' using errcode='P0002'; end if;
  target := draft.save_target;
  source_id := case when p_category='subject' then coalesce(draft.subject_project_id,p_project_id) end;
  if p_start_new then
    target := jsonb_build_object('detached',p_id);
    if p_category='subject' then
      source_id := p_id;
      insert into public.subject_projects(id,user_id,title) values(source_id,owner_id,btrim(p_title));
    end if;
  end if;
  if target ? 'id' then
    if target->>'id'<>p_id::text then raise exception 'WORK_LOG_CONFLICT' using errcode='P0001'; end if;
    select * into saved from public.saved_work_logs where id=p_id and user_id=owner_id;
    if not found then raise exception 'WORK_LOG_NOT_FOUND' using errcode='P0002'; end if;
    if saved.archived_at is not null then raise exception 'WORK_LOG_ARCHIVED' using errcode='55000'; end if;
    if saved.revision::text<>target->>'revision' then raise exception 'WORK_LOG_CONFLICT' using errcode='P0001'; end if;
  end if;
  insert into public.work_logs(user_id,category,scope_key,scope_label,data,schema_version,subject_project_id,save_target,live_record)
    values(owner_id,p_category::public.workspace_category,p_scope_key,p_scope_label,payload,2,source_id,target,true)
    on conflict(user_id,category,scope_key) do update set data=excluded.data,scope_label=excluded.scope_label,
      subject_project_id=excluded.subject_project_id,save_target=excluded.save_target,live_record=true,updated_at=now();
  if p_category='subject' then
    result := public.save_subject_workspace(p_id,p_category,p_title,payload,p_scope_key,(target->>'revision')::integer,target);
    group_id := (result#>>'{project,id}')::uuid;
    -- All tabs now point at the same task, including manually-created subjects.
    update public.work_logs set subject_project_id=group_id where user_id=owner_id and category='subject'
      and subject_project_id is not distinct from source_id;
    perform public.rename_live_subject_project(p_id,p_title);
  else
    result := public.save_workspace_work_log(p_id,p_category,p_title,payload,p_scope_key,(target->>'revision')::integer,target);
  end if;
  -- New records do not run the update trigger, so initialize their cursor data.
  update public.work_logs d set live_record=true,data=s.data,save_target=jsonb_build_object('id',s.id,'revision',s.revision,'title',s.title)
    from public.saved_work_logs s where d.user_id=owner_id and s.user_id=owner_id and d.save_target->>'id'=s.id::text
      and (p_category<>'subject' and s.id=p_id or p_category='subject' and d.subject_project_id=group_id);
  select * into saved from public.saved_work_logs where id=p_id and user_id=owner_id;
  return result || to_jsonb(saved) || jsonb_build_object('project',
    (select jsonb_build_object('id',id,'title',title) from public.subject_projects where id=group_id and user_id=owner_id));
end;
$$;

create function public.update_live_work_log(p_id uuid,p_revision integer,p_title text,p_data jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare result jsonb; group_id uuid;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text,0));
  result := public.update_saved_work_log(p_id,p_revision,p_title,p_data);
  perform public.rename_live_subject_project(p_id,p_title);
  select project_id into group_id from public.subject_project_saved_logs where saved_log_id=p_id and user_id=auth.uid();
  return result || jsonb_build_object('project',
    (select jsonb_build_object('id',id,'title',title) from public.subject_projects where id=group_id and user_id=auth.uid()));
end;
$$;

create function public.import_live_subject_project(p_id uuid,p_title text,p_drafts jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare draft public.work_logs; saved public.saved_work_logs; group_id uuid;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text,0));
  -- Retrying an import must not re-create its tabs after they joined the live task.
  select * into draft from public.work_logs where user_id=auth.uid() and category='subject' and scope_key=p_drafts->0->>'scope_key';
  if draft.save_target ? 'id' then
    select p.id into group_id from public.subject_projects p where p.id=draft.subject_project_id and p.user_id=auth.uid() and p.source_project_id=p_id;
    if group_id is not null then
      select * into saved from public.saved_work_logs where id::text=draft.save_target->>'id' and user_id=auth.uid();
      return to_jsonb(saved) || jsonb_build_object('project',(select jsonb_build_object('id',id,'title',title) from public.subject_projects where id=group_id and user_id=auth.uid()),
        'saved_subject_count',(select count(*) from public.subject_project_saved_logs where project_id=group_id and user_id=auth.uid()));
    end if;
  end if;
  perform public.import_subject_plan_project(p_id,p_title,p_drafts);
  select * into draft from public.work_logs where user_id=auth.uid() and category='subject' and scope_key=p_drafts->0->>'scope_key';
  return public.save_live_workspace(coalesce((draft.save_target->>'id')::uuid,gen_random_uuid()),'subject',p_title,draft.data,
    draft.scope_key,draft.scope_label,draft.subject_project_id,draft.save_target,false);
end;
$$;
revoke all on function public.merge_live_subject_data(jsonb,jsonb),public.sync_live_workspace_record(),public.rename_live_subject_project(uuid,text),
  public.save_live_workspace(uuid,text,text,jsonb,text,text,uuid,jsonb,boolean),
  public.update_live_work_log(uuid,integer,text,jsonb),public.import_live_subject_project(uuid,text,jsonb) from public,anon;
grant execute on function public.merge_live_subject_data(jsonb,jsonb),public.rename_live_subject_project(uuid,text),
  public.save_live_workspace(uuid,text,text,jsonb,text,text,uuid,jsonb,boolean),
  public.update_live_work_log(uuid,integer,text,jsonb),public.import_live_subject_project(uuid,text,jsonb) to authenticated;
notify pgrst,'reload schema';

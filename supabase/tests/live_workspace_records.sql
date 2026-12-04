-- Execute inside BEGIN/ROLLBACK with migrations applied. Synthetic accounts only.
insert into auth.users(id,email) values
('20000000-0000-4000-8000-000000000091','live-records@example.invalid'),
('20000000-0000-4000-8000-000000000092','live-other@example.invalid');
set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000091',true);
do $test$
declare
  owner_id uuid:=auth.uid(); area text; first_id uuid; second_id uuid;
  item jsonb; retry jsonb; marker jsonb; prior jsonb; group_id uuid;
  source_id uuid:=gen_random_uuid(); math_id uuid:=gen_random_uuid(); korean_id uuid:=gen_random_uuid();
  payload jsonb:='{"students":[{"id":1,"aiResult":"기록 원문","officerRole":"회장","officerPeriod":"3월~7월","polishHistory":[{"before":"윤문 전"}],"subjectOverlapHistory":[{"before":"겹침 전"}]}],"studentCount":1,"globalConfig":{"subjectName":"수학","assessments":[{"id":"a"}]}}';
  changed jsonb:=jsonb_set(payload,'{students,0,aiResult}','"자동 저장된 수정"');
begin
  foreach area in array array['behavior','creative'] loop
    first_id:=gen_random_uuid(); second_id:=gen_random_uuid();
    item:=public.save_live_workspace(first_id,area,'새 작업',payload,'default',null,null,null);
    assert item->>'id'=first_id::text and (item->>'revision')::int=1, 'new task registered';
    retry:=public.save_live_workspace(first_id,area,'새 작업',payload,'default',null,null,null);
    assert retry->>'id'=first_id::text and retry->>'revision'=item->>'revision', 'create retry identity';
    select save_target into marker from public.work_logs where user_id=owner_id and category::text=area;
    item:=public.save_live_workspace(first_id,area,'이름 수정',changed,'default',null,null,marker);
    assert item->>'id'=first_id::text and item->>'title'='이름 수정' and item->'data'=changed, 'autosave and rename same id';
    assert public.save_live_workspace(first_id,area,'이름 수정',changed,'default',null,null,marker)->>'revision'=item->>'revision', 'update retry';
    select save_target into marker from public.work_logs where user_id=owner_id and category::text=area;
    item:=public.update_live_work_log(first_id,(item->>'revision')::int,'목록 편집',payload);
    assert (select data from public.work_logs where user_id=owner_id and category::text=area)=payload, 'editor sync to workspace';
    begin
      perform public.save_live_workspace(first_id,area,'오래된 창',changed,'default',null,null,marker);
      raise exception 'stale write accepted';
    exception when sqlstate 'P0001' then if sqlerrm<>'WORK_LOG_CONFLICT' then raise; end if; end;
    assert (select title from public.saved_work_logs where id=first_id)='목록 편집', 'stale write preserved canonical';
    select save_target into marker from public.work_logs where user_id=owner_id and category::text=area;
    item:=public.save_live_workspace(second_id,area,'다음 작업',payload,'default',null,null,marker,true);
    assert item->>'id'=second_id::text and (select count(*) from public.saved_work_logs where user_id=owner_id and category=area)=2, 'new work immediately registered separately';
    assert public.save_live_workspace(second_id,area,'다음 작업',payload,'default',null,null,marker,true)->>'id'=second_id::text, 'new work retry';
    select save_target into marker from public.work_logs where user_id=owner_id and category::text=area;
    perform public.archive_saved_work_log(second_id,(item->>'revision')::int);
    begin
      perform public.save_live_workspace(second_id,area,'보관 덮어쓰기',changed,'default',null,null,marker);
      raise exception 'archive overwritten';
    exception when sqlstate '55000' then null; end;
  end loop;
  item:=public.save_live_workspace(math_id,'subject','종합의견',payload,'math','수학',null,null);
  group_id:=(item#>>'{project,id}')::uuid;
  item:=public.save_live_workspace(korean_id,'subject','종합의견',payload,'korean','국어',group_id,null);
  assert (item#>>'{project,id}')::uuid=group_id and (item->>'saved_subject_count')::int=2, 'all subjects in same task';
  select save_target into marker from public.work_logs where user_id=owner_id and scope_key='math';
  item:=public.save_live_workspace(math_id,'subject','6학년 종합의견',changed,'math','수학',group_id,marker);
  assert (select title from public.subject_projects where id=group_id)='6학년 종합의견', 'group renamed';
  assert (select title from public.saved_work_logs where id=korean_id)='6학년 종합의견', 'sibling name synced';
  assert (select data from public.saved_work_logs where id=korean_id)=payload, 'other subject content preserved';
  assert (select data from public.work_logs where user_id=owner_id and scope_key='math')=changed, 'canonical autosave same data';
  item:=public.update_live_work_log(math_id,(item->>'revision')::int,'작업기록에서 변경',payload);
  assert (select save_target->>'title' from public.work_logs where user_id=owner_id and scope_key='korean')='작업기록에서 변경', 'editor rename across subject tabs';
  assert (select data#>>'{students,0,officerPeriod}' from public.work_logs where user_id=owner_id and scope_key='math')='3월~7월', 'metadata preserved';
  item:=public.import_live_subject_project(source_id,'평가계획',jsonb_build_array(
    jsonb_build_object('scope_key','import-math','scope_label','수학','data',payload),
    jsonb_build_object('scope_key','import-korean','scope_label','국어','data',payload)));
  assert (item->>'saved_subject_count')::int=2 and (item#>>'{project,id}')::uuid<>group_id, 'import immediately registered all subjects';
  retry:=public.import_live_subject_project(source_id,'평가계획',jsonb_build_array(
    jsonb_build_object('scope_key','import-math','scope_label','수학','data',payload),
    jsonb_build_object('scope_key','import-korean','scope_label','국어','data',payload)));
  assert retry->>'id'=item->>'id' and retry#>>'{project,id}'=item#>>'{project,id}', 'import retry preserves identity';
  select save_target into marker from public.work_logs where user_id=owner_id and scope_key='math';
  select data into prior from public.work_logs where user_id=owner_id and scope_key='math';
  perform public.archive_saved_work_log(korean_id,(select revision from public.saved_work_logs where id=korean_id));
  begin
    perform public.save_live_workspace(math_id,'subject','실패해야 할 저장',changed,'math','수학',group_id,marker);
    raise exception 'archived sibling allowed partial save';
  exception when sqlstate '55000' then null; end;
  assert (select data from public.work_logs where user_id=owner_id and scope_key='math')=prior, 'failed grouped save rolls back cursor too';
  -- Legacy drafts and independent saved records are not destroyed on conversion.
  insert into public.work_logs(user_id,category,scope_key,data) values(owner_id,'subject','legacy',payload);
  first_id:=gen_random_uuid();
  perform public.create_saved_work_log(first_id,'subject','독립 보관 기록',changed,'legacy');
  item:=public.save_live_workspace(gen_random_uuid(),'subject','기존 초안 등록',payload,'legacy','수학',null,null);
  assert (select data from public.saved_work_logs where id=first_id)=changed, 'unlinked history untouched';
  assert item->'data'=payload, 'legacy draft preserved';
  first_id:=(item->>'id')::uuid;
  item:=public.update_live_work_log(first_id,(item->>'revision')::int,'기존 초안 등록',
    jsonb_set(payload,'{students}',(payload->'students') || '[{"id":2,"aiResult":"저장본에만 남은 학생","polishHistory":[{"before":"보존 원문"}]}]'::jsonb));
  select save_target into marker from public.work_logs where user_id=owner_id and scope_key='legacy';
  update public.work_logs set data=payload where user_id=owner_id and scope_key='legacy';
  item:=public.save_live_workspace(first_id,'subject','기존 초안 등록',changed,'legacy','수학',null,marker);
  assert jsonb_array_length(item#>'{data,students}')=2 and item#>>'{data,students,1,polishHistory,0,before}'='보존 원문', 'saved-only students and undo data preserved';
  retry:=public.save_live_workspace(first_id,'subject','기존 초안 등록',changed,'legacy','수학',null,marker);
  assert retry->>'revision'=item->>'revision', 'merged payload retry does not duplicate or conflict';
  first_id:=gen_random_uuid();
  insert into public.work_logs(user_id,category,scope_key,data) values(owner_id,'behavior','legacy-independent',payload);
  perform public.save_workspace_work_log(first_id,'behavior','기존 분리 저장',payload,'legacy-independent',null,null);
  update public.work_logs set data=changed where user_id=owner_id and scope_key='legacy-independent';
  perform public.update_live_work_log(first_id,1,'저장본만 수정',payload);
  assert (select data from public.work_logs where user_id=owner_id and scope_key='legacy-independent')=changed, 'legacy independent edits must not be overwritten by sync';
  select save_target into marker from public.work_logs where user_id=owner_id and scope_key='legacy-independent';
  begin
    perform public.save_live_workspace(first_id,'behavior','이전 작성 내용',changed,'legacy-independent',null,null,marker);
    raise exception 'legacy conflict silently overwrote saved edit';
  exception when sqlstate 'P0001' then if sqlerrm<>'WORK_LOG_CONFLICT' then raise; end if; end;
  perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000092',true);
  begin
    perform public.update_live_work_log(math_id,1,'외부',payload);
    raise exception 'cross-account edit allowed';
  exception when sqlstate 'P0002' then null; end;
  assert not exists(select 1 from public.saved_work_logs where id=math_id), 'RLS hides records';
end;
$test$;
reset role;

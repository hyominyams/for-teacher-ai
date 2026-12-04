-- Run in a rollback transaction after both workspace save migrations.
insert into auth.users(id,email) values
('20000000-0000-4000-8000-000000000081','all-subjects@example.invalid'),
('20000000-0000-4000-8000-000000000082','other-subjects@example.invalid');
set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000081',true);
do $test$
declare
  owner_id uuid := auth.uid();
  math_id uuid := gen_random_uuid();
  korean_id uuid := gen_random_uuid();
  group_id uuid;
  imported_id uuid := gen_random_uuid();
  result jsonb;
  marker jsonb;
  prior jsonb;
  sibling_revision integer;
  payload jsonb := '{"students":[{"id":1,"aiResult":"수학 원문","polishHistory":[{"before":"윤문 원문"}],"subjectOverlapHistory":[{"before":"겹침 원문"}]}],"studentCount":1,"globalConfig":{"subjectName":"수학","assessments":[{"id":"a"}]}}';
  korean jsonb := '{"students":[{"id":1,"aiResult":"국어 원문","subjectData":{"individualNote":"관찰 메모"}},{"id":2,"aiResult":"두 번째 학생"}],"studentCount":2,"globalConfig":{"subjectName":"국어","assessments":[{"id":"b"}]}}';
begin
  insert into public.work_logs(user_id,category,scope_key,scope_label,data) values
    (owner_id,'subject','all-a','수학',payload),(owner_id,'subject','all-b','국어',korean);
  -- Previously separate records must keep their IDs and become one group.
  perform public.save_workspace_work_log(math_id,'subject','수학',payload,'all-a',null,null);
  perform public.save_workspace_work_log(korean_id,'subject','국어',korean,'all-b',null,null);
  select save_target into marker from public.work_logs where user_id=owner_id and scope_key='all-a';
  result := public.save_subject_workspace(math_id,'subject','학기말 전체',payload,'all-a',1,marker);
  assert (result->>'saved_subject_count')::int=2, 'all subjects saved';
  group_id := (result#>>'{project,id}')::uuid;
  assert (select count(*) from public.subject_project_saved_logs l where l.project_id=group_id)=2, 'single group';
  assert (select count(*) from public.saved_work_logs where user_id=owner_id)=2, 'legacy IDs reused';
  assert (select data from public.saved_work_logs where id=korean_id)=korean, 'independent student counts preserved';
  assert public.save_subject_workspace(math_id,'subject','학기말 전체',payload,'all-a',1,marker)=result, 'lost response retry';
  -- New subjects join the same group even when saving from the new tab first.
  insert into public.work_logs(user_id,category,scope_key,scope_label,data) values(owner_id,'subject','all-c','과학',payload);
  result := public.save_subject_workspace(gen_random_uuid(),'subject','과학',payload,'all-c',null,null);
  assert (result->>'saved_subject_count')::int=3 and (result#>>'{project,id}')::uuid=group_id, 'new subject joins group';
  -- Saved-only students/fields must survive updates from an older draft shape.
  update public.work_logs set data=jsonb_set(korean,'{students}',jsonb_build_array(korean#>'{students,0}')) where user_id=owner_id and scope_key='all-b';
  select save_target into marker from public.work_logs where user_id=owner_id and scope_key='all-a';
  result := public.save_subject_workspace(math_id,'subject','학기말',payload,'all-a',(marker->>'revision')::int,marker);
  assert (select data#>>'{students,1,aiResult}' from public.saved_work_logs where id=korean_id)='두 번째 학생', 'saved-only student preserved';
  assert result#>'{data,students,0,polishHistory}'=payload#>'{students,0,polishHistory}', 'undo history preserved';
  -- A separately imported project must be saved in full, but never mixed in.
  perform public.import_subject_plan_project(imported_id,'다른 학급',jsonb_build_array(
    jsonb_build_object('scope_key','import-a','scope_label','수학','data',payload),
    jsonb_build_object('scope_key','import-b','scope_label','국어','data',korean)));
  result := public.save_subject_workspace(gen_random_uuid(),'subject','다른 학급 전체',payload,'import-a',null,null);
  assert (result->>'saved_subject_count')::int=2 and (result#>>'{project,id}')::uuid<>group_id, 'imported project isolation';
  -- Stale sibling revisions roll back the current subject update too.
  select revision into sibling_revision from public.saved_work_logs where id=korean_id;
  perform public.update_saved_work_log(korean_id,sibling_revision,'다른 창 국어',korean);
  select to_jsonb(s) into prior from public.saved_work_logs s where id=math_id;
  select save_target into marker from public.work_logs where user_id=owner_id and scope_key='all-a';
  begin
    perform public.save_subject_workspace(math_id,'subject','실패해야 함',jsonb_set(payload,'{students,0,aiResult}','"수정"'),'all-a',(marker->>'revision')::int,marker);
    raise exception 'Stale sibling accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'WORK_LOG_CONFLICT' then raise; end if;
  end;
  assert (select to_jsonb(s) from public.saved_work_logs s where id=math_id)=prior, 'atomic rollback';
  perform public.archive_saved_work_log(korean_id,sibling_revision+1);
  begin
    perform public.save_subject_workspace(math_id,'subject','보관본 덮어쓰기',payload,'all-a',(marker->>'revision')::int,marker);
    raise exception 'Archived sibling accepted';
  exception when sqlstate '55000' then null;
  end;
  assert (select to_jsonb(s) from public.saved_work_logs s where id=math_id)=prior, 'archive failure rolls back';
  perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000082',true);
  begin
    perform public.save_subject_workspace(math_id,'subject','외부 사용자',payload,'all-a',1,null);
    raise exception 'Cross-account access accepted';
  exception when sqlstate 'P0002' then null;
  end;
  insert into public.work_logs(user_id,category,scope_key,scope_label,data) values
    (auth.uid(),'subject','fresh-a','수학',payload),(auth.uid(),'subject','fresh-b','국어',korean);
  result := public.save_subject_workspace(gen_random_uuid(),'subject','첫 통합 저장',payload,'fresh-a',null,null);
  assert (result->>'saved_subject_count')::int=2, 'first save includes manually created subjects';
  assert (select count(*) from public.saved_work_logs where user_id=auth.uid())=2, 'first save creates all subjects';
  -- New work uses a new source project, preserving the old saved group.
  imported_id := gen_random_uuid();
  insert into public.subject_projects(id,user_id,title) values(imported_id,auth.uid(),'새 작업');
  update public.work_logs set subject_project_id=imported_id, save_target=jsonb_build_object('detached',gen_random_uuid())
    where user_id=auth.uid() and scope_key='fresh-a';
  select save_target into marker from public.work_logs where user_id=auth.uid() and scope_key='fresh-a';
  prior := result;
  result := public.save_subject_workspace(gen_random_uuid(),'subject','새 작업 저장',payload,'fresh-a',null,marker);
  assert (result->>'saved_subject_count')::int=1 and result#>>'{project,id}'<>prior#>>'{project,id}', 'new task stays detached';
  assert (select count(*) from public.saved_work_logs where user_id=auth.uid())=3, 'new task preserves previous saved records';
end;
$test$;
reset role;

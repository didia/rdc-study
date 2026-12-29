begin;
create extension if not exists pgtap with schema extensions;
select plan(115);

-- ---------------------------------------------------------------------------
-- 1. The exact list of what an assistant can reach. If this test fails, a migration opened something: check that it is
--    wanted, then update the list and documentation/ai-access.md.
-- ---------------------------------------------------------------------------
select is(
  (select string_agg(t || ':' || p, ' ' order by t, p) from (
     select distinct table_name as t, privilege_type as p from information_schema.column_privileges
      where grantee in ('ai_assistant', 'PUBLIC') and table_schema = 'public') x),
  'ai_proposals:SELECT clients:SELECT job_runs:SELECT lost_reasons:SELECT message_templates:SELECT payments:SELECT '
  'request_events:INSERT request_events:SELECT request_paid:SELECT request_statuses:SELECT service_prices:SELECT '
  'service_requests:SELECT service_requests:UPDATE staff_profiles:SELECT', 'tables open to assistants');
select is(
  (select string_agg(p.proname, ' ' order by p.proname) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prorettype <> 'trigger'::regtype and has_function_privilege('ai_assistant', p.oid, 'execute')),
  'ai_can ai_client_duplicates ai_contact ai_grant_id ai_propose ai_request_version ai_staff_id ai_tick_step ai_waiting ai_withdraw fn_conversion_by fn_funnel fn_loss_analysis '
  'fn_outstanding fn_revenue_by fn_speed reached_status', 'functions open to assistants');
select is(
  (select string_agg(column_name, ' ' order by column_name) from information_schema.column_privileges
    where grantee = 'ai_assistant' and table_name = 'service_requests' and privilege_type = 'UPDATE'),
  'assigned_to delivery_checklist next_follow_up_at status status_reason', 'columns an assistant can change');
select is(
  (select string_agg(table_name || '(' || cols || ')', ' ' order by table_name) from (
     select table_name, string_agg(column_name, ',' order by column_name) as cols from information_schema.column_privileges
      where grantee in ('ai_assistant', 'PUBLIC') and table_schema = 'public' and privilege_type = 'SELECT' group by table_name) x),
  'ai_proposals(created_at,decided_at,expires_at,grant_id,id,kind,reason,request_id,result,status) '
  'clients(anonymised_at,created_at,first_name,id,last_name,origin_country,preferred_channel) '
  'job_runs(finished_at,job,ok,started_at) '
  'lost_reasons(code,is_active,label_fr,sort_order) '
  'message_templates(body_fr,channel,code,id,is_active,label,sort_order,updated_at) '
  'payments(amount_cents,currency,id,kind,method,paid_at,request_id,voided_at) '
  'request_events(actor_id,body,channel,created_at,from_status,id,metadata,request_id,to_status,type,via) '
  'request_paid(currency,net_cents,request_id) '
  'request_statuses(code,is_active,label_fr,sort_order,stage) '
  'service_prices(amount_cents,currency,scope,service_type,updated_at) '
  'service_requests(agreed_currency,agreed_price_cents,assigned_to,client_id,closed_at,delivery_checklist,destination_country,has_dispute,id,last_activity_at,lost_reason,mentor_id,next_follow_up_at,original_message,package_slug,quoted_price_cents,reference,service_type,source,status,status_reason,submitted_at,updated_at) '
  'staff_profiles(active,full_name,id,role)',
  'every readable column, one by one: a new column is closed until someone adds it here');
select is((select count(*)::int from pg_auth_members where member = 'ai_assistant'::regrole), 0, 'the role inherits from nobody');
select is(has_schema_privilege('ai_assistant', 'storage', 'usage') or has_schema_privilege('ai_assistant', 'auth', 'usage'), false, 'no access to files or accounts');
select is(
  (select string_agg(p.proname, ' ' order by p.proname) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'ai\_%' and has_function_privilege('authenticated', p.oid, 'execute')),
  'ai_apply_proposal ai_claim_proposal ai_client_info ai_close_proposal ai_create_code ai_create_token ai_message_addresses ai_refuse_proposal ai_revoke ai_set_access ai_set_switches ai_stale_proposals',
  'ai functions open to staff');
select is(
  (select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'ai\_%' and has_function_privilege('anon', p.oid, 'execute')),
  0, 'no ai function is open to visitors');

-- ---------------------------------------------------------------------------
-- Fixtures (synthetic)
-- ---------------------------------------------------------------------------
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ai-admin@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ai-agent@example.test'),
  ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ai-viewer@example.test');
insert into public.staff_profiles (id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000b1', 'Admin B', 'admin'),
  ('00000000-0000-0000-0000-0000000000b2', 'Agent B', 'agent'),
  ('00000000-0000-0000-0000-0000000000b3', 'Viewer B', 'viewer');
insert into public.clients (id, first_name, last_name, email, phone, phone_e164) values
  ('00000000-0000-0000-0000-0000000000c1', 'Test', 'Student', 'student-b@example.test', '+243 810 000 001', '+243810000001');
insert into public.service_requests (id, client_id, service_type, source, status, quoted_price_cents) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'assistance', 'manual', 'new', 40000),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c1', 'assistance', 'manual', 'in_progress', 40000);
insert into public.payments (request_id, kind, amount_cents, method, paid_at) values
  ('00000000-0000-0000-0000-0000000000d2', 'deposit', 20000, 'cash_office', now());

-- Only so that the test functions themselves can run as this role (rolled back at the end).
grant usage on schema extensions to ai_assistant;

create function pg_temp.person(uid uuid, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
  set local role authenticated;
end; $$;
create function pg_temp.assistant(uid uuid, g uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'ai_assistant', 'aal', 'aal2', 'ai_grant', g)::text, true);
  set local role ai_assistant;
end; $$;

-- ---------------------------------------------------------------------------
-- 2. Opening the door: closed by default, second factor, role limits
-- ---------------------------------------------------------------------------
update public.ai_settings set enabled = false, actions_enabled = false;
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.ai_create_token('Claude', array['ops.read'], repeat('a', 64))$$, '42501', null, 'closed by default');
reset role;
select pg_temp.person('00000000-0000-0000-0000-0000000000b1', 'aal1');
select throws_ok($$select public.ai_set_switches(true, true)$$, '42501', null, 'opening needs a second factor');
reset role;
select pg_temp.person('00000000-0000-0000-0000-0000000000b2');
select throws_ok($$select public.ai_set_switches(true, true)$$, '42501', null, 'a staff agent cannot open it');
select throws_ok($$select public.ai_set_access('00000000-0000-0000-0000-0000000000b2', true)$$, '42501', null, 'nor give themselves access');
reset role;
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select lives_ok($$select public.ai_set_switches(true, false)$$, 'an admin opens reading');
select throws_ok($$select public.ai_create_token('Claude', array['ops.read'], repeat('a', 64))$$, '42501', null, 'a person not on the list cannot connect');
select lives_ok($$select public.ai_set_access('00000000-0000-0000-0000-0000000000b1', true), public.ai_set_access('00000000-0000-0000-0000-0000000000b2', true),
  public.ai_set_access('00000000-0000-0000-0000-0000000000b3', true)$$, 'an admin gives access');
reset role;
select is((select count(*)::int from public.ai_access where staff_id = '00000000-0000-0000-0000-0000000000b3'), 0, 'a viewer never gets access');
select pg_temp.person('00000000-0000-0000-0000-0000000000b2');
select throws_ok($$select public.ai_create_token('Claude', array['finance.read'], repeat('b', 64))$$, '42501', null, 'a permission never exceeds the role');
select throws_ok($$insert into public.ai_grants (staff_id, kind, name, permissions) values ('00000000-0000-0000-0000-0000000000b2', 'token', 'x y', array['finance.read'])$$, '42501', null, 'no direct write on connections');
select throws_ok($$select * from public.ai_tokens$$, '42501', null, 'token hashes are not readable by staff');
reset role;
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select lives_ok($$select public.ai_create_token('Claude Code', array['ops.read','ops.act','ops.propose','contacts.read'], repeat('a', 64))$$, 'an admin connects an assistant');
reset role;
select set_config('t.g', (select id::text from public.ai_grants where name = 'Claude Code' and staff_id = '00000000-0000-0000-0000-0000000000b1'), true);

select is(public.ai_authenticate(repeat('a', 64)) -> 'permissions', '["ops.read", "ops.propose", "contacts.read"]'::jsonb, 'a token gives its permissions; actions are switched off');
select is(public.ai_authenticate(repeat('f', 64)), null, 'an unknown token gives nothing');

-- ---------------------------------------------------------------------------
-- 3. Reading
-- ---------------------------------------------------------------------------
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select is((select count(*)::int from public.service_requests where client_id = '00000000-0000-0000-0000-0000000000c1'), 2, 'reads requests');
select throws_ok($$select email from public.clients$$, '42501', null, 'cannot read an email');
select throws_ok($$select phone_e164 from public.clients$$, '42501', null, 'cannot read a phone number');
select throws_ok($$select form_answers from public.service_requests$$, '42501', null, 'cannot read the form answers (they repeat the phone)');
select is((select count(*)::int from public.payments), 0, 'no payment without finance.read');
select is((select count(*)::int from public.request_events where type = 'payment'), 0, 'nor through the history');
select is((select phone_e164 from public.ai_contact('00000000-0000-0000-0000-0000000000d1')), '+243810000001', 'contacts.read reveals one client');
select throws_ok($$select * from public.app_settings$$, '42501', null, 'settings are closed');
select throws_ok($$select * from public.audit_events$$, '42501', null, 'the audit log is closed');
select throws_ok($$select * from public.request_documents$$, '42501', null, 'documents are closed');
select throws_ok($$select * from public.ai_grants$$, '42501', null, 'connections are closed');
select throws_ok($$select * from storage.objects$$, '42501', null, 'files are closed');
select throws_ok($$select * from auth.users$$, '42501', null, 'accounts are closed');

-- ---------------------------------------------------------------------------
-- 4. Attacks
-- ---------------------------------------------------------------------------
select throws_ok($$select public.fn_client_export('00000000-0000-0000-0000-0000000000c1')$$, '42501', null, 'cannot export a client');
select throws_ok($$select public.anonymise_client('00000000-0000-0000-0000-0000000000c1')$$, '42501', null, 'cannot anonymise');
select throws_ok($$select public.merge_clients('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c1')$$, '42501', null, 'cannot merge');
select throws_ok($$select public.set_agreed_price('00000000-0000-0000-0000-0000000000d1', 1, 'USD', 'attack')$$, '42501', null, 'cannot set a price');
select throws_ok($$insert into public.payments (request_id, kind, amount_cents, method, paid_at) values ('00000000-0000-0000-0000-0000000000d1', 'full', 1, 'other', now())$$, '42501', null, 'cannot record a payment');
select throws_ok($$update public.staff_profiles set role = 'admin'$$, '42501', null, 'cannot change a role');
select throws_ok($$select public.ai_set_switches(true, true)$$, '42501', null, 'cannot open its own actions');
select throws_ok($$select public.ai_claim_proposal(gen_random_uuid())$$, '42501', null, 'cannot approve');
select throws_ok($$select public.ai_create_token('x y', array['ops.act'], repeat('c', 64))$$, '42501', null, 'cannot create another connection');
update public.service_requests set next_follow_up_at = now() where id = '00000000-0000-0000-0000-0000000000d1';
reset role;
select is((select next_follow_up_at from public.service_requests where id = '00000000-0000-0000-0000-0000000000d1'), null, 'no action while actions are switched off');

-- ---------------------------------------------------------------------------
-- 5. Direct actions
-- ---------------------------------------------------------------------------
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select public.ai_set_switches(true, true);
reset role;
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select lives_ok($$update public.service_requests set status = 'contacted' where id = '00000000-0000-0000-0000-0000000000d1'$$, 'moves between open statuses');
select throws_ok($$update public.service_requests set status = 'lost_failed' where id = '00000000-0000-0000-0000-0000000000d1'$$, '42501', null, 'cannot close');
select throws_ok($$update public.service_requests set status = 'deposit_paid' where id = '00000000-0000-0000-0000-0000000000d1'$$, '42501', null, 'cannot mark as paid');
select throws_ok($$update public.service_requests set status = 'new' where id = '00000000-0000-0000-0000-0000000000d2'$$, '42501', null, 'cannot reopen a won request');
select throws_ok($$update public.service_requests set assigned_to = '00000000-0000-0000-0000-0000000000b3' where id = '00000000-0000-0000-0000-0000000000d1'$$, '42501', null, 'cannot assign to a viewer');
select throws_ok($$insert into public.request_events (request_id, type, body, actor_id) values ('00000000-0000-0000-0000-0000000000d1', 'payment', 'x', '00000000-0000-0000-0000-0000000000b1')$$, '42501', null, 'cannot write a false payment in the history');
select throws_ok($$insert into public.request_events (request_id, type, body, actor_id) values ('00000000-0000-0000-0000-0000000000d1', 'note', 'x', '00000000-0000-0000-0000-0000000000b2')$$, '42501', null, 'cannot write in the name of someone else');
select lives_ok($$insert into public.request_events (request_id, type, body, actor_id) values ('00000000-0000-0000-0000-0000000000d1', 'note', 'by assistant', '00000000-0000-0000-0000-0000000000b1')$$, 'adds a note');
select set_config('t.p', public.ai_propose('message', '{"channel":"whatsapp","body":"Bonjour"}', 'no answer', '00000000-0000-0000-0000-0000000000d1', public.ai_request_version('00000000-0000-0000-0000-0000000000d1'))::text, true);
reset role;
select is((select string_agg(distinct via, ',') from public.request_events where request_id = '00000000-0000-0000-0000-0000000000d1' and type in ('note', 'status_change')),
  'Claude Code', 'history says it came from the assistant, for its notes and its status changes');

-- ---------------------------------------------------------------------------
-- 6. Approval: another person's session, once, only if nothing changed
-- ---------------------------------------------------------------------------
select pg_temp.person('00000000-0000-0000-0000-0000000000b2');
select is(public.ai_claim_proposal(current_setting('t.p')::uuid) ->> 'error', 'missing', 'someone else''s proposal is not visible to a staff agent');
reset role;
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select is(public.ai_claim_proposal(current_setting('t.p')::uuid, 'Bonjour Test') -> 'payload' ->> 'body', 'Bonjour Test', 'the person approves the message, as corrected');
select is(public.ai_claim_proposal(current_setting('t.p')::uuid) ->> 'error', 'decided', 'a second click does nothing');
reset role;
update public.ai_proposals set decided_at = now() - interval '3 days' where id = current_setting('t.p')::uuid;
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select throws_like($$select public.ai_propose('message', '{"channel":"whatsapp","body":"Again"}', 'twice', '00000000-0000-0000-0000-0000000000d1', public.ai_request_version('00000000-0000-0000-0000-0000000000d1'))$$, 'Already waiting%', 'a message taken but never confirmed still blocks a second one');
reset role;
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select is(public.ai_close_proposal(current_setting('t.p')::uuid, true, 'sent'), true, 'the person says it was sent');
select is(public.ai_close_proposal(current_setting('t.p')::uuid, true, 'sent'), false, 'once');
reset role;
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select set_config('t.p2', public.ai_propose('close', '{"status":"lost_failed"}', 'no answer', '00000000-0000-0000-0000-0000000000d1', public.ai_request_version('00000000-0000-0000-0000-0000000000d1'))::text, true);
reset role;
update public.ai_proposals set target_version = 'older' where id = current_setting('t.p2')::uuid;
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.ai_claim_proposal(current_setting('t.p2')::uuid)$$, '42501', null, 'what the database applies cannot be taken without being applied');
select is(public.ai_apply_proposal(current_setting('t.p2')::uuid) ->> 'error', 'changed', 'void when the request changed since');
reset role;

-- ---------------------------------------------------------------------------
-- 6b. What the second review found (2026-12-29)
-- ---------------------------------------------------------------------------
insert into public.ai_access (staff_id) values ('00000000-0000-0000-0000-0000000000b2') on conflict do nothing;
-- pgTAP runs in one transaction, where now() never moves: give the rows a past they can leave.
alter table public.clients disable trigger clients_set_updated_at;
insert into public.clients (id, first_name, last_name, updated_at) values
  ('00000000-0000-0000-0000-0000000000ca', 'Same', 'Name', now() - interval '1 day'), ('00000000-0000-0000-0000-0000000000cb', 'Same', 'Person', now() - interval '1 day');
insert into public.message_templates (code, label, channel, body_fr, is_active, updated_at) values ('review_test', 'Before', 'whatsapp', 'Bonjour', true, now() - interval '1 day');

select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select throws_ok($$select public.ai_propose('close', '{}', 'stale read', '00000000-0000-0000-0000-0000000000d1', 'older')$$, 'P0001', 'Target changed', 'refused when the assistant read an older version');
select set_config('t.pay', public.ai_propose('payment', '{"kind":"deposit","amount_cents":5000,"currency":"USD","method":"cash_office","paid_at":"2026-12-01"}', 'cash received', '00000000-0000-0000-0000-0000000000d1', public.ai_request_version('00000000-0000-0000-0000-0000000000d1'))::text, true);
select set_config('t.merge', public.ai_propose('client_merge', '{"keep":"00000000-0000-0000-0000-0000000000CA","drop":"00000000-0000-0000-0000-0000000000CB","drop_name":"forged"}', 'same person')::text, true);
select set_config('t.tpl', public.ai_propose('template', '{"code":"review_test","label":"After","channel":"whatsapp","body":"Bonjour à vous"}', 'clearer')::text, true);
select throws_ok($$select public.ai_propose('client_merge', '{"keep":"00000000-0000-0000-0000-0000000000cb","drop":"00000000-0000-0000-0000-0000000000ca"}', 'other way round')$$, 'P0001', null, 'one waiting merge per pair, in any order');
select throws_ok($$select public.ai_propose('content', '{"path":"data/x.md"}', 'no right')$$, '42501', null, 'content needs its own permission');
reset role;
select is((select payload ->> 'keep_name' || ', ' || (payload ->> 'drop_name') from public.ai_proposals where id = current_setting('t.merge')::uuid), 'Same Name, Same Person', 'the database writes the names, whatever the case of the identifier');

-- H1: the same cash payment recorded by hand before the approval.
insert into public.payments (request_id, kind, amount_cents, method, paid_at) values ('00000000-0000-0000-0000-0000000000d1', 'deposit', 5000, 'cash_office', now());
update public.clients set last_name = 'Someone else', updated_at = now() where id = '00000000-0000-0000-0000-0000000000cb';
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.ai_stale_proposals()), 2, 'the page shows both as out of date');
select is(public.ai_apply_proposal(current_setting('t.pay')::uuid) ->> 'error', 'changed', 'a payment recorded meanwhile voids the proposal');
select is(public.ai_apply_proposal(current_setting('t.merge')::uuid) ->> 'error', 'changed', 'a client edited meanwhile voids the merge');
reset role;
select is((select count(*)::int from public.payments where request_id = '00000000-0000-0000-0000-0000000000d1'), 1, 'recorded once');
select is((select count(*)::int from public.clients where id = '00000000-0000-0000-0000-0000000000cb'), 1, 'and nobody was deleted');

-- M7: switched off after the proposal.
update public.message_templates set is_active = false where code = 'review_test';
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select is(public.ai_apply_proposal(current_setting('t.tpl')::uuid) ->> 'error', 'changed', 'a template switched off meanwhile voids the proposal');
reset role;

-- An approval that fails writes nothing and still waits; then it is applied once.
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select set_config('t.bad', public.ai_propose('close', '{"status":"lost_failed","lost_reason":"nope"}', 'bad reason', '00000000-0000-0000-0000-0000000000d1', public.ai_request_version('00000000-0000-0000-0000-0000000000d1'))::text, true);
reset role;
update public.ai_proposals set target_version = 'older' where id = current_setting('t.bad')::uuid;
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select set_config('t.old', current_setting('t.bad'), true);
select set_config('t.bad', public.ai_propose('close', '{"status":"lost_failed","lost_reason":"nope"}', 'read again', '00000000-0000-0000-0000-0000000000d1', public.ai_request_version('00000000-0000-0000-0000-0000000000d1'))::text, true);
select is((select status from public.ai_proposals where id = current_setting('t.old')::uuid), 'void', 'a new proposal replaces an outdated one');
select set_config('t.pay2', public.ai_propose('payment', '{"kind":"balance","amount_cents":700,"currency":"USD","method":"cash_office","paid_at":"2026-12-02"}', 'cash received', '00000000-0000-0000-0000-0000000000d1', public.ai_request_version('00000000-0000-0000-0000-0000000000d1'))::text, true);
reset role;
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.ai_apply_proposal(current_setting('t.bad')::uuid)$$, 'P0001', null, 'an invalid reason is refused');
select is((select status from public.ai_proposals where id = current_setting('t.bad')::uuid), 'pending', 'and the proposal still waits');
select is(public.ai_apply_proposal(current_setting('t.pay2')::uuid) ->> 'kind', 'payment', 'a valid payment is applied');
select is(public.ai_apply_proposal(current_setting('t.pay2')::uuid) ->> 'error', 'decided', 'once');
select is((select status from public.ai_proposals where id = current_setting('t.pay2')::uuid), 'done', 'and closed in the same transaction');
select is((select recorded_by from public.payments where amount_cents = 700), '00000000-0000-0000-0000-0000000000b1'::uuid, 'in the name of the approver');
-- M1, M5
select throws_ok($$select public.ai_create_token('No reading', array['ops.propose'], repeat('d', 64))$$, '42501', null, 'a right is not added in silence');
select public.ai_create_token('Second', array['ops.read', 'ops.propose'], repeat('e', 64));
reset role;
select set_config('t.g2', (select id::text from public.ai_grants where name = 'Second'), true);
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g2')::uuid);
select is((select count(*)::int from public.ai_proposals), 0, 'a connection does not see what another one proposed');
select is(public.ai_withdraw(current_setting('t.bad')::uuid), false, 'nor withdraws it');
select is((select waiting from public.ai_waiting()), 1, 'it only knows how many wait');
select throws_ok($$select payload from public.ai_proposals$$, '42501', null, 'the content of a proposal is closed');
reset role;

-- M2, M3: codes
insert into public.ai_oauth_clients (id, name, redirect_uris) values ('client-review-1', 'App', array['https://app.example/cb']);
insert into public.ai_oauth_codes (hash, client_id, staff_id, redirect_uri, code_challenge, permissions)
  select repeat(x, 64), 'client-review-1', '00000000-0000-0000-0000-0000000000b2', 'https://app.example/cb', 'c', array['ops.read'] from unnest(array['1', '2', '3']) x;
select isnt(public.ai_exchange_code(repeat('1', 64), 'client-review-1', 'https://app.example/cb', 'c', repeat('4', 64), repeat('5', 64)), null, 'a code connects');
select isnt(public.ai_exchange_code(repeat('2', 64), 'client-review-1', 'https://app.example/cb', 'c', repeat('6', 64), repeat('7', 64)), null, 'a second code too');
select is((select count(*)::int from public.ai_grants where client_id = 'client-review-1' and revoked_at is null), 1, 'but only one connection stays alive');
delete from public.ai_access where staff_id = '00000000-0000-0000-0000-0000000000b2';
select is(public.ai_exchange_code(repeat('3', 64), 'client-review-1', 'https://app.example/cb', 'c', repeat('8', 64), repeat('9', 64)), null, 'a code given before access was removed is worth nothing');

-- The re-check (2026-12-29). A payment recorded between the assistant's reading and its proposal:
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select set_config('t.seen', public.ai_request_version('00000000-0000-0000-0000-0000000000d1'), true);
reset role;
insert into public.payments (request_id, kind, amount_cents, method, paid_at) values ('00000000-0000-0000-0000-0000000000d1', 'balance', 900, 'cash_office', now());
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select throws_ok($$select public.ai_propose('payment', '{"kind":"balance","amount_cents":900,"currency":"USD","method":"cash_office","paid_at":"2026-12-02"}', 'cash', '00000000-0000-0000-0000-0000000000d1', current_setting('t.seen'))$$, 'P0001', 'Target changed', 'refused: the payment arrived meanwhile');
-- A request created for the donor after the proposal, and a price created after it.
select set_config('t.merge2', public.ai_propose('client_merge', '{"keep":"00000000-0000-0000-0000-0000000000ca","drop":"00000000-0000-0000-0000-0000000000cb"}', 'same person')::text, true);
select set_config('t.price', public.ai_propose('price', '{"service":"assistance","scope":"pkg:test/race","amount_cents":100,"note":"new price"}', 'new')::text, true);
reset role;
insert into public.service_requests (client_id, service_type, source) values ('00000000-0000-0000-0000-0000000000cb', 'assistance', 'manual');
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select is(public.ai_apply_proposal(current_setting('t.merge2')::uuid) ->> 'error', 'changed', 'a request created meanwhile voids the merge');
select is(public.ai_apply_proposal(current_setting('t.price')::uuid) ->> 'kind', 'price', 'a new price is created');
reset role;
select is((select amount_cents from public.service_prices where scope = 'pkg:test/race'), 100, 'as proposed');
-- Another connection of the same person learns that one waits, not which one.
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select public.ai_propose('template', '{"code":"review_test","label":"After","channel":"whatsapp","body":"Bonjour encore"}', 'clearer');
reset role;
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g2')::uuid);
select throws_ok($$select public.ai_propose('template', '{"code":"review_test","label":"After","channel":"whatsapp","body":"Bonjour encore"}', 'clearer')$$, 'P0001', 'Already waiting: elsewhere', 'the identifier stays with its connection');
reset role;
select is(public.ai_mentions_client(array[]::text[], array['0810000001']), true, 'a local number is recognised');
select is(public.ai_mentions_client(array[]::text[], array['2430810000001']), true, 'and one with its (0)');
alter table public.clients enable trigger clients_set_updated_at;

-- The third review (2026-12-29). The number checked is the one the application finds: a year may follow it.
select is(public.ai_mentions_client(array[]::text[], array['2438100000012027']), true, 'a number followed by a year');
select is(public.ai_mentions_client(array[]::text[], array['202720282029']), false, 'years are not a number');
-- Its own client and request, so that nothing above matters.
insert into public.clients (id, first_name, last_name, email, phone, phone_e164, address) values
  ('00000000-0000-0000-0000-0000000000cc', 'Third', 'Review', 'third@example.test', '+243 820 000 003', '+243820000003', 'Avenue 1');
insert into public.service_requests (id, client_id, service_type, source, status, quoted_price_cents) values
  ('00000000-0000-0000-0000-0000000000dc', '00000000-0000-0000-0000-0000000000cc', 'assistance', 'manual', 'contacted', 40000);
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select set_config('t.m1', public.ai_propose('message', '{"channel":"whatsapp","body":"Bonjour"}', 'test', '00000000-0000-0000-0000-0000000000dc', public.ai_request_version('00000000-0000-0000-0000-0000000000dc'))::text, true);
select set_config('t.c1', public.ai_propose('document', '{"type":"contract"}', 'test', '00000000-0000-0000-0000-0000000000dc', public.ai_request_version('00000000-0000-0000-0000-0000000000dc'))::text, true);
select throws_like($$select public.ai_propose('document', '{"type":"contract"}', 'test', '00000000-0000-0000-0000-0000000000dc', public.ai_request_version('00000000-0000-0000-0000-0000000000dc'))$$, 'Already waiting%', 'one waiting contract per request');
reset role;
-- A note changes the request, not who receives the message nor what the contract says.
update public.service_requests set destination_country = 'Canada' where id = '00000000-0000-0000-0000-0000000000dc';
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.ai_stale_proposals() s where s in (current_setting('t.m1')::uuid, current_setting('t.c1')::uuid)), 0, 'both still hold');
select is(public.ai_claim_proposal(current_setting('t.c1')::uuid) #>> '{inputs,client,address}', 'Avenue 1', 'the claim returns what the contract is made from');
select is(public.ai_claim_proposal(current_setting('t.m1')::uuid) ->> 'kind', 'message', 'the message is taken');
select is((select address from public.ai_message_addresses(array[current_setting('t.m1')::uuid])), '+243820000003', 'its address is given to the person who took it');
reset role;
select pg_temp.person('00000000-0000-0000-0000-0000000000b2');
select is((select count(*)::int from public.ai_message_addresses(array[current_setting('t.m1')::uuid])), 0, 'and to nobody else');
reset role;
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select throws_like($$select public.ai_propose('document', '{"type":"contract"}', 'test', '00000000-0000-0000-0000-0000000000dc', public.ai_request_version('00000000-0000-0000-0000-0000000000dc'))$$, 'Already waiting%', 'nor a second contract while the first is being made');
reset role;
update public.clients set phone_e164 = '+243820000004' where id = '00000000-0000-0000-0000-0000000000cc';
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.ai_message_addresses(array[current_setting('t.m1')::uuid])), 0, 'a new number after the approval: no address, so no link');
select public.ai_close_proposal(current_setting('t.m1')::uuid, false, 'not sent');
select public.ai_close_proposal(current_setting('t.c1')::uuid, true, 'made');
reset role;
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select set_config('t.m2', public.ai_propose('message', '{"channel":"email","body":"Bonjour"}', 'test', '00000000-0000-0000-0000-0000000000dc', public.ai_request_version('00000000-0000-0000-0000-0000000000dc'))::text, true);
select set_config('t.c2', public.ai_propose('document', '{"type":"contract"}', 'test', '00000000-0000-0000-0000-0000000000dc', public.ai_request_version('00000000-0000-0000-0000-0000000000dc'))::text, true);
reset role;
update public.clients set email = 'other@example.test', address = 'Avenue 2' where id = '00000000-0000-0000-0000-0000000000cc';
select pg_temp.person('00000000-0000-0000-0000-0000000000b1');
select is(public.ai_claim_proposal(current_setting('t.m2')::uuid) ->> 'error', 'changed', 'another address before the approval voids the message');
select is(public.ai_claim_proposal(current_setting('t.c2')::uuid) ->> 'error', 'changed', 'and the contract');
reset role;
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select set_config('t.m3', public.ai_propose('message', '{"channel":"email","body":"Bonjour"}', 'test', '00000000-0000-0000-0000-0000000000dc', public.ai_request_version('00000000-0000-0000-0000-0000000000dc'))::text, true);
reset role;
select public.anonymise_client('00000000-0000-0000-0000-0000000000cc', 'request');
select is((select count(*)::int from public.ai_proposals where request_id = '00000000-0000-0000-0000-0000000000dc'), 0, 'an anonymised client leaves no proposal');
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select throws_like($$select public.ai_propose('message', '{"channel":"email","body":"Bonjour"}', 'test', '00000000-0000-0000-0000-0000000000dc', public.ai_request_version('00000000-0000-0000-0000-0000000000dc'))$$, 'Target not found', 'and receives no new one');
reset role;
select throws_ok($$insert into public.request_documents (request_id, kind, storage_path, file_name) values ('00000000-0000-0000-0000-0000000000dc', 'contract', 'request/00000000-0000-0000-0000-0000000000dc/late.pdf', 'late.pdf')$$, 'P0001', 'This client was anonymised', 'a contract that was being made does not bring the name back');
select pg_temp.person('00000000-0000-0000-0000-0000000000b3');
select throws_ok($$insert into public.request_documents (request_id, kind, storage_path, file_name, uploaded_by) values ('00000000-0000-0000-0000-0000000000dc', 'contract', 'request/00000000-0000-0000-0000-0000000000dc/x.pdf', 'x.pdf', '00000000-0000-0000-0000-0000000000b3')$$, '42501', null, 'someone who may not add a document does not learn why');
reset role;

-- ---------------------------------------------------------------------------
-- 7. Limits and cutting access
-- ---------------------------------------------------------------------------
select public.ai_begin(current_setting('t.g')::uuid, 'get_contact', 'contacts.read', 1);
select is(public.ai_begin(current_setting('t.g')::uuid, 'get_contact', 'contacts.read', 1) ->> 'error', 'limit', 'the daily limit holds');
select pg_temp.person('00000000-0000-0000-0000-0000000000b1', 'aal1');
select is(public.ai_revoke(current_setting('t.g')::uuid), true, 'cutting a connection needs no second factor');
reset role;
select is(public.ai_authenticate(repeat('a', 64)), null, 'the token is dead');
select pg_temp.assistant('00000000-0000-0000-0000-0000000000b1', current_setting('t.g')::uuid);
select is((select count(*)::int from public.service_requests), 0, 'and a session already open sees nothing more');
reset role;

select * from finish();
rollback;

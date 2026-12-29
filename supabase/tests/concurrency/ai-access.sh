#!/usr/bin/env bash
# Approving, connecting and cutting access while someone else acts at the same moment. pgTAP runs in a single session,
# hence this script. Needs the local stack (`supabase start`). Usage: npm run db:test:concurrency
set -euo pipefail

DB_CONTAINER="${DB_CONTAINER:-supabase_db_$(sed -n 's/^project_id *= *"\(.*\)"/\1/p' "$(dirname "$0")/../../config.toml")}"
U=00000000-0000-0000-0000-00000000aa01 R=00000000-0000-0000-0000-00000000aa02 C=00000000-0000-0000-0000-00000000aa03
G=00000000-0000-0000-0000-00000000aa04 C2=00000000-0000-0000-0000-00000000aa05
# The clients anonymised below, exactly.
GONE=$(printf "'00000000-0000-0000-0000-0000000ab00%s'," 1 2 3 4 5 6 7 8); GONE=${GONE%,}
LOG=$(mktemp)
# Any SQL error stops the session: its text goes to the log, and its last line to the answer, so that a check names the
# refusal it expects. A syntax error or a missing right can then not pass for one.
q() { docker exec -i "$DB_CONTAINER" psql -U postgres -qAt -v ON_ERROR_STOP=1 "$@" 2>>"$LOG"; }
answer() {
  local out; if out=$(docker exec -i "$DB_CONTAINER" psql -U postgres -qAt -v ON_ERROR_STOP=1 2>&1); then tail -1 <<<"$out"; return; fi
  echo "$out" >>"$LOG"; grep -m1 -o 'ERROR: .*' <<<"$out" | sed 's/^ERROR:  *//'
}
# One call in its own session, as the staff member or as their assistant. Prints the result, or the error.
session() { printf "select set_config('request.jwt.claims','{\"sub\":\"$U\",\"role\":\"$1\",\"aal\":\"aal2\"$2}',false) \\g /dev/null\nset role $1; %s" "$3" | answer; }
person() { session authenticated '' "$1"; }
assistant() { session ai_assistant ",\"ai_grant\":\"$G\"" "$1"; }
apply() { person "select public.ai_apply_proposal('$1') - array['payload', 'reason', 'inputs', 'request_id'];"; }
FAILED=0
check() { if [ "$2" = "$3" ]; then echo "ok - $1"; else echo "FAIL - $1: '$2' instead of '$3'" >&2; FAILED=1; fi; }
# Waits for every background command, and fails if one did.
all_done() { local p; for p in $(jobs -p); do wait "$p" || { echo "FAIL - a background command failed" >&2; cat "$LOG" >&2; FAILED=1; }; done; }

SWITCHES=$(q -c "select enabled || ',' || actions_enabled from public.ai_settings")
cleanup() {
  q >/dev/null <<SQL || true
set session_replication_role = replica;
delete from public.ai_proposals where staff_id = '$U'; delete from public.ai_oauth_codes where staff_id = '$U';
delete from public.ai_tokens where grant_id in (select id from public.ai_grants where staff_id = '$U');
delete from public.ai_grants where staff_id = '$U'; delete from public.ai_access where staff_id = '$U';
delete from public.ai_oauth_clients where id = 'race-client-1'; delete from public.audit_events where actor_id = '$U';
delete from public.payments where request_id = '$R'; delete from public.request_events where request_id in (select id from public.service_requests where client_id in ('$C', '$C2') or client_id in ($GONE));
delete from public.request_documents where request_id in (select id from public.service_requests where client_id in ($GONE)); delete from public.storage_delete_queue where path like 'request/00000000-0000-0000-0000-0000000ac007/%';
delete from public.service_requests where client_id in ('$C', '$C2') or client_id in ($GONE); delete from public.clients where id in ('$C', '$C2') or id in ($GONE);
delete from public.audit_events where metadata->>'client_id' in ($GONE);
delete from public.service_prices where scope = 'pkg:race/test'; delete from public.staff_profiles where id = '$U'; delete from auth.users where id = '$U';
update public.ai_settings set enabled = ${SWITCHES%,*}, actions_enabled = ${SWITCHES#*,};
SQL
  rm -f "$LOG"
}
trap cleanup EXIT

q >/dev/null <<SQL
insert into auth.users (id, instance_id, aud, role, email) values ('$U', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'race-ai@example.test');
insert into public.staff_profiles (id, full_name, role) values ('$U', 'Race Admin', 'admin');
insert into public.clients (id, first_name, last_name) values ('$C', 'Race', 'Client'), ('$C2', 'Race', 'Donor');
insert into public.service_requests (id, client_id, service_type, source, status, quoted_price_cents) values ('$R', '$C', 'assistance', 'manual', 'contacted', 40000);
update public.ai_settings set enabled = true; insert into public.ai_access (staff_id) values ('$U');
insert into public.ai_grants (id, staff_id, kind, name, permissions) values ('$G', '$U', 'token', 'Race', array['ops.read', 'ops.propose']);
insert into public.ai_oauth_clients (id, name, redirect_uris) values ('race-client-1', 'Race App', array['https://race.example/cb']);
SQL

on_request() { assistant "select public.ai_propose('$1', '$2', 'race', '$R', public.ai_request_version('$R'));"; }
PAYMENT='{"kind":"deposit","amount_cents":5000,"currency":"USD","method":"cash_office","paid_at":"2026-12-01"}'
payments() { q -c "select count(*) from public.payments where request_id = '$R'"; }
# Holds a transaction open for half a second after the statement.
slowly() { q -c "begin; $1; select pg_sleep(0.5); commit;" >/dev/null; }

ID=$(on_request payment "$PAYMENT")
slowly "insert into public.payments (request_id, kind, amount_cents, method, paid_at) values ('$R', 'deposit', 5000, 'cash_office', now())" & sleep 0.2
OUT=$(apply "$ID"); all_done
check 'a payment recorded by hand during the approval is not recorded twice' "$OUT $(payments)" '{"error": "changed"} 1'

SEEN=$(assistant "select public.ai_request_version('$R');")
slowly "insert into public.payments (request_id, kind, amount_cents, method, paid_at) values ('$R', 'balance', 700, 'cash_office', now())" & sleep 0.2
OUT=$(assistant "select public.ai_propose('payment', '$PAYMENT', 'race', '$R', '$SEEN');")
all_done
check 'nor during the proposal' "$OUT" 'Target changed'

q -c "delete from public.payments where request_id = '$R'"; ID=$(on_request payment "$PAYMENT")
OUT=$(for _ in 1 2 3 4; do apply "$ID" & done; wait)
check 'four approvals at once record one payment' "$(sort <<<"$OUT" | uniq -c | xargs) $(payments)" '3 {error: decided} 1 {kind: payment} 1'

ID=$(on_request close '{"status":"lost_failed","lost_reason":"other"}')
slowly "update public.service_requests set destination_country = 'Canada' where id = '$R'" & sleep 0.2
OUT=$(apply "$ID"); all_done
check 'an edit made during the approval wins' "$OUT $(q -c "select status from public.service_requests where id = '$R'")" '{"error": "changed"} contacted'

ID=$(on_request message '{"channel":"whatsapp","body":"Bonjour"}')
TAKEN=$(for _ in 1 2 3; do person "select coalesce(c ->> 'error', c ->> 'kind') from public.ai_claim_proposal('$ID') c;" & done; wait)
check 'one person takes a message' "$(sort <<<"$TAKEN" | uniq -c | xargs)" '2 decided 1 message'

ID=$(assistant "select public.ai_propose('price', '{\"service\":\"assistance\",\"scope\":\"pkg:race/test\",\"amount_cents\":100,\"note\":\"race\"}', 'race');")
slowly "insert into public.service_prices (service_type, scope, amount_cents) values ('assistance', 'pkg:race/test', 999)" & sleep 0.2
OUT=$(apply "$ID"); all_done
check 'a price created during the approval is not overwritten' "$OUT $(q -c "select amount_cents from public.service_prices where scope = 'pkg:race/test'")" 'Target changed 999'

ID=$(assistant "select public.ai_propose('client_merge', '{\"keep\":\"$C\",\"drop\":\"$C2\"}', 'race');")
slowly "insert into public.service_requests (client_id, service_type, source) values ('$C2', 'assistance', 'manual')" & sleep 0.2
OUT=$(apply "$ID"); all_done
check 'a request created for the donor during the approval stops the merge' "$OUT $(q -c "select count(*) from public.clients where id = '$C2'")" '{"error": "changed"} 1'

code() { q -c "insert into public.ai_oauth_codes (hash, client_id, staff_id, redirect_uri, code_challenge, permissions) values (md5('$1') || md5('$1'), 'race-client-1', '$U', 'https://race.example/cb', 'c', array['ops.read'])"; }
exchange() { q -c "select public.ai_exchange_code(md5('$1') || md5('$1'), 'race-client-1', 'https://race.example/cb', 'c', md5('a$1') || md5('a'), md5('r$1') || md5('r'))" >/dev/null; }
alive() { q -c "select count(*) from public.ai_grants where staff_id = '$U' and kind = '$1' and revoked_at is null"; }
code one; code two; exchange one & exchange two & all_done
check 'two connections of one application at once leave one' "$(alive oauth)" 1

# Anonymising while a proposal is approved and another one is written: neither blocks the other, and nothing remains.
LEFT=0
for i in 1 2 3 4 5; do
  X=00000000-0000-0000-0000-0000000ab00$i Y=00000000-0000-0000-0000-0000000ac00$i
  q -c "insert into public.clients (id, first_name, last_name) values ('$X', 'Race', 'Anonyme'); insert into public.service_requests (id, client_id, service_type, source, status) values ('$Y', '$X', 'assistance', 'manual', 'contacted')"
  ID=$(assistant "select public.ai_propose('close', '{\"status\":\"lost_failed\",\"lost_reason\":\"other\"}', 'race', '$Y', public.ai_request_version('$Y'));")
  slowly "select public.anonymise_client('$X', 'request')" &
  { [ $((i % 2)) = 0 ] || sleep 0.2; apply "$ID" >/dev/null; } &
  { [ $((i % 2)) = 1 ] || sleep 0.2; assistant "select public.ai_propose('message', '{\"channel\":\"whatsapp\",\"body\":\"Bonjour\"}', 'race', '$Y', public.ai_request_version('$Y'));" >/dev/null; } &
  all_done
  LEFT=$((LEFT + $(q -c "select count(*) from public.ai_proposals where request_id = '$Y'") + $(q -c "select count(*) from public.clients where id = '$X' and anonymised_at is null")))
done
check 'nothing remains of an anonymised client' "$LEFT" 0

# A PDF made while the client is anonymised is refused, or removed with the others.
X=00000000-0000-0000-0000-0000000ab006 Y=00000000-0000-0000-0000-0000000ac006
q -c "insert into public.clients (id, first_name, last_name) values ('$X', 'Race', 'Anonyme'); insert into public.service_requests (id, client_id, service_type, source) values ('$Y', '$X', 'assistance', 'manual')"
slowly "select public.anonymise_client('$X', 'request')" & sleep 0.2
OUT=$(person "insert into public.request_documents (request_id, kind, storage_path, file_name, uploaded_by) values ('$Y', 'contract', 'request/$Y/race.pdf', 'race.pdf', '$U');"); all_done
check 'no document for a client being anonymised' "$OUT" 'This client was anonymised'

# Three at once: a merge moves the request while a document is registered, then the kept client is anonymised.
X=00000000-0000-0000-0000-0000000ab007 X2=00000000-0000-0000-0000-0000000ab008 Y=00000000-0000-0000-0000-0000000ac007
q -c "insert into public.clients (id, first_name, last_name) values ('$X', 'Race', 'Kept'), ('$X2', 'Race', 'Dropped'); insert into public.service_requests (id, client_id, service_type, source) values ('$Y', '$X2', 'assistance', 'manual')"
{ person "begin; select public.merge_clients('$X', '$X2'); select pg_sleep(0.6); commit;" >/dev/null; } & sleep 0.2
slowly "insert into public.request_documents (request_id, kind, storage_path, file_name) values ('$Y', 'contract', 'request/$Y/race.pdf', 'race.pdf')" & sleep 0.7
q -c "select public.anonymise_client('$X', 'request')" >/dev/null; all_done
check 'nor for a client merged meanwhile' "$(q -c "select (select count(*) from public.request_documents where request_id = '$Y') || ' ' || (select count(*) from public.storage_delete_queue where path = 'request/$Y/race.pdf') || ' ' || (select client_id = '$X' from public.service_requests where id = '$Y')")" '0 1 true'

# Everything against everything, several times: whatever wins, nothing deadlocks and nothing survives a removal.
LEFT=0
for i in 1 2 3 4 5; do
  q -c "insert into public.ai_access (staff_id) values ('$U') on conflict do nothing; update public.ai_grants set revoked_at = null where id = '$G'"
  ID=$(on_request agreed_price '{"amount_cents":100,"currency":"USD","note":"race"}')
  q -c "update public.service_requests set destination_country = 'Pays $i' where id = '$R'"
  on_request agreed_price '{"amount_cents":200,"currency":"USD","note":"race"}' >/dev/null &
  person "select public.ai_apply_proposal('$ID');" >/dev/null & all_done
  code "loop$i"
  exchange "loop$i" &
  person "select public.ai_create_token('Race token', array['ops.read'], md5('t$i') || md5('t'));" >/dev/null &
  person "select public.ai_create_code(md5('n$i') || md5('n'), 'race-client-1', 'https://race.example/cb', 'c', array['ops.read']);" >/dev/null &
  person "select public.ai_set_access('$U', false);" >/dev/null &
  all_done
  LEFT=$((LEFT + $(alive oauth) + $(alive token) + $(q -c "select count(*) from public.ai_oauth_codes where staff_id = '$U' and used_at is null")))
  q -c "delete from public.ai_proposals where staff_id = '$U'"
done
check 'nothing survives a removal of access' "$LEFT" 0
# Every other error of this file, deadlocks included, is a failure.
check 'only expected refusals' "$(grep 'ERROR' "$LOG" | grep -Ev 'ERROR:  (Target changed|Target not found|Not allowed|This client was anonymised|AI access is not open for this person|Already waiting: .*)$' | sort | uniq -c || true)" ''
exit $FAILED

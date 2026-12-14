const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const kanban = fs.readFileSync(path.join(root, "kanban.js"), "utf8");
const migration = fs.readFileSync(path.join(root, "supabase/migrations/20261214160000_security_hardening.sql"), "utf8");
const grantsMigration = fs.readFileSync(path.join(root, "supabase/migrations/20261214170000_minimize_api_role_table_grants.sql"), "utf8");

assert.match(kanban, /stage_no:stageNo/, "Kanban comments must record the active stage");
assert.match(kanban, /Number\(x\.stage_no\)===Number\(w\.current_stage_no\)/,
  "The UI must only consider approval comments for the active stage");
assert.match(kanban, /rpc\(["']create_order_with_spks["']/,
  "Order creation must use the atomic server RPC");
assert.doesNotMatch(kanban, /from\(["']orders["']\)\.insert/,
  "The browser must not insert Orders directly");
assert.doesNotMatch(kanban, /from\(["']order_spks["']\)\.insert/,
  "The browser must not create Order/SPK links directly");

assert.match(migration, /c\.stage_no = v_current/,
  "Approval evidence must be scoped to the active workflow stage");
assert.match(migration, /v_approval_body[\s\S]*!~\* '\^APPROVED/,
  "The database must validate the latest active-stage APPROVED comment");
assert.match(migration, /create or replace function private\.stamp_kanban_comment_stage/,
  "The database must stamp and validate comment stage numbers");
assert.match(migration, /create or replace function private\.create_order_with_spks/,
  "Order creation must be atomic and server-side");
assert.match(migration, /order_number_counters/,
  "Order numbers must be allocated with a server-side counter");
assert.match(migration, /drop policy if exists "workspace members can create workflow activity logs"/,
  "Direct activity-log forgery must be disabled");
assert.match(migration, /revoke truncate on all tables in schema public from anon, authenticated/i,
  "TRUNCATE must be revoked from API roles");
assert.match(migration, /alter default privileges for role postgres in schema public[\s\S]*revoke execute on functions from public, anon, authenticated/i,
  "Future public functions must not be executable by default");
assert.match(migration, /security invoker[\s\S]*private\.create_order_with_spks/i,
  "The exposed Order RPC must be an invoker wrapper around private server logic");

assert.match(grantsMigration, /revoke all on all tables in schema public from public, anon, authenticated/i,
  "Broad API table grants must be cleared before least-privilege grants are reapplied");
assert.match(grantsMigration, /revoke all on all tables in schema private from public, anon, authenticated/i,
  "Private backup and counter tables must not be directly accessible to browser roles");
assert.match(grantsMigration, /grant select, insert on public\.kanban_card_comments to authenticated/i,
  "Kanban comments must be append-only from the browser");
assert.match(grantsMigration, /grant select on[\s\S]*public\.orders[\s\S]*public\.workspaces[\s\S]*to authenticated/i,
  "Order and workflow state must be read-only through the Data API");
assert.match(grantsMigration, /v_bad_rls[\s\S]*v_bad_anon[\s\S]*public\.orders/i,
  "The least-privilege migration must fail closed when RLS or anonymous access checks fail");

console.log("Kanban security regression checks passed.");

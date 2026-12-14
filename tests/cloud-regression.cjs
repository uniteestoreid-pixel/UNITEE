const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'cloud.js'), 'utf8');
const handlers = new Map();
const elements = new Map();
const storage = new Map();
const membershipReads = [];
let startNewCalls = 0;
let currentUserId = 'user-a';
let initialSession = null;
let authListener;
let membershipFailuresRemaining = 1;
let membershipRequestAttempts = 0;
const mockSizeRows = Array.from({ length: 1105 }, (_, index) => ({
  spk_id: 'spk-shared-1',
  category: `test-category-${Math.floor(index / 10)}`,
  size_label: `test-size-${index}`,
  quantity: index % 3 === 0 ? 2 : 0
}));
const sizeRangeCalls = [];
let members = {
  'user-a': [{ workspace_id: 'workspace-a', role: 'admin', status: 'active', workspaces: { id: 'workspace-a', name: 'UNITEE' } }],
  'user-b': []
};

function makeClassList() {
  const values = new Set();
  return {
    add(...names) { names.forEach(name => values.add(name)); },
    remove(...names) { names.forEach(name => values.delete(name)); },
    toggle(name, force) {
      const shouldAdd = force === undefined ? !values.has(name) : Boolean(force);
      if (shouldAdd) values.add(name); else values.delete(name);
      return shouldAdd;
    },
    contains(name) { return values.has(name); }
  };
}

function element(id) {
  if (elements.has(id)) return elements.get(id);
  const value = {
    id, value: '', textContent: '', innerHTML: '', disabled: false, hidden: false,
    children: [], classList: makeClassList(),
    addEventListener(event, callback) { handlers.set(`${id}:${event}`, callback); },
    replaceChildren(...children) { this.children = children; }, append(...children) { this.children.push(...children); },
    setAttribute(name, value) { this[name] = value; }, removeAttribute(name) { delete this[name]; },
    appendChild(child) { this.children.push(child); }, scrollIntoView() {}
  };
  elements.set(id, value);
  return value;
}

const document = {
  readyState: 'complete',
  body: { classList: makeClassList() },
  querySelector(selector) { return element(selector.replace(/^#/, '')); },
  querySelectorAll() { return []; },
  createTextNode(text) { return { textContent: text }; },
  createElement(tag) { return element(`created-${tag}-${Math.random()}`); }
};

class Query {
  constructor(table) { this.table = table; this.filters = []; this.selected = ''; }
  select(columns) { this.selected = columns; return this; }
  eq(column, value) { this.filters.push(['eq', column, value]); return this; }
  is(column, value) { this.filters.push(['is', column, value]); return this; }
  order() { return this; }
  range(from, to) {
    this.rangeFrom = from;
    this.rangeTo = to;
    if (this.table === 'spk_sizes') sizeRangeCalls.push([from, to]);
    return this;
  }
  in(column, value) { this.filters.push(['in', column, value]); return this; }
  then(resolve, reject) {
    return Promise.resolve().then(() => {
      const userFilter = this.filters.find(item => item[0] === 'eq' && item[1] === 'user_id');
      if (this.table === 'workspace_members' && userFilter) {
        membershipRequestAttempts++;
        if (membershipFailuresRemaining > 0) {
          membershipFailuresRemaining--;
          return resolve({ data: null, error: { code: 'PGRST003', status: 504, message: 'Timed out acquiring connection from connection pool.' } });
        }
      }
      return resolve({ data: this.result(), error: null });
    }, reject);
  }
  result() {
    if (this.table === 'workspace_members') {
      const userFilter = this.filters.find(item => item[0] === 'eq' && item[1] === 'user_id');
      const workspaceFilter = this.filters.find(item => item[0] === 'eq' && item[1] === 'workspace_id');
      if (userFilter) {
        membershipReads.push(userFilter[2]);
        return members[userFilter[2]] || [];
      }
      if (workspaceFilter) return Object.values(members).flat().filter(item => item.workspace_id === workspaceFilter[2]);
      return [];
    }
    if (this.table === 'spk_records') {
      const workspaceFilter = this.filters.find(item => item[0] === 'eq' && item[1] === 'workspace_id');
      const allowed = (members[currentUserId] || []).some(item => item.workspace_id === workspaceFilter?.[2]);
      return allowed && workspaceFilter?.[2] === 'workspace-a' ? [{
        id: 'spk-shared-1', workspace_id: 'workspace-a', spk_no: 'SPK-20261031-001', version: 1,
        customer: 'Customer', order_name: 'Order', order_date: null, deadline: null,
        model_kerah: 'V Neck', material: 'Cotton', colour: 'Navy', quantity: 1, notes: '',
        ap_designer: '', ap_cs: '', ap_customer: '', ap_production: '', selected_logo_id: null,
        selected_logo_label: '', selected_logo_storage_path: null, design_storage_path: null,
        design_file_size: 0, design_mime_type: 'image/jpeg', created_at: '2026-10-31T00:00:00Z',
        updated_at: '2026-10-31T00:00:00Z', deleted_at: null
      }] : [];
    }
    if (this.table === 'spk_sizes') {
      const idFilter = this.filters.find(item => item[0] === 'in' && item[1] === 'spk_id');
      const rows = mockSizeRows.filter(row => !idFilter || idFilter[2].includes(row.spk_id));
      const from = Number.isInteger(this.rangeFrom) ? this.rangeFrom : 0;
      const to = Number.isInteger(this.rangeTo) ? this.rangeTo : from + 999;
      return rows.slice(from, to + 1);
    }
    if (this.table === 'company_logos' || this.table === 'spk_approvals' || this.table === 'spk_design_files') return [];
    return [];
  }
}

const auth = {
  async getSession() { return { data: { session: initialSession }, error: null }; },
  onAuthStateChange(callback) { authListener = callback; },
  async signOut() { return { error: null }; }
};
const client = {
  auth,
  from(table) { return new Query(table); },
  async rpc(name) {
    if (name === 'next_spk_number') return { data: 'SPK-20261031-002', error: null };
    return { data: null, error: null };
  },
  storage: { from() { return { async createSignedUrl() { return { data: { signedUrl: 'https://signed.example.test/file' }, error: null }; } }; } }
};
const window = {
  SPK_CONFIG: { supabaseUrl: 'https://example.supabase.co', supabaseAnonKey: 'publishable-test-key' },
  supabase: { createClient() { return client; } },
  addEventListener() {},
  scrollTo() {},
  dispatchEvent() {},
  SpkApp: {
    startNew() { startNewCalls++; },
    async restoreDraft() {},
    refreshUI() {}
  }
};
const localStorage = {
  getItem(key) { return storage.has(key) ? storage.get(key) : null; },
  setItem(key, value) { storage.set(key, String(value)); },
  removeItem(key) { storage.delete(key); }
};
const context = { window, document, localStorage, console, setTimeout, clearTimeout, CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } }, crypto: { randomUUID: () => 'test-id' }, confirm: () => true };

async function waitFor(predicate, message) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.fail(message);
}

(async () => {
  // Mirror the initial hidden classes present in index.html before cloud.js updates the UI.
  ['workspaceRetryPanel', 'workspaceSetup', 'workspaceControls'].forEach(id => element(id).classList.add('hidden'));
  vm.runInNewContext(source, context, { filename: 'cloud.js' });
  await waitFor(() => element('cloudStatus').textContent.includes('Login diperlukan'),
    'An initial unauthenticated session must finish cloud startup and show the login-required message');
  assert.equal(element('authForm').classList.contains('hidden'), false,
    'The login form must remain visible when no session exists');
  assert.equal(element('workspaceSetup').classList.contains('hidden'), true,
    'An unauthenticated visitor must not see the create-workspace form');
  assert.equal(element('workspaceControls').classList.contains('hidden'), true,
    'An unauthenticated visitor must not see workspace controls');

  // Sign in after startup and continue testing the existing member/retry flows.
  initialSession = { user: { id: 'user-a', email: 'a@example.test' } };
  authListener('SIGNED_IN', initialSession);
  await waitFor(() => !element('workspaceRetryPanel').classList.contains('hidden'),
    'A failed membership request must show the retry panel rather than the create-workspace form');
  assert.equal(element('workspaceSetup').classList.contains('hidden'), true,
    'A connection timeout must never expose the create-workspace form as if membership were empty');
  assert.equal(element('workspaceControls').classList.contains('hidden'), true,
    'Workspace controls remain hidden until membership is successfully verified');
  assert.equal(element('cloudStatus').textContent.includes('Jangan buat workspace baru'), true,
    'A PostgREST pool timeout must explain that the existing workspace must not be recreated');
  await handlers.get('retryMembershipBtn:click')();
  await waitFor(() => window.SpkCloud?.getWorkspaceId() === 'workspace-a',
    'Manual membership retry should activate the existing workspace');
  assert.equal(membershipRequestAttempts, 2,
    'The first transient pool timeout should be followed by exactly one explicit manual retry');
  assert.equal(element('workspaceRetryPanel').classList.contains('hidden'), true,
    'The retry panel should disappear after the workspace loads successfully');
  assert.equal(element('workspaceSetup').classList.contains('hidden'), true,
    'Existing workspace membership must keep the create-workspace form hidden');
  const initiallyLoadedRecords = JSON.parse(storage.get('spk_generator_data_v3'));
  assert.equal(initiallyLoadedRecords.length, 1, 'Initial member should see the workspace SPK');
  assert.equal(initiallyLoadedRecords[0].sizes.length, 1105,
    'Workspace loading must retrieve every size row even when the result exceeds the API page limit');
  assert.deepEqual(sizeRangeCalls.slice(0, 3), [[0, 499], [500, 999], [1000, 1499]],
    'SPK size rows must be fetched in stable 500-row pages');
  assert.equal(element('cloudPanel').classList.contains('hidden'), true,
    'The workspace account panel should collapse after the SPK workspace loads');
  assert.equal(element('accountMenuBtn').classList.contains('hidden'), false,
    'An active workspace should keep a compact account menu available');
  assert.equal(element('accountMenuBtn').textContent, 'Akun / Login',
    'The compact account menu should make account and login controls easy to find');
  assert.match(element('accountMenuBtn').title, /UNITEE · admin/,
    'The compact account menu tooltip should identify the active workspace and role');
  await handlers.get('accountMenuBtn:click')();
  assert.equal(element('cloudPanel').classList.contains('hidden'), false,
    'The compact account menu should reopen workspace controls');
  await handlers.get('accountMenuBtn:click')();
  assert.equal(element('cloudPanel').classList.contains('hidden'), true,
    'The compact account menu should collapse workspace controls again');

  const readsBeforeRefresh = membershipReads.length;
  const resetsBeforeRefresh = startNewCalls;
  authListener('TOKEN_REFRESHED', { user: { id: 'user-a', email: 'a@example.test' } });
  await new Promise(resolve => setTimeout(resolve, 15));
  assert.equal(membershipReads.length, readsBeforeRefresh, 'Token refresh must not re-fetch workspace memberships');
  assert.equal(startNewCalls, resetsBeforeRefresh, 'Token refresh must not reset the active SPK form');

  currentUserId = 'user-b';
  authListener('SIGNED_IN', { user: { id: 'user-b', email: 'b@example.test' } });
  await waitFor(() => element('cloudStatus').textContent.includes('belum menjadi anggota'), 'Uninvited account should receive a clear workspace membership message');
  assert.ok(startNewCalls > resetsBeforeRefresh, 'Account switches must clear the previous account form immediately');
  assert.equal(window.SpkCloud.getWorkspaceId(), null, 'An account without membership must not keep the previous workspace active');
  assert.deepEqual(JSON.parse(storage.get('spk_generator_data_v3')), [], 'A different account must not keep seeing the previous account cache');

  members['user-b'] = [{ workspace_id: 'workspace-a', role: 'member', status: 'active', workspaces: { id: 'workspace-a', name: 'UNITEE' } }];
  await handlers.get('refreshWorkspaceBtn:click')();
  await waitFor(() => window.SpkCloud.getWorkspaceId() === 'workspace-a' && JSON.parse(storage.get('spk_generator_data_v3')).length === 1,
    'Refreshing memberships should open the newly shared workspace and load its SPK');
  assert.ok(membershipReads.includes('user-b'), 'Membership refresh should query the currently signed-in account');
  console.log('Cloud regression checks passed: token refresh preserves the form, account switches clear prior cache, and refreshed workspace membership reveals shared SPKs.');
})().catch(error => { console.error(error); process.exitCode = 1; });


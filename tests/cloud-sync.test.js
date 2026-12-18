const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "..", "cloud-sync.js"), "utf8");

function element() {
  const classes = new Set();
  return {
    textContent: "", hidden: false, disabled: false, value: "", dataset: {},
    listeners: {}, attributes: {},
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      toggle(name, force) {
        const enabled = force === undefined ? !classes.has(name) : !!force;
        if (enabled) classes.add(name); else classes.delete(name);
        return enabled;
      },
      contains(name) { return classes.has(name); }
    },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, callback) { this.listeners[name] = callback; },
    focus() {}, showModal() {}, close() {}
  };
}

async function createFixture({ reads, updateResult, accountCache = null }) {
  const elements = new Map();
  const storage = new Map();
  const toasts = [];
  const readsQueue = reads.slice();
  let confirmCalls = 0;
  if (accountCache) storage.set("pipeline-account-cache-v1:user-1", JSON.stringify(accountCache));

  const localStorage = {
    getItem(key) { return storage.has(key) ? storage.get(key) : null; },
    setItem(key, value) { storage.set(key, String(value)); },
    removeItem(key) { storage.delete(key); }
  };
  const auth = {
    onAuthStateChange() {},
    async getSession() { return { data: { session: { user: { id: "user-1", email: "qa@example.invalid" } } }, error: null }; },
    async signOut() { return { error: null }; }
  };
  const client = {
    auth,
    from() {
      let operation = "read";
      const builder = {
        select() { return this; },
        eq() { return this; },
        update() { operation = "update"; return this; },
        insert() { operation = "insert"; return this; },
        maybeSingle() { return Promise.resolve(operation === "update" ? updateResult : (readsQueue.shift() || { data: null, error: null })); },
        single() { return Promise.resolve(updateResult); }
      };
      return builder;
    }
  };
  const window = {
    fetch: async () => { throw new Error("Unexpected direct fetch in mocked Supabase client"); },
    supabase: { createClient: () => client },
    location: { href: "http://localhost:8080/" },
    confirm() { confirmCalls++; return true; },
    addEventListener() {}
  };
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, element());
      return elements.get(selector);
    }
  };
  const timers = [];
  const context = vm.createContext({
    window, document, localStorage,
    navigator: { onLine: true },
    URL, JSON, Date, Set, Map, Promise, AbortController,
    setTimeout(callback, delay) { const id = timers.length + 1; timers.push({ id, callback, delay }); return id; },
    clearTimeout() {}
  });
  vm.runInContext(source, context, { filename: "cloud-sync.js" });

  const workspace = { apps: [], theme: "system" };
  const adapter = {
    setWorkspace(value) { workspace.apps = value.apps; workspace.theme = value.theme; },
    getWorkspace() { return workspace; },
    renderAll() {},
    toast(message) { toasts.push(message); },
    loadState() { return { apps: [], theme: "system" }; },
    saveState() {},
    normalizeApplication(value) { return value; },
    newId() { return "generated-id"; },
    generateHistory() { return { id: "history-id" }; }
  };
  await window.PipelineCloud.init(adapter);
  return {
    api: window.PipelineCloud, adapter, workspace, storage, elements, toasts,
    get confirmCalls() { return confirmCalls; }
  };
}

const initialRemote = {
  data: { workspace: { apps: [], theme: "system" }, revision: 1, updated_at: "2026-01-01T00:00:00Z" },
  error: null
};
const localApp = { id: "local-1", company: "Local Co", role: "Engineer" };
const remoteApp = { id: "remote-1", company: "Remote Co", role: "Designer" };

async function startLocalWrite(fixture) {
  fixture.workspace.apps = [localApp];
  fixture.workspace.theme = "dark";
  fixture.api.workspaceChanged();
  return fixture.api.syncNow();
}

test("failed conflict-snapshot read stays retryable and does not create a false conflict", async () => {
  const fixture = await createFixture({
    reads: [initialRemote, { data: null, error: { message: "Failed to fetch" } }],
    updateResult: { data: null, error: null }
  });
  await startLocalWrite(fixture);
  assert.equal(fixture.api.canEdit(), true);
  assert.match(fixture.elements.get("#sync-summary").textContent, /could not be confirmed/i);
  assert.equal(fixture.elements.get("#retry-cloud-sync").hidden, false);
  assert.match(fixture.storage.get("pipeline-account-cache-v1:user-1"), /Local Co/);
  assert.equal(fixture.toasts.some((message) => /changed elsewhere/i.test(message)), false);
});

test("a confirmed different remote revision is a conflict and leaves local data untouched", async () => {
  const fixture = await createFixture({
    reads: [initialRemote, { data: { workspace: { apps: [remoteApp], theme: "system" }, revision: 2 }, error: null }],
    updateResult: { data: null, error: null }
  });
  await startLocalWrite(fixture);
  assert.equal(fixture.api.canEdit(), false);
  assert.match(fixture.elements.get("#sync-summary").textContent, /changed elsewhere/i);
  assert.equal(fixture.workspace.apps[0].company, "Local Co");
  assert.equal(fixture.elements.get("#download-pending-copy").hidden, false);
});

test("an ambiguous write is reconciled only when the remote row matches the sent payload", async () => {
  const sentWorkspace = { apps: [localApp], theme: "dark" };
  const fixture = await createFixture({
    reads: [initialRemote, { data: { workspace: sentWorkspace, revision: 2 }, error: null }],
    updateResult: { data: null, error: null }
  });
  await startLocalWrite(fixture);
  assert.equal(fixture.api.canEdit(), true);
  assert.equal(fixture.elements.get("#sync-summary").textContent, "Synced to your account");
  assert.equal(fixture.toasts.some((message) => /changed elsewhere/i.test(message)), false);
});

test("a missing cloud row never clears a cached account workspace, including on a re-check", async () => {
  const cachedApp = { id: "cached-1", company: "Cached Co", role: "Analyst" };
  const fixture = await createFixture({
    reads: [{ data: null, error: null }, { data: null, error: null }],
    updateResult: { data: null, error: null },
    accountCache: { version: 1, cloudRevision: 5, pendingCloud: false, theme: "dark", apps: [cachedApp] }
  });
  assert.equal(fixture.workspace.apps[0].company, "Cached Co");
  assert.equal(fixture.api.canEdit(), false);
  assert.match(fixture.elements.get("#sync-summary").textContent, /unavailable/i);
  await fixture.api.reloadCloudVersion();
  assert.equal(fixture.workspace.apps[0].company, "Cached Co");
  assert.equal(fixture.confirmCalls, 0);
  const saved = JSON.parse(fixture.storage.get("pipeline-account-cache-v1:user-1"));
  assert.equal(saved.apps[0].company, "Cached Co");
});

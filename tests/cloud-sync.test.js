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

async function createFixture({ reads, updateResult, accountCache = null, userId = "user-1", sharedStorage = null }) {
  const elements = new Map();
  const storage = sharedStorage || new Map();
  const writes = [];
  const toasts = [];
  const readsQueue = reads.slice();
  let confirmCalls = 0;
  if (accountCache) storage.set(`pipeline-account-cache-v1:${userId}`, JSON.stringify(accountCache));

  const localStorage = {
    getItem(key) { return storage.has(key) ? storage.get(key) : null; },
    setItem(key, value) { storage.set(key, String(value)); },
    removeItem(key) { storage.delete(key); }
  };
  const auth = {
    onAuthStateChange() {},
    async getSession() { return { data: { session: { user: { id: userId, email: `${userId}@example.invalid` } } }, error: null }; },
    async signOut() { return { error: null }; }
  };
  const client = {
    auth,
    from() {
      let operation = "read";
      const builder = {
        select() { return this; },
        eq() { return this; },
        update(values) { operation = "update"; writes.push({ operation, values }); return this; },
        insert(values) { operation = "insert"; writes.push({ operation, values }); return this; },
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

  const workspace = { apps: [], theme: "system", resume: { template: "standard", fullName: "", email: "", phone: "", city: "", summary: "", experience: [], education: [], skills: "", certificates: "" } };
  const adapter = {
    setWorkspace(value) { workspace.apps = value.apps; workspace.theme = value.theme; workspace.resume = value.resume || workspace.resume; },
    getWorkspace() { return workspace; },
    renderAll() {},
    toast(message) { toasts.push(message); },
    loadState() { return { apps: [], theme: "system", resume: workspace.resume }; },
    saveState() {},
    normalizeApplication(value) { return value; },
    newId() { return "generated-id"; },
    generateHistory() { return { id: "history-id" }; }
  };
  await window.PipelineCloud.init(adapter);
  return {
    api: window.PipelineCloud, adapter, workspace, storage, elements, toasts, writes,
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
  const sentWorkspace = { apps: [localApp], theme: "dark", resume: { template: "standard", fullName: "", email: "", phone: "", city: "", summary: "", experience: [], education: [], skills: "", certificates: "" } };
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
  const cachedResume = { template: "care", fullName: "Private CV", email: "", phone: "", city: "", summary: "", experience: [], education: [], skills: "", certificates: "" };
  const fixture = await createFixture({
    reads: [{ data: null, error: null }, { data: null, error: null }],
    updateResult: { data: null, error: null },
    accountCache: { version: 1, cloudRevision: 5, pendingCloud: false, theme: "dark", apps: [cachedApp], resume: cachedResume }
  });
  assert.equal(fixture.workspace.apps[0].company, "Cached Co");
  assert.equal(fixture.workspace.resume.fullName, "Private CV");
  assert.equal(fixture.api.canEdit(), false);
  assert.match(fixture.elements.get("#sync-summary").textContent, /unavailable/i);
  await fixture.api.reloadCloudVersion();
  assert.equal(fixture.workspace.apps[0].company, "Cached Co");
  assert.equal(fixture.confirmCalls, 0);
  const saved = JSON.parse(fixture.storage.get("pipeline-account-cache-v1:user-1"));
  assert.equal(saved.apps[0].company, "Cached Co");
  assert.equal(saved.resume.fullName, "Private CV");
});

test("resume data survives remote load, account cache, and revision-checked cloud writes", async () => {
  const resume = { template: "tech-admin", fullName: "Avery Example", email: "avery@example.invalid", phone: "555 0100", city: "Bristol", summary: "User supplied profile.", experience: [{ title: "Analyst", company: "Example Ltd", dates: "2022 to 2025", duties: "User supplied duty." }], education: [], skills: "Planning", certificates: "" };
  const fixture = await createFixture({
    reads: [{ data: { workspace: { apps: [], theme: "system", resume }, revision: 4 }, error: null }],
    updateResult: { data: { revision: 5 }, error: null }
  });
  assert.equal(fixture.workspace.resume.fullName, "Avery Example");
  fixture.workspace.resume = resume;
  await startLocalWrite(fixture);
  const sent = fixture.writes.at(-1).values.workspace.resume;
  const cached = JSON.parse(fixture.storage.get("pipeline-account-cache-v1:user-1")).resume;
  assert.equal(JSON.stringify(sent), JSON.stringify(resume));
  assert.equal(JSON.stringify(cached), JSON.stringify(resume));
});

test("old remote workspaces without a resume receive a backward-compatible empty resume", async () => {
  const fixture = await createFixture({ reads: [initialRemote], updateResult: { data: { revision: 2 }, error: null } });
  assert.equal(fixture.workspace.resume.template, "standard");
  assert.equal(fixture.workspace.resume.fullName, "");
  assert.equal(Array.isArray(fixture.workspace.resume.experience), true);
});

test("resume caches are keyed separately for different signed-in accounts", async () => {
  const sharedStorage = new Map();
  const firstResume = { template: "care", fullName: "Account One CV", email: "", phone: "", city: "", summary: "", experience: [], education: [], skills: "", certificates: "" };
  const secondResume = { template: "tech-admin", fullName: "Account Two CV", email: "", phone: "", city: "", summary: "", experience: [], education: [], skills: "", certificates: "" };
  const first = await createFixture({ userId: "user-one", sharedStorage, reads: [{ data: { workspace: { apps: [], theme: "system", resume: firstResume }, revision: 1 }, error: null }], updateResult: { data: { revision: 2 }, error: null } });
  const second = await createFixture({ userId: "user-two", sharedStorage, reads: [{ data: { workspace: { apps: [], theme: "system", resume: secondResume }, revision: 1 }, error: null }], updateResult: { data: { revision: 2 }, error: null } });
  assert.equal(first.workspace.resume.fullName, "Account One CV");
  assert.equal(second.workspace.resume.fullName, "Account Two CV");
  assert.equal(JSON.parse(sharedStorage.get("pipeline-account-cache-v1:user-one")).resume.fullName, "Account One CV");
  assert.equal(JSON.parse(sharedStorage.get("pipeline-account-cache-v1:user-two")).resume.fullName, "Account Two CV");
});

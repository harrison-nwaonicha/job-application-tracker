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
      toggle(name, force) { const enabled = force === undefined ? !classes.has(name) : !!force; if (enabled) classes.add(name); else classes.delete(name); return enabled; },
      contains(name) { return classes.has(name); }
    },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, callback) { this.listeners[name] = callback; },
    focus() {}, showModal() {}, close() {}
  };
}

function emptyResume(template = "standard", fullName = "") {
  return { template, fullName, email: "", phone: "", city: "", headline: "", website: "", summary: "", experience: [], education: [], skills: "", certificates: "", projects: [], achievements: [], sectionOrder: ["summary", "experience", "education", "skills", "certificates", "projects", "achievements"], design: { font: "serif", accent: "#284b63", spacing: "standard", margins: "standard" } };
}
function version(id, name, resume = emptyResume(), updatedAt = "2026-01-01T00:00:00.000Z") {
  return { id, name, createdAt: "2026-01-01T00:00:00.000Z", updatedAt, resume };
}
function normalizeWorkspace(value) {
  const source = value && typeof value === "object" ? value : {};
  let versions = Array.isArray(source.resumeVersions) ? source.resumeVersions.map((item) => ({ ...item, resume: item.resume || emptyResume() })) : [];
  if (!versions.length) {
    const resume = source.resume || emptyResume();
    versions = [version("legacy-cv-1", resume.fullName ? `${resume.fullName} CV` : "My CV", resume)];
  }
  const active = versions.find((item) => item.id === source.activeResumeId) || versions[0];
  return { apps: Array.isArray(source.apps) ? source.apps : [], theme: ["system", "light", "dark"].includes(source.theme) ? source.theme : "system", resume: active.resume, resumeVersions: versions, activeResumeId: active.id };
}

async function createFixture({ reads, updateResult, accountCache = null, userId = "user-1", sharedStorage = null, legacyWorkspace = null }) {
  const elements = new Map();
  const storage = sharedStorage || new Map();
  const writes = [];
  const toasts = [];
  const readsQueue = reads.slice();
  let confirmCalls = 0;
  let idSequence = 0;
  if (accountCache) storage.set(`pipeline-account-cache-v1:${userId}`, JSON.stringify(accountCache));
  if (legacyWorkspace) storage.set("pipeline-workspace-v1", JSON.stringify(legacyWorkspace));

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
  const document = { querySelector(selector) { if (!elements.has(selector)) elements.set(selector, element()); return elements.get(selector); } };
  const timers = [];
  const context = vm.createContext({
    window, document, localStorage, navigator: { onLine: true }, URL, JSON, Date, Set, Map, Promise, AbortController,
    setTimeout(callback, delay) { const id = timers.length + 1; timers.push({ id, callback, delay }); return id; },
    clearTimeout() {}
  });
  vm.runInContext(source, context, { filename: "cloud-sync.js" });

  let workspace = normalizeWorkspace({ apps: [], theme: "system", resume: emptyResume() });
  const adapter = {
    setWorkspace(value) { workspace = normalizeWorkspace(value); },
    getWorkspace() { return workspace; },
    renderAll() {},
    toast(message) { toasts.push(message); },
    loadState() { return legacyWorkspace ? normalizeWorkspace(legacyWorkspace) : normalizeWorkspace({ apps: [], theme: "system", resume: emptyResume() }); },
    saveState() { window.PipelineCloud.workspaceChanged(); return true; },
    normalizeApplication(value) { return { resumeVersionId: "", history: [], ...value }; },
    normalizeWorkspaceRecord: normalizeWorkspace,
    newId() { idSequence++; return `generated-id-${idSequence}`; },
    generateHistory() { return { id: "history-id" }; }
  };
  await window.PipelineCloud.init(adapter);
  return { api: window.PipelineCloud, adapter, get workspace() { return workspace; }, storage, elements, toasts, writes, get confirmCalls() { return confirmCalls; } };
}

const EMPTY = emptyResume();
const baseVersion = version("cv-1", "My CV", EMPTY);
const initialRemote = { data: { workspace: { apps: [], theme: "system", resume: EMPTY, resumeVersions: [baseVersion], activeResumeId: "cv-1" }, revision: 1, updated_at: "2026-01-01T00:00:00Z" }, error: null };
const localApp = { id: "local-1", company: "Local Co", role: "Engineer" };
const remoteApp = { id: "remote-1", company: "Remote Co", role: "Designer" };

async function startLocalWrite(fixture) {
  fixture.workspace.apps = [localApp];
  fixture.workspace.theme = "dark";
  fixture.api.workspaceChanged();
  return fixture.api.syncNow();
}

test("failed conflict-snapshot read stays retryable and does not create a false conflict", async () => {
  const fixture = await createFixture({ reads: [initialRemote, { data: null, error: { message: "Failed to fetch" } }], updateResult: { data: null, error: null } });
  await startLocalWrite(fixture);
  assert.equal(fixture.api.canEdit(), true);
  assert.match(fixture.elements.get("#sync-summary").textContent, /could not be confirmed/i);
  assert.equal(fixture.elements.get("#retry-cloud-sync").hidden, false);
  assert.match(fixture.storage.get("pipeline-account-cache-v1:user-1"), /Local Co/);
  assert.equal(fixture.toasts.some((message) => /changed elsewhere/i.test(message)), false);
});

test("a confirmed different remote revision is a conflict and leaves local data untouched", async () => {
  const fixture = await createFixture({ reads: [initialRemote, { data: { workspace: { apps: [remoteApp], theme: "system", resume: EMPTY, resumeVersions: [baseVersion], activeResumeId: "cv-1" }, revision: 2 }, error: null }], updateResult: { data: null, error: null } });
  await startLocalWrite(fixture);
  assert.equal(fixture.api.canEdit(), false);
  assert.match(fixture.elements.get("#sync-summary").textContent, /changed elsewhere/i);
  assert.equal(fixture.workspace.apps[0].company, "Local Co");
  assert.equal(fixture.elements.get("#download-pending-copy").hidden, false);
  assert.equal(fixture.workspace.resumeVersions[0].id, "cv-1");
});

test("an ambiguous write reconciles only when the full versioned remote payload matches", async () => {
  const sentWorkspace = { apps: [localApp], theme: "dark", resume: EMPTY, resumeVersions: [baseVersion], activeResumeId: "cv-1" };
  const fixture = await createFixture({ reads: [initialRemote, { data: { workspace: sentWorkspace, revision: 2 }, error: null }], updateResult: { data: null, error: null } });
  await startLocalWrite(fixture);
  assert.equal(fixture.api.canEdit(), true);
  assert.equal(fixture.elements.get("#sync-summary").textContent, "Synced to your account");
  assert.equal(fixture.toasts.some((message) => /changed elsewhere/i.test(message)), false);
});

test("a missing cloud row never clears cached CV versions or application data", async () => {
  const cachedApp = { id: "cached-1", company: "Cached Co", role: "Analyst" };
  const cachedResume = emptyResume("care", "Private CV");
  const cachedVersion = version("private-v", "Private Care CV", cachedResume);
  const fixture = await createFixture({
    reads: [{ data: null, error: null }, { data: null, error: null }], updateResult: { data: null, error: null },
    accountCache: { version: 2, cloudRevision: 5, pendingCloud: false, theme: "dark", apps: [cachedApp], resume: cachedResume, resumeVersions: [cachedVersion], activeResumeId: "private-v" }
  });
  assert.equal(fixture.workspace.apps[0].company, "Cached Co");
  assert.equal(fixture.workspace.resume.fullName, "Private CV");
  assert.equal(fixture.workspace.resumeVersions[0].id, "private-v");
  assert.equal(fixture.api.canEdit(), false);
  await fixture.api.reloadCloudVersion();
  const saved = JSON.parse(fixture.storage.get("pipeline-account-cache-v1:user-1"));
  assert.equal(saved.apps[0].company, "Cached Co");
  assert.equal(saved.resumeVersions[0].id, "private-v");
  assert.equal(saved.activeResumeId, "private-v");
});

test("multiple saved CVs and the active ID survive remote load, account cache, and cloud writes", async () => {
  const cvA = version("cv-a", "Product CV", { ...emptyResume("tech-admin", "Avery Example"), summary: "User supplied profile." });
  const cvB = version("cv-b", "Care CV", { ...emptyResume("care", "Avery Example"), summary: "Care profile supplied by user." });
  const workspace = { apps: [], theme: "system", resume: cvB.resume, resumeVersions: [cvA, cvB], activeResumeId: "cv-b" };
  const fixture = await createFixture({ reads: [{ data: { workspace, revision: 4 }, error: null }], updateResult: { data: { revision: 5 }, error: null } });
  assert.equal(fixture.workspace.resume.fullName, "Avery Example");
  assert.equal(fixture.workspace.activeResumeId, "cv-b");
  assert.deepEqual(fixture.workspace.resumeVersions.map((item) => item.id), ["cv-a", "cv-b"]);
  fixture.workspace.apps = [{ ...localApp, resumeVersionId: "cv-a", resume: "Product CV" }];
  fixture.api.workspaceChanged();
  await fixture.api.syncNow();
  const sent = fixture.writes.at(-1).values.workspace;
  const cached = JSON.parse(fixture.storage.get("pipeline-account-cache-v1:user-1"));
  assert.deepEqual(sent.resumeVersions.map((item) => item.id), ["cv-a", "cv-b"]);
  assert.equal(sent.activeResumeId, "cv-b");
  assert.equal(sent.apps[0].resumeVersionId, "cv-a");
  assert.deepEqual(cached.resumeVersions.map((item) => item.id), ["cv-a", "cv-b"]);
  assert.equal(cached.activeResumeId, "cv-b");
});

test("legacy remote workspaces without a CV library are normalized into one backward-compatible version", async () => {
  const legacyResume = { ...emptyResume("tech-admin", "Avery Example"), skills: "Planning" };
  const fixture = await createFixture({ reads: [{ data: { workspace: { apps: [], theme: "system", resume: legacyResume }, revision: 2 }, error: null }], updateResult: { data: { revision: 3 }, error: null } });
  assert.equal(fixture.workspace.resume.template, "tech-admin");
  assert.equal(fixture.workspace.resume.fullName, "Avery Example");
  assert.equal(fixture.workspace.resumeVersions.length, 1);
  assert.equal(fixture.workspace.resumeVersions[0].resume.skills, "Planning");
  assert.equal(fixture.workspace.activeResumeId, "legacy-cv-1");
});

test("device migration remaps a conflicting CV ID and updates imported application references without overwriting account CVs", async () => {
  const accountVersion = version("same-id", "Account CV", { ...emptyResume("finance", "Account Owner") });
  const deviceVersion = version("same-id", "Device CV", { ...emptyResume("care", "Device Owner") });
  const deviceApp = { id: "device-app", company: "Device Co", role: "Carer", resume: "Device CV", resumeVersionId: "same-id" };
  const legacyWorkspace = { apps: [deviceApp], theme: "light", resume: deviceVersion.resume, resumeVersions: [deviceVersion], activeResumeId: "same-id" };
  const remote = { data: { workspace: { apps: [], theme: "system", resume: accountVersion.resume, resumeVersions: [accountVersion], activeResumeId: "same-id" }, revision: 1 }, error: null };
  const fixture = await createFixture({ reads: [remote], updateResult: { data: { revision: 2 }, error: null }, legacyWorkspace });
  fixture.api.openMigration();
  await fixture.elements.get("#confirm-migration").listeners.click();
  assert.equal(fixture.workspace.resumeVersions.length, 2);
  assert.equal(fixture.workspace.resumeVersions.find((item) => item.id === "same-id").resume.fullName, "Account Owner");
  const imported = fixture.workspace.resumeVersions.find((item) => item.resume.fullName === "Device Owner");
  assert.ok(imported);
  assert.notEqual(imported.id, "same-id");
  assert.equal(fixture.workspace.apps[0].resumeVersionId, imported.id);
  assert.equal(fixture.writes.at(-1).values.workspace.resumeVersions.length, 2);
});

test("account caches keep two users' CV libraries and attached applications isolated", async () => {
  const sharedStorage = new Map();
  const firstVersion = version("first-private", "Account One CV", { ...emptyResume("care", "Account One CV") });
  const secondVersion = version("second-private", "Account Two CV", { ...emptyResume("tech-admin", "Account Two CV") });
  const first = await createFixture({ userId: "user-one", sharedStorage, reads: [{ data: { workspace: { apps: [{ id: "one-app", company: "One Co", role: "Nurse", resumeVersionId: "first-private" }], theme: "system", resume: firstVersion.resume, resumeVersions: [firstVersion], activeResumeId: "first-private" }, revision: 1 }, error: null }], updateResult: { data: { revision: 2 }, error: null } });
  const second = await createFixture({ userId: "user-two", sharedStorage, reads: [{ data: { workspace: { apps: [{ id: "two-app", company: "Two Co", role: "Engineer", resumeVersionId: "second-private" }], theme: "system", resume: secondVersion.resume, resumeVersions: [secondVersion], activeResumeId: "second-private" }, revision: 1 }, error: null }], updateResult: { data: { revision: 2 }, error: null } });
  assert.equal(first.workspace.resume.fullName, "Account One CV");
  assert.equal(second.workspace.resume.fullName, "Account Two CV");
  assert.equal(first.workspace.apps[0].resumeVersionId, "first-private");
  assert.equal(second.workspace.apps[0].resumeVersionId, "second-private");
  assert.equal(JSON.parse(sharedStorage.get("pipeline-account-cache-v1:user-one")).resumeVersions[0].id, "first-private");
  assert.equal(JSON.parse(sharedStorage.get("pipeline-account-cache-v1:user-two")).resumeVersions[0].id, "second-private");
  assert.equal(JSON.stringify(JSON.parse(sharedStorage.get("pipeline-account-cache-v1:user-one"))).includes("Account Two CV"), false);
  assert.equal(JSON.stringify(JSON.parse(sharedStorage.get("pipeline-account-cache-v1:user-two"))).includes("Account One CV"), false);
});

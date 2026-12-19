(() => {
  "use strict";

  // This browser-safe publishable key is intentionally public. Database access is
  // restricted by Auth and the application_workspaces table's RLS policies.
  // Optional runtime override is used only by isolated QA sessions. The normal
  // GitHub Pages build continues to use its existing production configuration.
  const qaConfig = window.PIPELINE_QA_SUPABASE || {};
  const SUPABASE_URL = qaConfig.url || "https://cinkrdpsrdgzkdctzpgi.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = qaConfig.publishableKey || "sb_publishable_l6VzsJVStcQgL79gWVQBCg_jRUcP1oD";
  const TABLE = "application_workspaces";
  const LEGACY_STORAGE_KEY = "pipeline-workspace-v1";
  const ACCOUNT_CACHE_PREFIX = "pipeline-account-cache-v1:";
  const MIGRATED_PREFIX = "pipeline-device-imported-v1:";
  const emptyResume = () => ({ template: "standard", fullName: "", email: "", phone: "", city: "", headline: "", website: "", summary: "", experience: [], education: [], skills: "", certificates: "", projects: [], achievements: [], sectionOrder: ["summary", "experience", "education", "skills", "certificates", "projects", "achievements"], design: { font: "serif", accent: "#284b63", spacing: "standard", margins: "standard" } });
  const $ = (selector) => document.querySelector(selector);
  const REQUEST_TIMEOUT_MS = 12000;
  async function boundedFetch(input, init = {}) {
    const controller = new AbortController();
    let timedOut = false;
    const externalSignal = init.signal;
    const abortFromCaller = () => controller.abort(externalSignal.reason);
    if (externalSignal) {
      if (externalSignal.aborted) abortFromCaller();
      else externalSignal.addEventListener("abort", abortFromCaller, { once: true });
    }
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, REQUEST_TIMEOUT_MS);
    try {
      return await window.fetch(input, { ...init, signal: controller.signal });
    } catch (error) {
      if (timedOut) throw new Error("The request timed out. Check your connection and choose Try again, or continue in device-only mode.");
      throw error;
    } finally {
      clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener("abort", abortFromCaller);
    }
  }

  let client = null;
  let adapter = null;
  let activeUser = null;
  let mode = "boot"; // boot | signed-out | local | account
  let workspaceReady = false;
  let revision = 0;
  let pendingCloud = false;
  let cloudConflict = null;
  let syncIssue = "";
  let saveTimer = null;
  let syncing = false;
  let syncAgain = false;
  let mutationVersion = 0;
  let sessionVersion = 0;
  let recoveryMode = false;

  function accountKey(userId) { return `${ACCOUNT_CACHE_PREFIX}${userId}`; }
  function migratedKey(userId) { return `${MIGRATED_PREFIX}${userId}`; }
  function currentStorageKey() { return activeUser ? accountKey(activeUser.id) : LEGACY_STORAGE_KEY; }
  function isAccountMode() { return mode === "account" && !!activeUser && workspaceReady; }
  function isLocalMode() { return mode === "local"; }
  function safeError(error) {
    const text = error && error.message ? String(error.message) : "Something went wrong. Please try again.";
    return text.replace(/\s+/g, " ").slice(0, 240);
  }
  function setGateMessage(message = "", kind = "") {
    const node = $("#auth-gate-status");
    node.textContent = message;
    node.classList.toggle("is-error", kind === "error");
    node.classList.toggle("is-success", kind === "success");
  }
  function showGate({ loading = false, message = "", kind = "", allowLocal = false, retry = false, showForm = true } = {}) {
    $("#app-shell").classList.add("is-locked");
    $("#auth-gate").hidden = false;
    $("#auth-loading").hidden = !loading;
    $("#auth-form").hidden = loading || !showForm || !client || recoveryMode;
    $("#auth-local-actions").hidden = loading || (!allowLocal && !retry);
    $("#auth-local-mode").hidden = !allowLocal;
    $("#auth-retry").hidden = !retry;
    setGateMessage(message, kind);
  }
  function showWorkspace() {
    $("#auth-gate").hidden = true;
    $("#app-shell").classList.remove("is-locked");
  }
  function setWorkspace(workspace) {
    adapter.setWorkspace(normalizeWorkspaceRecord(workspace || { apps: [], theme: "system", resume: emptyResume() }));
    adapter.renderAll();
  }
  function normalizeWorkspaceRecord(value) {
    if (adapter && typeof adapter.normalizeWorkspaceRecord === "function") return adapter.normalizeWorkspaceRecord(value);
    const source = value && typeof value === "object" ? value : {};
    return { apps: Array.isArray(source.apps) ? source.apps : [], theme: ["system", "light", "dark"].includes(source.theme) ? source.theme : "system", resume: source.resume || emptyResume(), resumeVersions: Array.isArray(source.resumeVersions) ? source.resumeVersions : [], activeResumeId: source.activeResumeId || "" };
  }
  function stableStringify(value) {
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
    if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
    return JSON.stringify(value);
  }
  function readAccountCache(userId) {
    try {
      const raw = localStorage.getItem(accountKey(userId));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.apps)) return null;
      return { ...parsed, ...normalizeWorkspaceRecord(parsed) };
    } catch (_) { return null; }
  }
  function hasResumeContent(resume) {
    if (!resume || typeof resume !== "object") return false;
    return [resume.fullName, resume.email, resume.phone, resume.city, resume.headline, resume.website, resume.summary, resume.skills, resume.certificates]
      .some((value) => String(value || "").trim())
      || [resume.experience, resume.education, resume.projects, resume.achievements].some((items) => Array.isArray(items) && items.some((item) => item && Object.values(item).some((value) => String(value || "").trim())));
  }
  function cacheCurrentWorkspace(isPending = pendingCloud) {
    if (!activeUser || !adapter) return false;
    try {
      const workspace = adapter.getWorkspace();
      localStorage.setItem(accountKey(activeUser.id), JSON.stringify({
        version: 2,
        savedAt: new Date().toISOString(),
        cloudRevision: revision,
        pendingCloud: !!isPending,
        theme: workspace.theme || "system",
        apps: workspace.apps,
        resume: workspace.resume || emptyResume(),
        resumeVersions: workspace.resumeVersions || [],
        activeResumeId: workspace.activeResumeId || ""
      }));
      return true;
    } catch (_) {
      setStorageStatus("Browser cache unavailable · cloud save may be delayed", "warning");
      return false;
    }
  }
  function legacyCount() {
    try {
      const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      const apps = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.apps) ? parsed.apps : []);
      const versions = parsed && Array.isArray(parsed.resumeVersions) ? parsed.resumeVersions : [];
      const resumeCount = versions.length ? versions.filter((item) => hasResumeContent(item && item.resume)).length : (hasResumeContent(parsed && parsed.resume) ? 1 : 0);
      return apps.length + resumeCount;
    } catch (_) { return 0; }
  }
  function setStorageStatus(text, tone = "ok") {
    const title = $("#storage-status-title");
    const stamp = $("#save-status");
    const dot = $("#storage-status-dot");
    if (title) title.textContent = mode === "local" ? "Device-only mode" : (activeUser ? "Private cloud workspace" : "Workspace storage");
    if (stamp) stamp.textContent = text;
    if (dot) {
      dot.classList.toggle("is-warning", tone === "warning");
      dot.classList.toggle("is-error", tone === "error");
    }
  }
  function updateSettings() {
    const accountButton = $("#account-button");
    const accountEmail = $("#account-email");
    const accountSummary = $("#account-summary");
    const syncSummary = $("#sync-summary");
    const signIn = $("#account-signin");
    const signOut = $("#account-signout");
    const migrationButton = $("#import-device-records");
    const migrationNote = $("#migration-status");
    const reloadButton = $("#reload-cloud-version");
    const localCopyButton = $("#download-pending-copy");
    const retrySyncButton = $("#retry-cloud-sync");
    if (!accountButton) return;

    accountButton.textContent = activeUser ? "Account" : "Sign in to sync";
    accountButton.setAttribute("aria-label", activeUser ? `Account settings for ${activeUser.email || "signed-in user"}` : "Sign in to enable private cloud sync");
    if (accountEmail) accountEmail.textContent = activeUser ? (activeUser.email || "Signed-in account") : (mode === "local" ? "Device-only mode" : "Not signed in");
    if (accountSummary) accountSummary.textContent = activeUser
      ? "Only this signed-in account can read or change its cloud workspace. Sign out before another person uses this browser profile."
      : "Sign in to save a private workspace to your account. Device-only records remain separate until you choose to import them.";
    if (signIn) signIn.hidden = !!activeUser;
    if (signOut) signOut.hidden = !activeUser;

    let status = mode === "local" ? "Saved in this browser · not synced" : "Sign in to sync your workspace";
    let tone = mode === "local" ? "warning" : "ok";
    if (activeUser) {
      if (cloudConflict) {
        status = cloudConflict.kind === "missing" ? "Cloud workspace unavailable · local copy kept" : "Cloud changed elsewhere · local copy kept";
        tone = "error";
      }
      else if (syncIssue) { status = syncIssue; tone = "error"; }
      else if (pendingCloud && !navigator.onLine) { status = "Offline · changes saved on this device"; tone = "warning"; }
      else if (pendingCloud) { status = "Saving to your account…"; tone = "warning"; }
      else { status = "Synced to your account"; tone = "ok"; }
    }
    if (syncSummary) syncSummary.textContent = status;
    if (migrationButton) {
      const count = activeUser ? legacyCount() : 0;
      let alreadyImported = false;
      try { alreadyImported = !!(activeUser && localStorage.getItem(migratedKey(activeUser.id))); } catch (_) { /* storage may be unavailable */ }
      migrationButton.hidden = !activeUser || !count || !!cloudConflict;
      migrationButton.textContent = count ? `Review ${count} device-only item${count === 1 ? "" : "s"}` : "Review device-only items";
      if (migrationNote) migrationNote.textContent = activeUser && count && !alreadyImported
        ? "Device-only applications and saved CV versions are not included automatically. Import only if they belong to you. Existing account data is kept; matching CV versions are skipped and conflicting IDs are safely remapped. The original browser copy stays in place."
        : (alreadyImported ? "A previous review was completed. You can review again if you later add device-only items; the original browser copy remains unchanged." : "");
    }
    if (reloadButton) {
      reloadButton.hidden = !activeUser || !cloudConflict;
      reloadButton.textContent = cloudConflict && cloudConflict.kind === "missing" ? "Check cloud again" : "Reload cloud version";
    }
    if (localCopyButton) localCopyButton.hidden = !activeUser || (!pendingCloud && !cloudConflict);
    if (retrySyncButton) retrySyncButton.hidden = !activeUser || !pendingCloud || !navigator.onLine || !!cloudConflict;
    setStorageStatus(status, tone);
  }
  function showAccountGateForError(message, retry = true) {
    workspaceReady = false;
    mode = "account";
    showGate({ message, kind: "error", retry, allowLocal: false, showForm: false });
  }
  function normalizeRemoteWorkspace(value) {
    const source = value && typeof value === "object" ? value : {};
    return normalizeWorkspaceRecord({ ...source, resume: source.resume && typeof source.resume === "object" && !Array.isArray(source.resume) ? source.resume : emptyResume() });
  }
  async function fetchRemote(userId) {
    return client.from(TABLE).select("workspace,revision,updated_at").eq("user_id", userId).maybeSingle();
  }
  async function loadAccountWorkspace(user) {
    if (!client || !user || !user.id) return;
    const requestVersion = ++sessionVersion;
    activeUser = user;
    mode = "account";
    workspaceReady = false;
    pendingCloud = false;
    cloudConflict = null;
    syncIssue = "";
    revision = 0;
    setWorkspace({ apps: [], theme: "system", resume: emptyResume() });
    showGate({ loading: true, showForm: false });

    const cache = readAccountCache(user.id);
    const { data, error } = await fetchRemote(user.id);
    if (requestVersion !== sessionVersion || !activeUser || activeUser.id !== user.id) return;
    if (error) {
      showAccountGateForError(`Could not load your cloud workspace: ${safeError(error)}`, true);
      updateSettings();
      return;
    }

    const cachePending = !!(cache && cache.pendingCloud);
    const cacheRevision = cache ? Number(cache.cloudRevision || 0) : 0;
    if (data) {
      const remoteRevision = Number(data.revision || 0);
      if (cachePending && cacheRevision === remoteRevision) {
        revision = remoteRevision;
        pendingCloud = true;
        setWorkspace(cache);
        cacheCurrentWorkspace(true);
      } else if (cachePending && cacheRevision !== remoteRevision) {
        revision = cacheRevision;
        pendingCloud = true;
        cloudConflict = { kind: "changed", revision: remoteRevision, workspace: normalizeRemoteWorkspace(data.workspace) };
        setWorkspace(cache);
        cacheCurrentWorkspace(true);
      } else {
        revision = remoteRevision;
        pendingCloud = false;
        setWorkspace(normalizeRemoteWorkspace(data.workspace));
        cacheCurrentWorkspace(false);
      }
    } else if (cache && cacheRevision > 0) {
      // A missing or invisible row is not an empty workspace. Keep the last
      // account copy intact and require an explicit resolution.
      revision = cacheRevision;
      pendingCloud = !!cachePending;
      cloudConflict = { kind: "missing", revision: 0, workspace: null };
      setWorkspace(cache);
    } else if (cachePending && cacheRevision === 0) {
      revision = 0;
      pendingCloud = true;
      setWorkspace(cache);
      cacheCurrentWorkspace(true);
    } else if (cache) {
      revision = 0;
      pendingCloud = true;
      setWorkspace(cache);
      cacheCurrentWorkspace(true);
    } else {
      revision = 0;
      pendingCloud = false;
      setWorkspace({ apps: [], theme: "system", resume: emptyResume() });
      cacheCurrentWorkspace(false);
    }

    workspaceReady = true;
    mode = "account";
    showWorkspace();
    updateSettings();
    if (pendingCloud && !cloudConflict) scheduleSync(150);
    if (cloudConflict) adapter.toast("This account changed in another session. Your device copy is safe; download it or reload the cloud version before editing further.", "error");
  }
  function enterLocalMode() {
    if (activeUser) return;
    mode = "local";
    workspaceReady = true;
    pendingCloud = false;
    cloudConflict = null;
    const local = adapter.loadState(LEGACY_STORAGE_KEY);
    adapter.setWorkspace(local);
    adapter.renderAll();
    showWorkspace();
    updateSettings();
  }
  function showRecoveryForm() {
    recoveryMode = true;
    $("#auth-title").textContent = "Choose a new password.";
    $("#auth-copy").textContent = "Set a new password for your Pipeline account to finish recovery.";
    $("#auth-password-label").textContent = "New password";
    $("#auth-password").setAttribute("autocomplete", "new-password");
    $("#auth-signin").hidden = true;
    $("#auth-signup").hidden = true;
    $("#auth-reset").hidden = true;
    $("#auth-update-password").hidden = false;
    $("#auth-form").hidden = false;
    $("#auth-loading").hidden = true;
    $("#auth-local-actions").hidden = true;
    $("#app-shell").classList.add("is-locked");
    $("#auth-gate").hidden = false;
    setGateMessage("Enter a new password with at least 8 characters.", "");
  }
  function resetRecoveryForm() {
    recoveryMode = false;
    $("#auth-title").textContent = "Keep your search, yours.";
    $("#auth-copy").textContent = "Create an account or sign in to securely save your applications and sync them across your devices.";
    $("#auth-password-label").textContent = "Password";
    $("#auth-password").setAttribute("autocomplete", "current-password");
    $("#auth-signin").hidden = false;
    $("#auth-signup").hidden = false;
    $("#auth-reset").hidden = false;
    $("#auth-update-password").hidden = true;
  }
  async function handleSession(session) {
    const user = session && session.user ? session.user : null;
    if (!user) {
      if (mode === "local") return;
      sessionVersion++;
      activeUser = null;
      workspaceReady = false;
      revision = 0;
      pendingCloud = false;
      cloudConflict = null;
      syncIssue = "";
      mode = "signed-out";
      resetRecoveryForm();
      adapter.setWorkspace({ apps: [], theme: "system" });
      showGate({ message: "Sign in or create an account to open a private workspace.", allowLocal: true, showForm: true });
      updateSettings();
      return;
    }
    if (activeUser && activeUser.id === user.id && workspaceReady && !recoveryMode) {
      updateSettings();
      return;
    }
    await loadAccountWorkspace(user);
  }
  async function onAuthSubmit(event) {
    event.preventDefault();
    if (!client) return;
    const email = $("#auth-email").value.trim();
    const password = $("#auth-password").value;
    if (!email) { setGateMessage("Enter your email address.", "error"); return; }
    const submitter = event.submitter;
    const action = recoveryMode ? "recovery" : (submitter && submitter.dataset.authMode || "signin");
    if (action !== "recovery" && !password) { setGateMessage("Enter your password.", "error"); return; }
    if ((action === "signup" || action === "recovery") && password.length < 8) { setGateMessage("Use a password with at least 8 characters.", "error"); return; }
    $("#auth-signin").disabled = true;
    $("#auth-signup").disabled = true;
    $("#auth-update-password").disabled = true;
    setGateMessage(action === "signup" ? "Creating your account…" : action === "recovery" ? "Updating your password…" : "Signing in…");
    try {
      if (action === "signup") {
        const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: new URL("./", window.location.href).href } });
        if (error) throw error;
        if (data.session) await handleSession(data.session);
        else setGateMessage("Check your inbox to confirm your email. Then return here and sign in.", "success");
      } else if (action === "signin") {
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await handleSession(data.session);
      } else {
        const { error } = await client.auth.updateUser({ password });
        if (error) throw error;
        resetRecoveryForm();
        const { data, error: sessionError } = await client.auth.getSession();
        if (sessionError) throw sessionError;
        await handleSession(data.session);
        adapter.toast("Password updated.");
      }
    } catch (error) {
      setGateMessage(safeError(error), "error");
    } finally {
      $("#auth-signin").disabled = false;
      $("#auth-signup").disabled = false;
      $("#auth-update-password").disabled = false;
    }
  }
  async function sendPasswordReset() {
    if (!client) return;
    const email = $("#auth-email").value.trim();
    if (!email || !$("#auth-email").checkValidity()) { setGateMessage("Enter a valid email address first.", "error"); $("#auth-email").focus(); return; }
    $("#auth-reset").disabled = true;
    try {
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: new URL("./", window.location.href).href });
      if (error) throw error;
      setGateMessage("If an account exists for that address, a password-recovery email is on its way.", "success");
    } catch (error) { setGateMessage(safeError(error), "error"); }
    finally { $("#auth-reset").disabled = false; }
  }
  function scheduleSync(delay = 500) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { saveTimer = null; syncWorkspace(); }, delay);
  }
  function workspaceChanged() {
    if (mode === "local") {
      setStorageStatus("Saved in this browser · not synced", "warning");
      return true;
    }
    if (!isAccountMode() || cloudConflict) return false;
    mutationVersion++;
    pendingCloud = true;
    cacheCurrentWorkspace(true);
    updateSettings();
    scheduleSync();
    return true;
  }
  function syncFailureMessage(error) {
    const code = String(error && error.code || "");
    const status = Number(error && (error.status || error.statusCode) || 0);
    if (code === "42501" || code === "PGRST301" || status === 401 || status === 403) {
      return `Cloud access could not be verified (${safeError(error)}). Your device copy is safe; sign in again or check account permissions.`;
    }
    return `Cloud sync could not be confirmed (${safeError(error)}). Your device copy is safe; check your connection and try again.`;
  }

  async function fetchConflictSnapshot(userId, expectedVersion, payload, expectedRevision, sentMutationVersion) {
    const { data, error } = await fetchRemote(userId);
    if (sessionVersion !== expectedVersion || !activeUser || activeUser.id !== userId) return "stale";
    if (error) {
      syncIssue = syncFailureMessage(error);
      pendingCloud = true;
      cacheCurrentWorkspace(true);
      updateSettings();
      return "unavailable";
    }
    if (!data) {
      syncIssue = "";
      cloudConflict = { kind: "missing", revision: 0, workspace: null };
      pendingCloud = true;
      cacheCurrentWorkspace(true);
      updateSettings();
      adapter.toast("The cloud workspace is missing or unavailable. Your device copy was kept; download a backup before resolving this.", "error");
      return "missing";
    }

    const remoteRevision = Number(data.revision || 0);
    const remoteWorkspace = normalizeRemoteWorkspace(data.workspace);
    const matchesSentPayload = stableStringify(remoteWorkspace) === stableStringify(normalizeRemoteWorkspace(payload));
    if (matchesSentPayload && remoteRevision === expectedRevision + 1) {
      // The write may have committed even if its response was lost. Reconcile
      // only when the remote row exactly matches the payload we sent.
      revision = remoteRevision;
      cloudConflict = null;
      syncIssue = "";
      pendingCloud = sentMutationVersion !== mutationVersion;
      cacheCurrentWorkspace(pendingCloud);
      updateSettings();
      if (pendingCloud) scheduleSync(100);
      return "reconciled";
    }

    cloudConflict = { kind: "changed", revision: remoteRevision, workspace: remoteWorkspace };
    syncIssue = "";
    pendingCloud = true;
    cacheCurrentWorkspace(true);
    updateSettings();
    adapter.toast("Cloud data changed elsewhere. Your device copy has not been overwritten.", "error");
    return "conflict";
  }
  async function syncWorkspace() {
    if (!isAccountMode() || !pendingCloud || cloudConflict) return false;
    if (!navigator.onLine) { updateSettings(); return false; }
    if (syncing) { syncAgain = true; return false; }
    syncing = true;
    syncAgain = false;
    syncIssue = "";
    updateSettings();
    const userId = activeUser.id;
    const requestVersion = sessionVersion;
    const expectedRevision = revision;
    const sentMutationVersion = mutationVersion;
    const snapshot = adapter.getWorkspace();
    const payload = normalizeWorkspaceRecord(snapshot);
    try {
      let result;
      if (expectedRevision === 0) {
        result = await client.from(TABLE).insert({ user_id: userId, workspace: payload, revision: 1, updated_at: new Date().toISOString() }).select("revision").single();
      } else {
        result = await client.from(TABLE).update({ workspace: payload, revision: expectedRevision + 1, updated_at: new Date().toISOString() }).eq("user_id", userId).eq("revision", expectedRevision).select("revision").maybeSingle();
      }
      if (requestVersion !== sessionVersion || !activeUser || activeUser.id !== userId) return false;
      if (result.error) {
        if (result.error.code === "23505") {
          await fetchConflictSnapshot(userId, requestVersion, payload, expectedRevision, sentMutationVersion);
          return false;
        }
        throw result.error;
      }
      if (!result.data || !Number(result.data.revision)) {
        await fetchConflictSnapshot(userId, requestVersion, payload, expectedRevision, sentMutationVersion);
        return false;
      }
      revision = Number(result.data.revision);
      syncIssue = "";
      pendingCloud = sentMutationVersion !== mutationVersion;
      cacheCurrentWorkspace(pendingCloud);
      updateSettings();
      if (pendingCloud) scheduleSync(100);
      return !pendingCloud;
    } catch (error) {
      if (requestVersion === sessionVersion && activeUser && activeUser.id === userId) {
        syncIssue = syncFailureMessage(error);
        updateSettings();
      }
      return false;
    } finally {
      syncing = false;
      if (syncAgain && pendingCloud && !cloudConflict) scheduleSync(100);
    }
  }
  async function reloadCloudVersion() {
    if (!activeUser || !cloudConflict) return;
    if (cloudConflict.kind !== "missing") {
      const ok = window.confirm("Reloading replaces this device’s unsynced changes with the current cloud version. Download a local backup first if you may need those changes. Continue?");
      if (!ok) return;
    }
    const userId = activeUser.id;
    const requestVersion = sessionVersion;
    const { data, error } = await fetchRemote(userId);
    if (error) { adapter.toast(`Could not reload cloud data: ${safeError(error)}`, "error"); return; }
    if (requestVersion !== sessionVersion || !activeUser || activeUser.id !== userId) return;
    if (!data) {
      cloudConflict = { kind: "missing", revision: 0, workspace: null };
      pendingCloud = true;
      cacheCurrentWorkspace(true);
      updateSettings();
      adapter.toast("No cloud workspace was found. Your device copy remains unchanged; download a backup before resolving this.", "error");
      return;
    }
    if (cloudConflict.kind === "missing") {
      cloudConflict = { kind: "changed", revision: Number(data.revision || 0), workspace: normalizeRemoteWorkspace(data.workspace) };
      pendingCloud = true;
      cacheCurrentWorkspace(true);
      updateSettings();
      adapter.toast("A cloud workspace is available. Your device copy was kept; review or download it before choosing whether to reload.", "error");
      return;
    }
    cloudConflict = null;
    syncIssue = "";
    revision = Number(data.revision || 0);
    pendingCloud = false;
    setWorkspace(normalizeRemoteWorkspace(data.workspace));
    cacheCurrentWorkspace(false);
    updateSettings();
    adapter.toast("Loaded the latest cloud workspace.");
  }
  function openMigration() {
    if (!activeUser || !isAccountMode()) return;
    const count = legacyCount();
    if (!count) { adapter.toast("No device-only records were found.", "error"); return; }
    $("#migration-copy").textContent = `This browser contains about ${count} device-only item${count === 1 ? "" : "s"}. Only continue if they belong to you. Applications and saved CV versions will be merged into ${activeUser.email || "this account"}. Duplicates are skipped, conflicting CV IDs are remapped, and the original browser copy remains unchanged.`;
    $("#migration-dialog").showModal();
  }
  async function confirmMigration() {
    if (!activeUser || !isAccountMode() || cloudConflict) return;
    const legacy = adapter.loadState(LEGACY_STORAGE_KEY);
    const current = adapter.getWorkspace();
    const mergedVersions = (current.resumeVersions || []).slice();
    const versionById = new Map(mergedVersions.map((version) => [version.id, version]));
    const versionIdMap = new Map();
    const legacyVersions = (legacy.resumeVersions || []).filter((version) => hasResumeContent(version.resume));
    let versionsAdded = 0;
    let versionsSkipped = 0;
    legacyVersions.forEach((source) => {
      const existing = versionById.get(source.id);
      if (existing && JSON.stringify(existing.resume) === JSON.stringify(source.resume)) { versionIdMap.set(source.id, existing.id); versionsSkipped++; return; }
      if (mergedVersions.length >= 30) { versionsSkipped++; return; }
      const id = existing ? `cv-${adapter.newId()}` : source.id;
      const version = { ...source, id };
      mergedVersions.push(version); versionById.set(id, version); versionIdMap.set(source.id, id); versionsAdded++;
    });
    let activeResumeId = current.activeResumeId;
    if (!hasResumeContent(current.resume) && versionIdMap.has(legacy.activeResumeId)) activeResumeId = versionIdMap.get(legacy.activeResumeId);
    const activeResume = mergedVersions.find((version) => version.id === activeResumeId) || mergedVersions[0];
    const merged = current.apps.slice();
    const ids = new Set(merged.map((app) => String(app.id)));
    const keys = new Set(merged.map((app) => `${String(app.company).toLowerCase()}|${String(app.role).toLowerCase()}|${app.applied || ""}`));
    let added = 0;
    let skipped = 0;
    legacy.apps.forEach((source) => {
      const app = adapter.normalizeApplication(source);
      if (app.resumeVersionId) app.resumeVersionId = versionIdMap.get(app.resumeVersionId) || null;
      if (!app.company || !app.role) { skipped++; return; }
      const naturalKey = `${app.company.toLowerCase()}|${app.role.toLowerCase()}|${app.applied || ""}`;
      if (keys.has(naturalKey)) { skipped++; return; }
      if (ids.has(String(app.id))) app.id = adapter.newId();
      ids.add(String(app.id));
      keys.add(naturalKey);
      if (!app.history.length) app.history = [adapter.generateHistory("Created", "Imported from this browser")];
      merged.unshift(app);
      added++;
    });
    if (!added && !versionsAdded) {
      try { localStorage.setItem(migratedKey(activeUser.id), new Date().toISOString()); } catch (_) { /* keep import available if storage is blocked */ }
      $("#migration-dialog").close();
      updateSettings();
      adapter.toast(`No new records to merge${skipped ? ` · ${skipped} duplicate or invalid applications` : ""}${versionsSkipped ? ` · ${versionsSkipped} duplicate or unavailable CV versions` : ""}. The browser copy remains unchanged.`);
      return;
    }
    const mergedWorkspace = { apps: merged, theme: current.theme, resume: activeResume ? activeResume.resume : current.resume, resumeVersions: mergedVersions, activeResumeId: activeResume ? activeResume.id : current.activeResumeId };
    adapter.setWorkspace(mergedWorkspace);
    if (!adapter.saveState()) { adapter.setWorkspace(current); adapter.toast("The device records could not be saved into this account cache. Existing account data and the original browser copy remain unchanged.", "error"); return; }
    const committed = await syncWorkspace();
    $("#migration-dialog").close();
    if (committed && !pendingCloud) {
      try { localStorage.setItem(migratedKey(activeUser.id), new Date().toISOString()); } catch (_) { /* original data remains intact */ }
      updateSettings();
      adapter.toast(`${added ? `Merged ${added} application${added === 1 ? "" : "s"}` : "No new applications"}${versionsAdded ? ` and ${versionsAdded} saved CV version${versionsAdded === 1 ? "" : "s"}` : ""} into your account${skipped ? ` · skipped ${skipped} application${skipped === 1 ? "" : "s"}` : ""}${versionsSkipped ? ` · skipped ${versionsSkipped} duplicate or unavailable CV version${versionsSkipped === 1 ? "" : "s"}` : ""}. The original browser copy is unchanged.`);
    } else {
      adapter.toast("The merge is saved on this device but not confirmed in the cloud yet. The original browser copy is unchanged; resolve sync before retrying.", "error");
    }
  }
  async function signOut() {
    if (!activeUser || !client) return;
    if ((pendingCloud || cloudConflict) && !window.confirm("Some changes have not been confirmed in the cloud. They will stay in this browser under this account and be available when you sign back in. Sign out anyway?")) return;
    try {
      const { error } = await client.auth.signOut();
      if (error) throw error;
    } catch (error) {
      adapter.toast(`Could not sign out: ${safeError(error)}`, "error");
    }
  }
  function openAccount() {
    if (activeUser) {
      $("#settings-dialog").showModal();
      return;
    }
    mode = "signed-out";
    $("#app-shell").classList.add("is-locked");
    $("#auth-gate").hidden = false;
    $("#auth-loading").hidden = true;
    $("#auth-form").hidden = !client || recoveryMode;
    $("#auth-local-actions").hidden = false;
    $("#auth-local-mode").hidden = false;
    $("#auth-retry").hidden = true;
    setGateMessage("Sign in or create an account to enable private cloud sync.");
  }
  async function retryLoad() {
    if (activeUser) await loadAccountWorkspace(activeUser);
    else if (client) {
      const { data, error } = await client.auth.getSession();
      if (error) showGate({ message: safeError(error), kind: "error", allowLocal: true, showForm: true });
      else await handleSession(data.session);
    }
  }
  async function init(appAdapter) {
    adapter = appAdapter;
    showGate({ loading: true, showForm: false });
    $("#auth-form").addEventListener("submit", onAuthSubmit);
    $("#auth-reset").addEventListener("click", sendPasswordReset);
    $("#auth-local-mode").addEventListener("click", enterLocalMode);
    $("#auth-retry").addEventListener("click", retryLoad);
    $("#retry-cloud-sync")?.addEventListener("click", () => syncWorkspace());
    $("#confirm-migration").addEventListener("click", confirmMigration);
    $("#migration-dialog").addEventListener("click", (event) => {
      if (event.target === $("#migration-dialog")) $("#migration-dialog").close();
    });
    window.addEventListener("online", () => { if (pendingCloud && !cloudConflict) scheduleSync(100); else updateSettings(); });
    window.addEventListener("offline", updateSettings);

    if (!window.supabase || typeof window.supabase.createClient !== "function") {
      mode = "signed-out";
      showGate({ message: "Cloud sign-in is unavailable right now. You can still use device-only mode or reload when online.", kind: "error", allowLocal: true, showForm: false });
      return;
    }
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }, global: { fetch: boundedFetch } });
    client.auth.onAuthStateChange((event, session) => {
      setTimeout(() => {
        if (event === "PASSWORD_RECOVERY") { showRecoveryForm(); return; }
        if (recoveryMode && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED")) return;
        if (["INITIAL_SESSION", "SIGNED_IN", "SIGNED_OUT", "TOKEN_REFRESHED", "USER_UPDATED"].includes(event)) handleSession(session);
      }, 0);
    });
    try {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      await handleSession(data.session);
    } catch (error) {
      mode = "signed-out";
      showGate({ message: `Could not check your sign-in: ${safeError(error)}`, kind: "error", allowLocal: true, retry: true, showForm: true });
      updateSettings();
    }
  }

  window.PipelineCloud = {
    init,
    workspaceChanged,
    canEdit: () => isLocalMode() || (isAccountMode() && !cloudConflict),
    currentStorageKey,
    isAccountMode,
    isLocalMode,
    openAccount,
    signOut,
    openMigration,
    reloadCloudVersion,
    getCurrentUser: () => activeUser,
    async requestResumeAssistant(body) {
      if (!isAccountMode() || !activeUser || !client || !client.functions || typeof client.functions.invoke !== "function") {
        return { data: null, error: new Error("Resume AI assistance requires a signed-in account and the Supabase function to be available.") };
      }
      return client.functions.invoke("resume-assistant", { body });
    },
    syncNow: syncWorkspace
  };
})();

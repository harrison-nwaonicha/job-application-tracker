(() => {
  "use strict";

  const STORAGE_KEY = "pipeline-workspace-v1";
  const THEME_KEY = "pipeline-theme-v1";
  const STATUSES = ["Saved", "Preparing", "Ready to send", "Applied", "Assessment", "Interview", "Second interview", "Final interview", "Offer", "Rejected", "Withdrawn"];
  const TERMINAL = new Set(["Rejected", "Withdrawn"]);
  const ACTIVE_STATUSES = new Set(["Preparing", "Ready to send", "Applied", "Assessment", "Interview", "Second interview", "Final interview"]);
  const APPLIED_STATUSES = new Set(["Applied", "Assessment", "Interview", "Second interview", "Final interview", "Offer", "Rejected"]);
  const RESPONSE_STATUSES = new Set(["Assessment", "Interview", "Second interview", "Final interview", "Offer", "Rejected"]);
  const INTERVIEW_STATUSES = new Set(["Interview", "Second interview", "Final interview"]);
  const STATUS_COLORS = {
    Saved: "#8592a8", Preparing: "#3d9d9a", "Ready to send": "#2e8c82", Applied: "#3186dc", Assessment: "#c78319",
    Interview: "#8662dc", "Second interview": "#7654c9", "Final interview": "#6843b8",
    Offer: "#1e9b74", Rejected: "#c94d5e", Withdrawn: "#8892a3"
  };
  const AVATAR_COLORS = ["#5e57d9", "#3285a8", "#248c7d", "#bb7652", "#aa5d82", "#765cb3", "#478264", "#ba5b5b", "#347e95", "#9b793c"];
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const todayISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : `job-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  const safeText = (value, max = 500) => String(value == null ? "" : value).trim().slice(0, max);
  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const icon = (name, cls = "icon") => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  const validDate = (value) => {
    const text = String(value || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
    const parsed = new Date(`${text}T12:00:00`);
    return !Number.isNaN(parsed.getTime()) && parsed.getFullYear() === Number(text.slice(0, 4)) && parsed.getMonth() + 1 === Number(text.slice(5, 7)) && parsed.getDate() === Number(text.slice(8, 10));
  };
  const isDate = (value) => validDate(value) ? value : "";
  const dateLabel = (iso, opts = { day: "numeric", month: "short", year: "numeric" }) => {
    if (!validDate(iso)) return "Not set";
    return new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, opts);
  };
  const shortDate = (iso) => validDate(iso) ? new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";
  const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);
  const slug = (text) => String(text || "").toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
  const hashColor = (text) => {
    let hash = 0;
    for (const char of String(text || "?")) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return AVATAR_COLORS[hash % AVATAR_COLORS.length];
  };
  const initials = (name) => {
    const parts = String(name || "?").trim().split(/\s+/);
    return ((parts[0] || "?").charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : (parts[0] || "").charAt(1))).toUpperCase();
  };
  const safeUrl = (value) => {
    const raw = String(value || "").trim();
    if (!raw) return "";
    try {
      const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      return ["http:", "https:"].includes(url.protocol) ? url.href : "";
    } catch (_) { return ""; }
  };
  const relativeTime = (iso) => {
    const timestamp = new Date(iso || "").getTime();
    if (!Number.isFinite(timestamp)) return "Recently";
    const mins = Math.round((timestamp - Date.now()) / 60000);
    if (Math.abs(mins) < 1) return "Just now";
    const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
    if (Math.abs(mins) < 60) return rtf.format(mins, "minute");
    const hrs = Math.round(mins / 60);
    if (Math.abs(hrs) < 24) return rtf.format(hrs, "hour");
    const days = Math.round(hrs / 24);
    if (Math.abs(days) < 7) return rtf.format(days, "day");
    return dateLabel(String(iso).slice(0, 10), { day: "numeric", month: "short" });
  };
  const stageClass = (status) => `stage-${slug(status)}`;
  const statusPill = (status) => `<span class="status-pill ${stageClass(status)}">${esc(status)}</span>`;
  const companyMark = (company, small = false) => `<span class="company-mark${small ? " company-mark-small" : ""}" style="--avatar-color:${hashColor(company)}">${esc(initials(company))}</span>`;
  const generateHistory = (action, description, at = new Date().toISOString()) => ({ id: uid(), action, description, at });
  const isConfirmedApplied = (app) => !!(app && app.sendConfirmedAt && APPLIED_STATUSES.has(app.status));

  function normalizeApplication(source) {
    const a = source && typeof source === "object" ? source : {};
    const status = STATUSES.includes(a.status) ? a.status : "Ready to send";
    const history = Array.isArray(a.history) ? a.history.slice(-35).map((entry) => ({
      id: safeText(entry && entry.id, 80) || uid(),
      action: safeText(entry && entry.action, 60) || "Updated",
      description: safeText(entry && entry.description, 260) || "Application updated",
      at: entry && !Number.isNaN(Date.parse(entry.at)) ? new Date(entry.at).toISOString() : new Date().toISOString()
    })) : [];
    const createdAt = !Number.isNaN(Date.parse(a.createdAt)) ? new Date(a.createdAt).toISOString() : new Date().toISOString();
    const updatedAt = !Number.isNaN(Date.parse(a.updatedAt)) ? new Date(a.updatedAt).toISOString() : createdAt;
    const contactEmail = safeText(a.contactEmail, 254);
    return {
      id: safeText(a.id, 80) || uid(),
      company: safeText(a.company, 120),
      role: safeText(a.role || a.title, 140),
      status,
      priority: ["High", "Medium", "Low"].includes(a.priority) ? a.priority : "Medium",
      location: safeText(a.location, 120),
      workMode: safeText(a.workMode, 40),
      jobType: safeText(a.jobType, 60),
      source: safeText(a.source, 100),
      applied: isDate(a.applied || a.appliedDate),
      deadline: isDate(a.deadline),
      followUp: isDate(a.followUp || a.followUpDate),
      interviewDate: isDate(a.interviewDate),
      salary: safeText(a.salary, 80),
      url: safeText(a.url || a.link || a.jobUrl, 500),
      contact: safeText(a.contact || a.contactName, 120),
      contactEmail,
      resume: safeText(a.resume || a.resumeVersion, 100),
      resumeVersionId: safeText(a.resumeVersionId, 80),
      sendConfirmedAt: !Number.isNaN(Date.parse(a.sendConfirmedAt)) ? new Date(a.sendConfirmedAt).toISOString() : "",
      nextStep: safeText(a.nextStep || a.next, 240),
      notes: safeText(a.notes, 3000),
      interviewNotes: safeText(a.interviewNotes, 3000),
      createdAt,
      updatedAt,
      history
    };
  }

  const CV_SECTION_KEYS = ["summary", "experience", "education", "skills", "certificates", "projects", "achievements"];
  const CV_TEMPLATES = ["standard", "executive", "ats", "tech-admin", "it-support", "software-qa", "engineering", "graduate", "finance", "care", "modern", "academic", "product"];
  const CV_ORDERS = {
    standard: CV_SECTION_KEYS, executive: ["summary", "achievements", "experience", "education", "skills", "certificates", "projects"],
    ats: CV_SECTION_KEYS, "tech-admin": ["summary", "skills", "experience", "projects", "education", "certificates", "achievements"],
    "it-support": ["summary", "certificates", "skills", "experience", "education", "projects", "achievements"],
    "software-qa": ["summary", "skills", "projects", "experience", "education", "certificates", "achievements"],
    engineering: ["summary", "skills", "experience", "projects", "education", "certificates", "achievements"],
    graduate: ["education", "projects", "summary", "experience", "skills", "certificates", "achievements"],
    finance: ["summary", "certificates", "experience", "achievements", "education", "skills", "projects"],
    care: ["summary", "certificates", "skills", "experience", "education", "achievements", "projects"],
    modern: ["summary", "experience", "projects", "education", "skills", "achievements", "certificates"],
    academic: ["education", "projects", "achievements", "experience", "skills", "certificates", "summary"],
    product: ["summary", "achievements", "projects", "experience", "skills", "education", "certificates"]
  };
  const emptyResume = () => ({ template: "standard", fullName: "", email: "", phone: "", city: "", headline: "", website: "", summary: "", experience: [], education: [], skillEntries: [], certificateEntries: [], skills: "", certificates: "", projects: [], achievements: [], sectionOrder: CV_ORDERS.standard.slice(), design: { font: "serif", accent: "#284b63", spacing: "standard", margins: "standard" } });
  function normalizeResume(value) {
    const source = value && typeof value === "object" ? value : {};
    const template = CV_TEMPLATES.includes(source.template) ? source.template : "standard";
    const entries = (items, fields) => Array.isArray(items) ? items.slice(0, 40).map((item) => {
      const row = item && typeof item === "object" ? item : {};
      const normalized = { id: safeText(row.id, 80) || uid() };
      fields.forEach((field) => { normalized[field] = safeText(row[field], ["duties", "details", "description"].includes(field) ? 2500 : 240); });
      if (fields.includes("current")) normalized.current = !!row.current;
      return normalized;
    }) : [];
    const listEntries = (items, legacy, prefix, maxLength = 180) => {
      const rows = Array.isArray(items) ? items : String(legacy || "").split(/\r?\n/).map((text) => text.replace(/^\s*[•*]\s*/, "").trim()).filter(Boolean).map((text) => ({ text }));
      return rows.slice(0, 100).map((item, index) => {
        const row = item && typeof item === "object" ? item : { text: item };
        return { id: safeText(row.id, 80) || `${prefix}-${index + 1}`, text: safeText(row.text ?? row.value, maxLength) };
      }).filter((item) => item.text);
    };
    const design = source.design && typeof source.design === "object" ? source.design : {};
    const accent = /^#[0-9a-f]{6}$/i.test(design.accent || "") ? design.accent.toLowerCase() : "#284b63";
    const sectionOrder = Array.isArray(source.sectionOrder) ? source.sectionOrder.filter((key, index, list) => CV_SECTION_KEYS.includes(key) && list.indexOf(key) === index) : CV_ORDERS[template].slice();
    return {
      template, fullName: safeText(source.fullName, 120), email: safeText(source.email, 254), phone: safeText(source.phone, 80), city: safeText(source.city, 120),
      headline: safeText(source.headline, 160), website: safeText(source.website, 240), summary: safeText(source.summary, 2500),
      experience: Array.isArray(source.experience) ? source.experience.slice(0, 40).map((row) => {
        const item = entries([row], ["title", "company", "location", "startDate", "endDate", "dates", "duties"])[0];
        item.current = !!(row && row.current);
        item.dutyBullets = Array.isArray(row && row.dutyBullets)
          ? row.dutyBullets.slice(0, 80).map((text) => safeText(text, 700)).filter(Boolean)
          : item.duties.split(/\r?\n/).map((text) => text.replace(/^\s*[•*]\s*/, "").trim()).filter(Boolean).slice(0, 80);
        item.duties = item.dutyBullets.join("\n");
        return item;
      }) : [],
      education: entries(source.education, ["qualification", "institution", "location", "startDate", "endDate", "dates", "details"]),
      skillEntries: listEntries(source.skillEntries, source.skills, "skill"),
      certificateEntries: listEntries(source.certificateEntries, source.certificates, "certificate"),
      skills: listEntries(source.skillEntries, source.skills, "skill").map((item) => item.text).join("\n").slice(0, 5000),
      certificates: listEntries(source.certificateEntries, source.certificates, "certificate").map((item) => item.text).join("\n").slice(0, 4000),
      projects: entries(source.projects, ["name", "link", "dates", "description"]),
      achievements: entries(source.achievements, ["title", "date", "description"]),
      sectionOrder,
      design: { font: ["serif", "sans", "modern", "mono"].includes(design.font) ? design.font : (template === "standard" || template === "finance" || template === "graduate" || template === "academic" ? "serif" : "sans"), accent, spacing: ["compact", "standard", "relaxed"].includes(design.spacing) ? design.spacing : "standard", margins: ["narrow", "standard", "wide"].includes(design.margins) ? design.margins : "standard" }
    };
  }
  function normalizeResumeLibrary(rawVersions, rawActiveId, legacyResume) {
    const now = new Date().toISOString();
    const used = new Set();
    let versions = Array.isArray(rawVersions) ? rawVersions.map((item) => {
      const row = item && typeof item === "object" ? item : {};
      let id = safeText(row.id, 80) || `cv-${uid()}`;
      if (used.has(id)) id = `cv-${uid()}`;
      used.add(id);
      const createdAt = !Number.isNaN(Date.parse(row.createdAt)) ? new Date(row.createdAt).toISOString() : now;
      const updatedAt = !Number.isNaN(Date.parse(row.updatedAt)) ? new Date(row.updatedAt).toISOString() : createdAt;
      return { id, name: safeText(row.name, 80) || "My CV", createdAt, updatedAt, resume: normalizeResume(row.resume) };
    }) : [];
    if (!versions.length) {
      const resume = normalizeResume(legacyResume);
      versions = [{ id: "legacy-cv-1", name: resume.fullName ? `${resume.fullName} CV`.slice(0, 80) : "My CV", createdAt: now, updatedAt: now, resume }];
    }
    const active = versions.find((item) => item.id === rawActiveId) || versions[0];
    return { resume: active.resume, resumeVersions: versions, activeResumeId: active.id };
  }
  function normalizeWorkspaceRecord(value) {
    const source = value && typeof value === "object" ? value : {};
    const library = normalizeResumeLibrary(source.resumeVersions, source.activeResumeId, source.resume);
    const apps = Array.isArray(source.apps) ? source.apps.map(normalizeApplication).filter((app) => app.company && app.role) : [];
    return { apps, theme: ["system", "light", "dark"].includes(source.theme) ? source.theme : "system", ...library };
  }

  function loadState(storageKey = (window.PipelineCloud ? window.PipelineCloud.currentStorageKey() : STORAGE_KEY)) {
    const fallbackTheme = (() => { try { return storageKey === STORAGE_KEY ? (localStorage.getItem(THEME_KEY) || "system") : "system"; } catch (_) { return "system"; } })();
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return normalizeWorkspaceRecord({ apps: [], theme: fallbackTheme, resume: emptyResume() });
      const parsed = JSON.parse(raw);
      const apps = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.apps) ? parsed.apps : []);
      return normalizeWorkspaceRecord({ ...(Array.isArray(parsed) ? {} : parsed), apps, theme: parsed.theme || fallbackTheme });
    } catch (_) {
      return { ...normalizeWorkspaceRecord({ apps: [], theme: fallbackTheme }), corrupted: true };
    }
  }

  // Never hydrate the unscoped legacy key before authentication and consent.
  let state = normalizeWorkspaceRecord({ apps: [], theme: "system", resume: emptyResume() });
  let activeView = "overview";
  let listMode = "list";
  let editingId = null;
  let selectedCalendarDate = todayISO();
  let calendarCursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let pendingConfirm = null;
  let pendingSend = null;
  let storageWarned = false;
  let toastCounter = 0;

  function saveState() {
    if (window.PipelineCloud && !window.PipelineCloud.canEdit()) {
      toast("Resolve the cloud sync issue before making more changes.", "error");
      return false;
    }
    const storageKey = window.PipelineCloud ? window.PipelineCloud.currentStorageKey() : STORAGE_KEY;
    try {
      const library = normalizeResumeLibrary(state.resumeVersions, state.activeResumeId, state.resume);
      state.resume = library.resume;
      state.resumeVersions = library.resumeVersions;
      state.activeResumeId = library.activeResumeId;
      localStorage.setItem(storageKey, JSON.stringify({ version: 2, theme: state.theme || "system", savedAt: new Date().toISOString(), apps: state.apps, resume: normalizeResume(state.resume), resumeVersions: state.resumeVersions, activeResumeId: state.activeResumeId }));
      if (storageKey === STORAGE_KEY) localStorage.setItem(THEME_KEY, state.theme || "system");
      const stamp = $("#save-status");
      if (stamp) stamp.textContent = `Saved on this device · ${new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date())}`;
      const settingsStamp = $("#settings-save-note");
      if (settingsStamp) settingsStamp.textContent = `Last saved ${new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date())}.`;
      if (window.PipelineCloud) window.PipelineCloud.workspaceChanged();
      return true;
    } catch (_) {
      const stamp = $("#save-status");
      if (stamp) stamp.textContent = "Browser cache unavailable";
      if (!storageWarned) {
        storageWarned = true;
        toast("Your browser could not save this change. Download a backup before leaving.", "error");
      }
      return false;
    }
  }

  function toast(message, kind = "success", actionLabel = "", actionFn = null) {
    const region = $("#toast-region");
    if (!region) return;
    const node = document.createElement("div");
    const toastId = ++toastCounter;
    node.className = `toast${kind === "error" ? " toast-error" : ""}`;
    node.dataset.toast = String(toastId);
    node.innerHTML = `${icon(kind === "error" ? "x" : "check")}<span>${esc(message)}</span>`;
    let timer = setTimeout(() => node.remove(), 5200);
    if (actionLabel && typeof actionFn === "function") {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = actionLabel;
      button.addEventListener("click", () => { clearTimeout(timer); node.remove(); actionFn(); });
      node.appendChild(button);
    }
    region.appendChild(node);
  }

  function counts() {
    const result = { total: state.apps.length };
    STATUSES.forEach((status) => { result[status] = 0; });
    state.apps.forEach((app) => {
      if (app.status === "Applied" && !isConfirmedApplied(app)) return;
      result[app.status] = (result[app.status] || 0) + 1;
    });
    return result;
  }

  function eventsFor(app) {
    if (TERMINAL.has(app.status)) return [];
    const events = [];
    if (app.deadline) events.push({ id: `${app.id}-deadline`, app, date: app.deadline, type: "deadline", label: "Application deadline" });
    if (app.interviewDate) events.push({ id: `${app.id}-interview`, app, date: app.interviewDate, type: "interview", label: "Interview" });
    if (app.followUp) events.push({ id: `${app.id}-followup`, app, date: app.followUp, type: "followup", label: "Follow up" });
    return events;
  }

  function getEvents() {
    return state.apps.flatMap(eventsFor).sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));
  }

  function allHistory() {
    return state.apps.flatMap((app) => (app.history || []).map((event) => ({ ...event, app }))).sort((a, b) => b.at.localeCompare(a.at));
  }

  function renderMetrics() {
    const c = counts();
    $("#metric-total").textContent = c.total;
    $("#metric-active").textContent = state.apps.filter((app) => ACTIVE_STATUSES.has(app.status)).length;
    const upcomingInterviews = new Set(getEvents().filter((event) => event.type === "interview" && event.date >= todayISO()).map((event) => event.app.id)).size;
    const interviewsInProcess = Array.from(INTERVIEW_STATUSES).reduce((sum, status) => sum + c[status], 0);
    $("#metric-interviews").textContent = upcomingInterviews || interviewsInProcess;
    $("#interview-metric-note").textContent = upcomingInterviews ? `${upcomingInterviews} date${upcomingInterviews === 1 ? "" : "s"} on your calendar` : `${interviewsInProcess} currently in interview stages`;
    $("#metric-offers").textContent = c.Offer;
    $("#offers-metric-note").textContent = c.Offer ? "Great things are moving" : "No offers yet";
    $("#nav-count").textContent = c.total;
    $("#pipeline-total").textContent = c.total;
    const appliedCount = state.apps.filter(isConfirmedApplied).length;
    const responded = state.apps.filter((app) => isConfirmedApplied(app) && RESPONSE_STATUSES.has(app.status)).length;
    const responseRate = appliedCount ? Math.round((responded / appliedCount) * 100) : 0;
    $("#pipeline-response").textContent = c.total ? `${responseRate}% response rate · ${responded} response${responded === 1 ? "" : "s"}` : "Add your first role to see your progress";
    const stack = $("#pipeline-stack");
    const legend = $("#pipeline-legend");
    stack.replaceChildren(); legend.replaceChildren();
    if (c.total) {
      STATUSES.forEach((status) => {
        if (!c[status]) return;
        const part = document.createElement("span");
        part.className = "pipeline-segment";
        part.style.width = `${(c[status] / c.total) * 100}%`;
        part.style.background = STATUS_COLORS[status];
        part.title = `${status}: ${c[status]}`;
        stack.appendChild(part);
        const item = document.createElement("span");
        item.className = "legend-item";
        item.innerHTML = `<i class="legend-dot" style="background:${STATUS_COLORS[status]}"></i>${esc(status)} <strong>${c[status]}</strong>`;
        legend.appendChild(item);
      });
    } else {
      const empty = document.createElement("span");
      empty.className = "legend-item"; empty.textContent = "Your stages will appear here."; legend.appendChild(empty);
    }
    const five = Math.min(c.total, 5);
    $("#momentum-count").textContent = `${five} / 5`;
    $("#momentum-text").textContent = c.total ? (c.total >= 5 ? "Momentum is building" : "One step at a time") : "Start with one application";
    $("#momentum-bar").style.width = `${Math.min(100, c.total * 20)}%`;
  }

  function companyCell(app) {
    return `<div class="company-cell">${companyMark(app.company)}<div class="company-copy"><div class="company-name">${esc(app.company)}</div><div class="company-role">${esc(app.role)}</div></div></div>`;
  }

  function applicationActions(app) {
    return `<div class="row-actions"><button class="mini-icon-button" type="button" data-act="detail" data-id="${esc(app.id)}" aria-label="View ${esc(app.company)} details" title="View details">${icon("eye")}</button><button class="mini-icon-button" type="button" data-act="edit" data-id="${esc(app.id)}" aria-label="Edit ${esc(app.company)}" title="Edit">${icon("edit")}</button><button class="mini-icon-button danger" type="button" data-act="delete" data-id="${esc(app.id)}" aria-label="Delete ${esc(app.company)}" title="Delete">${icon("trash")}</button></div>`;
  }

  function sortedApplications() {
    const query = $("#search-input").value.trim().toLowerCase();
    const filter = $("#status-filter").value;
    let list = state.apps.filter((app) => {
      if (filter !== "All" && app.status !== filter) return false;
      if (!query) return true;
      return [app.company, app.role, app.location, app.notes, app.nextStep, app.source, app.contact, app.contactEmail, app.salary, app.interviewNotes, app.workMode, app.jobType].join(" ").toLowerCase().includes(query);
    });
    const mode = $("#sort-select").value;
    if (mode === "company") list.sort((a, b) => a.company.localeCompare(b.company) || a.role.localeCompare(b.role));
    else if (mode === "applied") list.sort((a, b) => (b.applied || "").localeCompare(a.applied || "") || b.updatedAt.localeCompare(a.updatedAt));
    else if (mode === "deadline") list.sort((a, b) => (a.deadline || "9999").localeCompare(b.deadline || "9999"));
    else list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return list;
  }

  function renderRecent() {
    const body = $("#recent-body");
    const empty = $("#recent-empty");
    const list = [...state.apps].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5);
    body.innerHTML = list.map((app) => `<tr><td>${companyCell(app)}</td><td class="table-date">${esc(relativeTime(app.updatedAt))}</td><td>${statusPill(app.status)}</td><td>${applicationActions(app)}</td></tr>`).join("");
    empty.hidden = list.length > 0;
  }

  function renderApplications() {
    const list = sortedApplications();
    const body = $("#applications-body");
    const empty = $("#applications-empty");
    const total = state.apps.length;
    $("#results-summary").textContent = `${list.length} of ${total} application${total === 1 ? "" : "s"}`;
    $("#clear-search").hidden = !$("#search-input").value && $("#status-filter").value === "All";
    if (!list.length) {
      $("#list-view").hidden = true;
      $("#board-view").hidden = true;
      empty.hidden = false;
      const hasAny = total > 0;
      empty.querySelector("strong").textContent = hasAny ? "No matching applications." : "Your search starts with one good opportunity.";
      empty.querySelector("span").textContent = hasAny ? "Try another search or clear your filters." : "Add a role and keep your next step visible.";
      $("#clear-filters").hidden = !hasAny;
      return;
    }
    empty.hidden = true;
    if (listMode === "list") {
      $("#list-view").hidden = false;
      $("#board-view").hidden = true;
      body.innerHTML = list.map((app) => {
        const nextDate = [app.followUp, app.deadline, app.interviewDate].filter(Boolean).sort()[0];
        const nextText = app.nextStep || (app.interviewDate ? "Prepare for interview" : app.deadline ? "Application deadline" : app.followUp ? "Follow up" : "No next action set");
        const overdue = nextDate && nextDate < todayISO();
        return `<tr><td>${companyCell(app)}</td><td><select class="inline-stage ${stageClass(app.status)}" data-act="status" data-id="${esc(app.id)}" aria-label="Update stage for ${esc(app.company)}">${STATUSES.map((status) => `<option${status === app.status ? " selected" : ""}>${esc(status)}</option>`).join("")}</select></td><td class="table-date">${esc(dateLabel(app.applied, { day: "numeric", month: "short", year: "numeric" }))}</td><td><div class="next-action-text${overdue ? " overdue" : ""}" title="${esc(nextText)}">${esc(nextText)}${nextDate ? ` · ${esc(shortDate(nextDate))}` : ""}</div></td><td>${applicationActions(app)}</td></tr>`;
      }).join("");
    } else {
      $("#list-view").hidden = true;
      $("#board-view").hidden = false;
      $("#board-view").innerHTML = STATUSES.map((status) => {
        const cards = list.filter((app) => app.status === status);
        return `<section class="kanban-column" data-status="${esc(status)}" aria-label="${esc(status)} stage"><div class="kanban-head"><i class="legend-dot" style="background:${STATUS_COLORS[status]}"></i><strong>${esc(status)}</strong><span class="count-pill">${cards.length}</span></div><div class="kanban-cards">${cards.map((app) => {
          const nextDate = app.followUp || app.interviewDate || app.deadline;
          return `<article class="kanban-card" draggable="true" data-id="${esc(app.id)}"><div class="kanban-card-top">${companyCell(app)}<button class="icon-button" type="button" data-act="detail" data-id="${esc(app.id)}" aria-label="View ${esc(app.company)} details">${icon("eye")}</button></div><div class="kanban-meta">${app.location ? `<span>${icon("map-pin")}${esc(app.location)}</span>` : ""}${nextDate ? `<span>${icon("calendar")}Next ${esc(shortDate(nextDate))}</span>` : ""}</div><label class="kanban-stage-label">Move to stage<select class="kanban-stage-select" data-act="status" data-id="${esc(app.id)}" aria-label="Update stage for ${esc(app.company)}">${STATUSES.map((option) => `<option${option === app.status ? " selected" : ""}>${esc(option)}</option>`).join("")}</select></label>${app.nextStep ? `<div class="kanban-next">${esc(app.nextStep)}</div>` : ""}</article>`;
        }).join("") || `<div class="kanban-empty">Drop a role here</div>`}</div></section>`;
      }).join("");
    }
  }

  function actionEvents() {
    return getEvents().filter((event) => {
      const days = daysBetween(todayISO(), event.date);
      return days >= -14 && days <= 21;
    }).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  }

  function eventDescription(event) {
    if (event.type === "interview") return `Interview · ${event.app.role}`;
    if (event.type === "deadline") return `Application deadline · ${event.app.role}`;
    return `${event.app.nextStep || "Follow up"} · ${event.app.role}`;
  }

  function eventIsOverdue(event) { return event.date < todayISO(); }

  function renderFollowups() {
    const list = actionEvents();
    $("#followup-count").textContent = list.length;
    $("#followup-list").innerHTML = list.map((event) => {
      const typeText = event.type === "deadline" ? "Deadline" : event.type === "interview" ? "Interview" : "Follow-up";
      const cls = event.type === "deadline" ? "is-deadline" : event.type === "interview" ? "is-interview" : "is-follow";
      const label = eventIsOverdue(event) ? `Overdue · ${shortDate(event.date)}` : dateLabel(event.date, { day: "numeric", month: "short" });
      return `<div class="followup-item" role="button" tabindex="0" data-open-id="${esc(event.app.id)}" title="Open ${esc(event.app.company)}"><i class="followup-marker ${cls}"></i><div class="followup-copy"><strong>${esc(event.app.company)} <span class="visually-hidden">${typeText}</span></strong><span>${esc(eventDescription(event))}</span></div><span class="followup-date${eventIsOverdue(event) ? " is-overdue" : ""}">${esc(label)}</span></div>`;
    }).join("");
    $("#followup-empty").hidden = list.length > 0;
    $("#followup-list").hidden = list.length === 0;
  }

  function renderActivity() {
    const list = allHistory().slice(0, 6);
    $("#activity-list").innerHTML = list.map((event) => {
      const iconName = event.action === "Created" ? "plus" : event.action === "Stage changed" ? "chart" : event.action === "Deleted" ? "trash" : "edit";
      return `<div class="activity-item"><span class="activity-marker">${icon(iconName)}</span><div class="activity-copy"><strong>${esc(event.app.company)}</strong> · ${esc(event.description)}<small class="activity-time">${esc(relativeTime(event.at))}</small></div></div>`;
    }).join("");
    $("#activity-empty").hidden = list.length > 0;
    $("#activity-list").hidden = list.length === 0;
  }

  function renderCalendar() {
    const year = calendarCursor.getFullYear();
    const month = calendarCursor.getMonth();
    $("#calendar-month").textContent = calendarCursor.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const first = new Date(year, month, 1);
    const mondayOffset = (first.getDay() + 6) % 7;
    const start = new Date(year, month, 1 - mondayOffset);
    const events = getEvents();
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
      const dayEvents = events.filter((event) => event.date === iso);
      const classes = ["calendar-day", day.getMonth() !== month ? "is-outside" : "", iso === todayISO() ? "is-today" : "", iso === selectedCalendarDate ? "is-selected" : ""].filter(Boolean).join(" ");
      const eventMarkup = dayEvents.slice(0, 2).map((event) => `<span class="day-event event-${event.type}" title="${esc(event.label)} · ${esc(event.app.company)}">${esc(event.app.company)} · ${esc(event.type === "followup" ? "Follow-up" : event.label)}</span>`).join("") + (dayEvents.length > 2 ? `<span class="event-more">+${dayEvents.length - 2} more</span>` : "");
      cells.push(`<div class="${classes}" role="gridcell" tabindex="0" data-date="${iso}" aria-label="${esc(dateLabel(iso, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}${dayEvents.length ? `, ${dayEvents.length} event${dayEvents.length === 1 ? "" : "s"}` : ""}"><span class="day-number">${day.getDate()}</span><div class="day-events">${eventMarkup}</div></div>`);
    }
    $("#calendar-grid").innerHTML = cells.join("");
    renderAgenda();
  }

  function renderAgenda() {
    const events = getEvents();
    let list;
    let title;
    if (selectedCalendarDate && events.some((event) => event.date === selectedCalendarDate)) {
      list = events.filter((event) => event.date === selectedCalendarDate);
      title = dateLabel(selectedCalendarDate, { weekday: "long", day: "numeric", month: "long" });
    } else {
      const cutoff = new Date(); cutoff.setDate(cutoff.getDate() + 60);
      const limit = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, "0")}-${String(cutoff.getDate()).padStart(2, "0")}`;
      list = events.filter((event) => event.date >= todayISO() && event.date <= limit).slice(0, 7);
      title = "Your agenda";
    }
    $("#agenda-title").textContent = title;
    $("#agenda-count").textContent = list.length;
    $("#agenda-list").innerHTML = list.map((event) => {
      const day = new Date(`${event.date}T12:00:00`);
      const typeText = event.type === "followup" ? "Follow-up" : event.label;
      return `<div class="agenda-item" role="button" tabindex="0" data-open-id="${esc(event.app.id)}"><div class="agenda-date"><strong>${day.getDate()}</strong><span>${esc(day.toLocaleDateString(undefined, { month: "short" }))}</span></div><div class="agenda-company"><strong>${esc(event.app.company)}</strong><span>${esc(event.app.role)}</span></div><div class="agenda-title"><strong>${esc(typeText)}</strong><span>${esc(event.type === "followup" ? (event.app.nextStep || "Follow up with your contact") : event.type === "interview" ? (event.app.contact || "Prepare for the conversation") : "Application closes" )}</span></div><span class="agenda-type event-${event.type}">${esc(typeText)}</span></div>`;
    }).join("");
    $("#agenda-empty").hidden = list.length > 0;
    $("#agenda-list").hidden = list.length === 0;
  }

  function renderInsights() {
    const c = counts();
    const applied = state.apps.filter(isConfirmedApplied);
    const responded = applied.filter((app) => RESPONSE_STATUSES.has(app.status)).length;
    const interviewed = applied.filter((app) => INTERVIEW_STATUSES.has(app.status) || app.status === "Offer").length;
    const response = applied.length ? Math.round((responded / applied.length) * 100) : 0;
    const interview = applied.length ? Math.round((interviewed / applied.length) * 100) : 0;
    const offer = applied.length ? Math.round((c.Offer / applied.length) * 100) : 0;
    $("#insight-response").textContent = `${response}%`;
    $("#insight-interview").textContent = `${interview}%`;
    $("#insight-offer").textContent = `${offer}%`;
    $("#response-progress").style.width = `${response}%`;
    $("#interview-progress").style.width = `${interview}%`;
    $("#offer-progress").style.width = `${offer}%`;
    $("#funnel-list").innerHTML = STATUSES.filter((status) => status !== "Withdrawn").map((status) => {
      const width = c.total ? (c[status] / c.total) * 100 : 0;
      return `<div class="funnel-row"><span class="funnel-label"><i class="legend-dot" style="background:${STATUS_COLORS[status]}"></i>${esc(status)}</span><div class="funnel-track"><span style="width:${width}%;--funnel-color:${STATUS_COLORS[status]}"></span></div><span class="funnel-count">${c[status]}</span></div>`;
    }).join("");
    const sources = new Map();
    state.apps.forEach((app) => { if (app.source) sources.set(app.source, (sources.get(app.source) || 0) + 1); });
    const sortedSources = Array.from(sources.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const maxSource = sortedSources.length ? sortedSources[0][1] : 1;
    $("#source-list").innerHTML = sortedSources.map(([name, amount], index) => `<div class="source-row"><span class="source-rank">${index + 1}</span><span class="source-name">${esc(name)}</span><span class="source-bar"><i style="width:${Math.round(amount / maxSource * 100)}%"></i></span><span class="source-count">${amount}</span></div>`).join("");
    $("#source-empty").hidden = sortedSources.length > 0;
    $("#source-list").hidden = sortedSources.length === 0;
    const now = new Date();
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const buckets = Array.from({ length: 8 }, (_, index) => {
      const start = new Date(monday); start.setDate(start.getDate() - (7 * (7 - index)));
      const end = new Date(start); end.setDate(end.getDate() + 7);
      const startISO = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`;
      const endISO = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
      return { start, end, count: state.apps.reduce((sum, app) => sum + app.history.filter((event) => event.at.slice(0, 10) >= startISO && event.at.slice(0, 10) < endISO).length, 0) };
    });
    const max = Math.max(1, ...buckets.map((week) => week.count));
    $("#activity-chart").innerHTML = buckets.map((week) => `<div class="chart-week" title="${esc(week.start.toLocaleDateString(undefined, { day: "numeric", month: "short" }))}: ${week.count} tracked ${week.count === 1 ? "update" : "updates"}"><div class="chart-bar-wrap"><i class="chart-bar" style="height:${Math.max(3, Math.round(week.count / max * 100))}%"></i></div><span>${esc(week.start.toLocaleDateString(undefined, { day: "numeric", month: "short" }))}</span></div>`).join("");
    const overdue = getEvents().filter((event) => event.date < todayISO()).length;
    const target = $("#insight-tip-title");
    const copy = $("#insight-tip-copy");
    if (!state.apps.length) { target.textContent = "Start with a clear picture."; copy.textContent = "Add the roles you’re pursuing. Once you have a few entries, your funnel and response trends will become useful."; }
    else if (overdue) { target.textContent = `${overdue} date${overdue === 1 ? " needs" : "s need"} a check-in.`; copy.textContent = "Review overdue follow-ups, update what has changed and set a fresh next step."; }
    else if (applied.length && response < 20) { target.textContent = "Keep your next action specific."; copy.textContent = "A concise follow-up or a thoughtful new application can help you keep momentum while you wait."; }
    else { target.textContent = "You’re building real momentum."; copy.textContent = "Keep a light rhythm: track each next step, prepare before conversations and make time to reflect."; }
  }

  function renderAll() {
    applyTheme();
    renderResumeVersionOptions();
    renderMetrics();
    renderRecent();
    renderFollowups();
    renderActivity();
    renderApplications();
    renderCalendar();
    renderInsights();
    window.dispatchEvent(new Event("pipeline:workspace-rendered"));
  }

  function applyTheme() {
    const theme = state.theme || "system";
    if (theme === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
    const isDark = theme === "dark" || (theme === "system" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    const toggle = $("#theme-toggle");
    if (toggle) {
      toggle.innerHTML = icon(isDark ? "sun" : "moon");
      toggle.setAttribute("aria-label", `Switch to ${isDark ? "light" : "dark"} theme`);
      toggle.title = `Switch to ${isDark ? "light" : "dark"} theme`;
    }
    const selector = $("#theme-select");
    if (selector && selector.value !== theme) selector.value = theme;
  }

  function setView(view) {
    if (!["overview", "applications", "calendar", "insights", "resume"].includes(view)) return;
    activeView = view;
    $$(".page-view").forEach((section) => {
      const isActive = section.dataset.view === view;
      section.hidden = !isActive;
      section.classList.toggle("is-visible", isActive);
    });
    $$("[data-nav]").forEach((button) => button.classList.toggle("is-active", button.dataset.nav === view));
    const name = { overview: "Overview", applications: "Applications", calendar: "Calendar", insights: "Insights", resume: "Resume" }[view];
    $("#breadcrumb-current").textContent = name;
  }

  function populateStatusOptions() {
    $("#f-status").innerHTML = STATUSES.map((status) => `<option>${esc(status)}</option>`).join("");
    $("#status-filter").innerHTML = `<option value="All">All stages</option>${STATUSES.map((status) => `<option value="${esc(status)}">${esc(status)}</option>`).join("")}`;
  }

  function renderResumeVersionOptions(preferredId) {
    const selector = $("#f-resume-version");
    if (!selector) return;
    const previous = preferredId === undefined ? selector.value : preferredId;
    selector.innerHTML = `<option value="">No saved CV selected</option>${state.resumeVersions.map((version) => `<option value="${esc(version.id)}">${esc(version.name)}</option>`).join("")}`;
    selector.value = state.resumeVersions.some((version) => version.id === previous) ? previous : "";
  }

  function clearForm() {
    $("#app-form").reset();
    $("#f-status").value = "Ready to send";
    $("#f-priority").value = "Medium";
    $("#f-applied").value = "";
    renderResumeVersionOptions("");
    $("#form-error").hidden = true;
    [$("#f-company"), $("#f-role"), $("#f-url")].forEach((field) => field.removeAttribute("aria-invalid"));
    editingId = null;
    $("#app-dialog-title").textContent = "Add an application";
    $("#save-application").textContent = "Save application";
  }

  function openNewApplication() {
    clearForm();
    $("#app-dialog").showModal();
    setTimeout(() => $("#f-company").focus(), 50);
  }

  function openEditApplication(id) {
    const app = state.apps.find((item) => item.id === id);
    if (!app) return;
    clearForm();
    editingId = id;
    $("#app-dialog-title").textContent = "Edit application";
    $("#save-application").textContent = "Save changes";
    const values = {
      company: app.company, role: app.role, status: app.status, priority: app.priority,
      location: app.location, workMode: app.workMode, jobType: app.jobType, source: app.source,
      applied: app.applied, deadline: app.deadline, followUp: app.followUp, interviewDate: app.interviewDate,
      salary: app.salary, url: app.url, contact: app.contact, contactEmail: app.contactEmail,
      resume: app.resume, resumeVersionId: app.resumeVersionId, nextStep: app.nextStep, notes: app.notes, interviewNotes: app.interviewNotes
    };
    Object.entries(values).forEach(([name, value]) => { const field = $( `[name="${name}"]` ); if (field) field.value = value || ""; });
    $("#app-dialog").showModal();
    setTimeout(() => $("#f-company").focus(), 50);
  }

  function readApplicationForm() {
    const formData = new FormData($("#app-form"));
    const result = {};
    ["company", "role", "status", "priority", "location", "workMode", "jobType", "source", "applied", "deadline", "followUp", "interviewDate", "salary", "url", "contact", "contactEmail", "resume", "resumeVersionId", "nextStep", "notes", "interviewNotes"].forEach((key) => { result[key] = safeText(formData.get(key), key === "notes" || key === "interviewNotes" ? 3000 : 500); });
    const selectedVersion = state.resumeVersions.find((version) => version.id === result.resumeVersionId);
    if (selectedVersion) result.resume = selectedVersion.name;
    result.url = result.url ? (safeUrl(result.url) || "") : "";
    return result;
  }

  function requestSendConfirmation(payload) {
    pendingSend = payload;
    $("#send-confirmation-copy").textContent = payload.type === "form"
      ? "Only continue if you have actually pressed Send in your email app. Pipeline cannot send or verify the email. Confirming moves this role to Applied and includes it in your applied metric."
      : "Only continue if you have actually pressed Send in your email app. Pipeline cannot send or verify the email. Confirming moves this role to Applied and includes it in your applied metric.";
    $("#send-confirmation-dialog").showModal();
  }

  function saveApplicationData(data, sendConfirmedAt = "") {
    const previousApps = state.apps.map((app) => ({ ...app, history: app.history.slice() }));
    const now = new Date().toISOString();
    if (sendConfirmedAt) {
      data.status = "Applied";
      data.applied = data.applied || todayISO();
    }
    if (editingId) {
      const app = state.apps.find((item) => item.id === editingId);
      if (!app) return false;
      const previousStatus = app.status;
      Object.assign(app, data, { updatedAt: now });
      if (sendConfirmedAt) app.sendConfirmedAt = sendConfirmedAt;
      app.history.push(previousStatus !== data.status
        ? generateHistory("Stage changed", `Moved from ${previousStatus} to ${data.status}${sendConfirmedAt ? " after user confirmation" : ""}`, now)
        : generateHistory("Updated", "Updated application details", now));
      if (sendConfirmedAt) app.history.push(generateHistory("Send confirmed", "User confirmed they pressed Send; application marked Applied", now));
      app.history = app.history.slice(-35);
    } else {
      const history = [generateHistory("Created", `Added ${data.role}`, now)];
      if (sendConfirmedAt) history.push(generateHistory("Send confirmed", "User confirmed they pressed Send; application marked Applied", now));
      const app = normalizeApplication({ ...data, sendConfirmedAt, id: uid(), createdAt: now, updatedAt: now, history });
      state.apps.unshift(app);
    }
    if (!saveState()) {
      state.apps = previousApps;
      renderAll();
      const error = $("#form-error");
      if (error) { error.textContent = "This change could not be saved. Your existing records were kept; check browser storage and try again."; error.hidden = false; }
      return false;
    }
    const wasEditing = !!editingId;
    toast(wasEditing ? `Saved changes to ${data.company}.` : `${data.company} added to your pipeline.`);
    $("#app-dialog").close();
    clearForm();
    renderAll();
    return true;
  }

  function submitApplication(event) {
    event.preventDefault();
    const form = $("#app-form");
    const companyField = $("#f-company");
    const roleField = $("#f-role");
    [companyField, roleField].forEach((field) => field.removeAttribute("aria-invalid"));
    if (!companyField.value.trim() || !roleField.value.trim()) {
      const field = companyField.value.trim() ? roleField : companyField;
      $("#form-error").textContent = !companyField.value.trim() && !roleField.value.trim()
        ? "Enter a company name and job title before saving."
        : `Enter the ${field === companyField ? "company name" : "job title"} before saving.`;
      $("#form-error").hidden = false;
      field.setAttribute("aria-invalid", "true");
      field.focus();
      return;
    }
    $("#form-error").hidden = true;
    if (!form.reportValidity()) return;
    if (window.PipelineCloud && !window.PipelineCloud.canEdit()) { toast("Resolve the cloud sync issue before making more changes.", "error"); return; }
    const data = readApplicationForm();
    if (data.url && !safeUrl(data.url)) {
      $("#form-error").textContent = "Enter a valid http or https job post link.";
      $("#form-error").hidden = false;
      $("#f-url").setAttribute("aria-invalid", "true");
      $("#f-url").focus();
      return;
    }
    const existing = editingId && state.apps.find((item) => item.id === editingId);
    if (APPLIED_STATUSES.has(data.status) && !(existing && existing.sendConfirmedAt)) {
      requestSendConfirmation({ type: "form", data, editingId });
      return;
    }
    return saveApplicationData(data);
  }

  function confirmSendAction() {
    if (!pendingSend) return;
    if (window.PipelineCloud && !window.PipelineCloud.canEdit()) { pendingSend = null; $("#send-confirmation-dialog").close(); toast("Resolve the cloud sync issue before making more changes.", "error"); return; }
    const pending = pendingSend;
    pendingSend = null;
    $("#send-confirmation-dialog").close();
    const now = new Date().toISOString();
    if (pending.type === "form") {
      editingId = pending.editingId;
      saveApplicationData({ ...pending.data, status: "Applied", applied: pending.data.applied || todayISO() }, now);
      return;
    }
    const app = state.apps.find((item) => item.id === pending.id);
    if (!app) return;
    const previous = { ...app, history: app.history.slice() };
    const oldStatus = app.status;
    app.status = "Applied";
    app.applied = app.applied || todayISO();
    app.sendConfirmedAt = now;
    app.updatedAt = now;
    app.history.push(generateHistory("Stage changed", `Moved from ${oldStatus} to Applied after user confirmation`, now));
    app.history.push(generateHistory("Send confirmed", "User confirmed they pressed Send; application marked Applied", now));
    app.history = app.history.slice(-35);
    if (!saveState()) { Object.assign(app, previous); renderAll(); return; }
    renderAll();
    toast(`${app.company} marked Applied after your confirmation.`);
    if ($("#detail-dialog").open) openDetails(app.id);
  }

  function changeStatus(id, newStatus) {
    if (window.PipelineCloud && !window.PipelineCloud.canEdit()) { toast("Resolve the cloud sync issue before making more changes.", "error"); renderAll(); return; }
    const app = state.apps.find((item) => item.id === id);
    if (!app || !STATUSES.includes(newStatus) || app.status === newStatus) return;
    if (APPLIED_STATUSES.has(newStatus) && !app.sendConfirmedAt) {
      requestSendConfirmation({ type: "stage", id });
      renderAll();
      return;
    }
    const previous = { ...app, history: app.history.slice() };
    const oldStatus = app.status;
    const now = new Date().toISOString();
    app.status = newStatus;
    app.updatedAt = now;
    app.history.push(generateHistory("Stage changed", `Moved from ${oldStatus} to ${newStatus}`, now));
    app.history = app.history.slice(-35);
    if (!saveState()) { Object.assign(app, previous); renderAll(); return; }
    renderAll();
    toast(`${app.company} moved to ${newStatus}.`);
  }

  function openDetails(id) {
    const app = state.apps.find((item) => item.id === id);
    if (!app) return;
    const history = [...app.history].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
    const rows = [
      ["Location", [app.location, app.workMode].filter(Boolean).join(" · ")], ["Employment type", app.jobType], ["Source", app.source],
      ["Date applied", dateLabel(app.applied)], ["Application deadline", dateLabel(app.deadline)], ["Next follow-up", dateLabel(app.followUp)],
      ["Interview date", dateLabel(app.interviewDate)], ["Salary / range", app.salary], ["Recruiter / contact", app.contact],
      ["Contact email", app.contactEmail], ["CV version", app.resume]
    ].filter((row) => row[1] && row[1] !== "Not set");
    const url = safeUrl(app.url);
    $("#detail-content").innerHTML = `<div class="detail-content"><div class="detail-title-row">${companyMark(app.company)}<div class="detail-title-copy"><h2 id="detail-title">${esc(app.company)}</h2><p>${esc(app.role)}</p></div><button class="icon-button detail-close" type="button" data-action="close-detail" aria-label="Close details">${icon("x")}</button></div><div class="detail-status-row">${statusPill(app.status)}<span class="priority-note">${esc(app.priority)} priority</span>${url ? `<a class="text-button" href="${esc(url)}" target="_blank" rel="noopener noreferrer">View job post ${icon("arrow-up-right")}</a>` : ""}</div><section class="detail-section"><h3>Role details</h3><div class="detail-meta-grid">${rows.map(([label, value]) => `<div class="detail-meta-item"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join("") || `<div class="detail-meta-item"><span>Details</span><strong>Add more context when you’re ready.</strong></div>`}</div></section>${app.nextStep ? `<section class="detail-section"><h3>Next step</h3><div class="detail-notes">${esc(app.nextStep)}</div></section>` : ""}${app.notes ? `<section class="detail-section"><h3>Notes</h3><div class="detail-notes">${esc(app.notes)}</div></section>` : ""}${app.interviewNotes ? `<section class="detail-section"><h3>Interview prep &amp; debrief</h3><div class="detail-notes">${esc(app.interviewNotes)}</div></section>` : ""}<section class="detail-section"><h3>Activity history</h3><div class="detail-history">${history.map((item) => `<div class="detail-history-item"><span class="activity-marker">${icon(item.action === "Created" ? "plus" : item.action === "Stage changed" ? "chart" : "edit")}</span><span>${esc(item.description)}<small>${esc(dateLabel(item.at.slice(0, 10), { day: "numeric", month: "short", year: "numeric" }))} · ${esc(new Date(item.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }))}</small></span></div>`).join("")}</div></section><div class="detail-actions"><button class="button button-primary" type="button" data-act="edit-from-detail" data-id="${esc(app.id)}">${icon("edit")}Edit application</button><button class="button button-secondary" type="button" data-act="delete-from-detail" data-id="${esc(app.id)}">${icon("trash")}Delete</button></div></div>`;
    if (!app.sendConfirmedAt) {
      const panel = document.createElement("section");
      panel.className = "detail-section send-workflow-panel";
      const title = document.createElement("h3"); title.textContent = "Application email";
      const note = document.createElement("p");
      note.className = "detail-notes";
      note.textContent = "Pipeline cannot send or verify email. Prepare a draft in your email app, attach the downloaded formatted CV PDF yourself, press Send there, then return and confirm below.";
      const prepare = document.createElement("button");
      prepare.type = "button"; prepare.className = "button button-secondary";
      prepare.dataset.act = "prepare-email"; prepare.dataset.id = app.id;
      prepare.textContent = "Prepare email + download CV PDF";
      const confirm = document.createElement("button");
      confirm.type = "button"; confirm.className = "button button-primary";
      confirm.dataset.act = "confirm-sent"; confirm.dataset.id = app.id;
      confirm.textContent = "I pressed Send";
      const actions = document.createElement("div"); actions.className = "detail-actions";
      actions.append(prepare, confirm);
      panel.append(title, note, actions);
      const detailRoot = $("#detail-content").firstElementChild;
      detailRoot.insertBefore(panel, detailRoot.querySelector(".detail-actions"));
    }
    $("#detail-dialog").showModal();
  }

  function prepareApplicationEmail(id) {
    const app = state.apps.find((item) => item.id === id);
    if (!app) return;
    if (app.status !== "Ready to send") { toast("Move this role to Ready to send before preparing its email.", "error"); return; }
    if (!app.contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(app.contactEmail)) { toast("Add a valid contact email before preparing the draft.", "error"); return; }
    const linked = app.resumeVersionId ? state.resumeVersions.find((item) => item.id === app.resumeVersionId) : state.resumeVersions.find((item) => item.id === state.activeResumeId);
    if (!linked || !resumeHasContent(linked.resume) || !window.PipelineResumeExport?.downloadPDF) { toast("Select and complete a saved CV version before preparing the application email.", "error"); return; }
    window.PipelineResumeExport.downloadPDF(linked.resume);
    const subject = `Application for ${app.role} at ${app.company}`;
    const body = `Dear Hiring Team,\n\nPlease find my CV attached for your consideration for the ${app.role} position at ${app.company}.\n\nKind regards`;
    const mailto = `mailto:${app.contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    toast("Formatted CV PDF downloaded. Attach it in your email app; Pipeline cannot attach or verify delivery.");
    window.location.href = mailto;
  }

  function requestDelete(id) {
    const app = state.apps.find((item) => item.id === id);
    if (!app) return;
    pendingConfirm = { type: "delete-one", id };
    $("#confirm-title").textContent = `Delete ${app.company}?`;
    $("#confirm-copy").textContent = "This application and its notes will be removed from this browser. You can undo this action immediately after deleting.";
    $("#confirm-clear").textContent = "Delete application";
    $("#confirm-dialog").showModal();
  }

  function requestClearAll() {
    if (!state.apps.length) { toast("There are no applications to clear.", "error"); return; }
    pendingConfirm = { type: "clear-all" };
    $("#confirm-title").textContent = "Clear all applications?";
    $("#confirm-copy").textContent = "This removes your locally saved job applications from this browser. Download a backup first if you may need them later.";
    $("#confirm-clear").textContent = "Clear everything";
    $("#confirm-dialog").showModal();
  }

  function confirmAction() {
    if (!pendingConfirm) return;
    if (window.PipelineCloud && !window.PipelineCloud.canEdit()) { pendingConfirm = null; $("#confirm-dialog").close(); toast("Resolve the cloud sync issue before making more changes.", "error"); return; }
    $("#confirm-dialog").close();
    if (pendingConfirm.type === "delete-one") {
      const index = state.apps.findIndex((app) => app.id === pendingConfirm.id);
      if (index < 0) return;
      const [removed] = state.apps.splice(index, 1);
      saveState(); renderAll();
      toast(`${removed.company} removed.`, "success", "Undo", () => { state.apps.splice(Math.min(index, state.apps.length), 0, removed); saveState(); renderAll(); toast("Application restored."); });
      if ($("#detail-dialog").open) $("#detail-dialog").close();
    } else if (pendingConfirm.type === "clear-all") {
      const previous = state.apps.slice();
      state.apps = [];
      saveState(); renderAll();
      toast("Your tracker is clear.", "success", "Undo", () => { state.apps = previous; saveState(); renderAll(); toast("Applications restored."); });
      if ($("#detail-dialog").open) $("#detail-dialog").close();
    }
    pendingConfirm = null;
  }

  function downloadFile(name, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = name;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const CSV_FIELDS = [
    ["Company", "company"], ["Role", "role"], ["Status", "status"], ["Priority", "priority"],
    ["Location", "location"], ["Work arrangement", "workMode"], ["Employment type", "jobType"],
    ["Source", "source"], ["Date applied", "applied"], ["Send confirmed at", "sendConfirmedAt"], ["Deadline", "deadline"],
    ["Follow-up date", "followUp"], ["Interview date", "interviewDate"], ["Salary", "salary"],
    ["Contact", "contact"], ["Contact email", "contactEmail"], ["CV version", "resume"], ["CV version ID", "resumeVersionId"],
    ["Job URL", "url"], ["Next step", "nextStep"], ["Notes", "notes"], ["Interview notes", "interviewNotes"]
  ];
  function csvValue(value) {
    let text = String(value == null ? "" : value);
    if (/^\s*[=+@\-]/.test(text) || /^'\s*[=+@\-]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }
  function exportCsv() {
    if (!state.apps.length) { toast("Add an application before exporting CSV.", "error"); return; }
    const rows = [CSV_FIELDS.map(([label]) => csvValue(label)).join(",")];
    state.apps.forEach((app) => rows.push(CSV_FIELDS.map(([, key]) => csvValue(app[key])).join(",")));
    downloadFile("pipeline-applications.csv", `\uFEFF${rows.join("\r\n")}`, "text/csv;charset=utf-8");
    toast("CSV downloaded. It’s ready for a spreadsheet or backup.");
  }

  function parseCsv(text) {
    const input = String(text || "").replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let cell = "";
    let state = "field";
    const pushRow = () => {
      row.push(cell);
      if (row.some((value) => String(value).trim() !== "")) rows.push(row);
      row = [];
      cell = "";
      state = "field";
    };
    for (let i = 0; i < input.length; i++) {
      const char = input[i];
      if (state === "quoted") {
        if (char === '"' && input[i + 1] === '"') { cell += '"'; i++; }
        else if (char === '"') state = "after-quote";
        else cell += char;
        continue;
      }
      if (state === "after-quote") {
        if (char === ",") { row.push(cell); cell = ""; state = "field"; }
        else if (char === "\n" || char === "\r") { pushRow(); if (char === "\r" && input[i + 1] === "\n") i++; }
        else throw new Error("The CSV has unexpected text after a quoted field.");
        continue;
      }
      if (char === '"') {
        if (cell.length) throw new Error("The CSV has a quote in an unquoted field.");
        state = "quoted";
      } else if (char === ",") { row.push(cell); cell = ""; }
      else if (char === "\n" || char === "\r") { pushRow(); if (char === "\r" && input[i + 1] === "\n") i++; }
      else cell += char;
    }
    if (state === "quoted") throw new Error("The CSV contains an unclosed quote.");
    if (cell.length || row.length) pushRow();
    return rows;
  }

  function undoSpreadsheetEscape(value) {
    const text = String(value == null ? "" : value);
    if (/^''\s*[=+@\-]/.test(text)) return text.slice(1);
    if (/^'\s*[=+@\-]/.test(text)) return text.slice(1);
    return text;
  }

  function normalizeHeader(value) { return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
  const HEADER_MAP = {
    company: "company", companyname: "company", role: "role", title: "role", jobtitle: "role",
    status: "status", stage: "status", priority: "priority", location: "location", workarrangement: "workMode", workmode: "workMode", employmenttype: "jobType", jobtype: "jobType",
    source: "source", applicationdate: "applied", dateapplied: "applied", applied: "applied", sendconfirmedat: "sendConfirmedAt", sendconfirmed: "sendConfirmedAt", deadline: "deadline", applicationdeadline: "deadline", followup: "followUp", followupdate: "followUp", interviewdate: "interviewDate", salary: "salary", salaryrange: "salary", contact: "contact", recruiter: "contact", contactname: "contact", contactemail: "contactEmail", email: "contactEmail", cvversion: "resume", resumeversion: "resume", cvversionid: "resumeVersionId", resumeversionid: "resumeVersionId", joburl: "url", link: "url", joblink: "url", nextstep: "nextStep", nextaction: "nextStep", notes: "notes", interviewnotes: "interviewNotes", interviewprep: "interviewNotes"
  };
  function resumeHasContent(resume) {
    return !!(resume && [resume.fullName, resume.email, resume.phone, resume.city, resume.headline, resume.website, resume.summary, resume.skills, resume.certificates].some((value) => String(value || "").trim())
      || resume && [resume.experience, resume.education, resume.projects, resume.achievements].some((items) => Array.isArray(items) && items.some((item) => item && Object.values(item).some((value) => String(value || "").trim()))));
  }
  function mergeResumeBundle(bundle) {
    const current = state.resumeVersions.slice();
    const byId = new Map(current.map((version) => [version.id, version]));
    const idMap = new Map();
    const sourceVersions = Array.isArray(bundle && bundle.resumeVersions) ? bundle.resumeVersions : (bundle && bundle.resume && typeof bundle.resume === "object" ? [{ id: "backup-cv-1", name: "Restored CV", resume: bundle.resume }] : []);
    let added = 0; let skipped = 0;
    sourceVersions.forEach((item, index) => {
      const row = item && typeof item === "object" ? item : {};
      const originalId = safeText(row.id, 80) || `backup-cv-${index + 1}`;
      const resume = normalizeResume(row.resume || row);
      const existing = byId.get(originalId);
      if (existing && JSON.stringify(existing.resume) === JSON.stringify(resume)) { idMap.set(originalId, existing.id); return; }
      if (current.length >= 30) { skipped++; return; }
      let id = originalId;
      if (existing || byId.has(id)) id = `cv-${uid()}`;
      const createdAt = !Number.isNaN(Date.parse(row.createdAt)) ? new Date(row.createdAt).toISOString() : new Date().toISOString();
      const updatedAt = !Number.isNaN(Date.parse(row.updatedAt)) ? new Date(row.updatedAt).toISOString() : createdAt;
      const version = { id, name: safeText(row.name, 80) || "Restored CV", createdAt, updatedAt, resume };
      current.push(version); byId.set(id, version); idMap.set(originalId, id); added++;
    });
    const requestedActiveId = safeText(bundle && bundle.activeResumeId, 80);
    const mappedActiveId = idMap.get(requestedActiveId);
    const currentActive = current.find((version) => version.id === state.activeResumeId) || current[0];
    const activeResumeId = !resumeHasContent(currentActive && currentActive.resume) && mappedActiveId ? mappedActiveId : (currentActive && currentActive.id || current[0].id);
    return { resumeVersions: current, activeResumeId, idMap, added, skipped };
  }
  function mergeImported(items, importedBundle = null) {
    if (window.PipelineCloud && !window.PipelineCloud.canEdit()) return { added: 0, skipped: 0, saved: false, error: "Resolve the cloud sync issue before importing changes." };
    const existing = new Set(state.apps.map((app) => `${app.company.toLowerCase()}|${app.role.toLowerCase()}|${app.applied || ""}`));
    const previousApps = state.apps;
    const previousLibrary = { resume: state.resume, resumeVersions: state.resumeVersions, activeResumeId: state.activeResumeId };
    const library = importedBundle ? mergeResumeBundle(importedBundle) : { resumeVersions: state.resumeVersions, activeResumeId: state.activeResumeId, idMap: new Map(), added: 0, skipped: 0 };
    const importedApps = state.apps.slice();
    const ids = new Set(state.apps.map((app) => String(app.id)));
    let added = 0; let skipped = 0;
    items.forEach((source) => {
      const app = normalizeApplication(source);
      if (library.idMap.has(app.resumeVersionId)) app.resumeVersionId = library.idMap.get(app.resumeVersionId);
      else if (app.resumeVersionId && (importedBundle || !library.resumeVersions.some((version) => version.id === app.resumeVersionId))) app.resumeVersionId = null;
      if (!app.company || !app.role) { skipped++; return; }
      const key = `${app.company.toLowerCase()}|${app.role.toLowerCase()}|${app.applied || ""}`;
      if (existing.has(key)) { skipped++; return; }
      existing.add(key);
      if (ids.has(String(app.id))) app.id = `app-${uid()}`;
      ids.add(String(app.id));
      if (!app.history.length) app.history = [generateHistory("Created", "Imported into Pipeline")];
      importedApps.unshift(app); added++;
    });
    const resumeImported = library.added > 0;
    if (!added && !resumeImported) return { added, skipped, saved: true, resumeImported: false, resumeVersionsAdded: 0, resumeVersionsSkipped: library.skipped || 0 };
    state.apps = importedApps;
    state.resumeVersions = library.resumeVersions;
    state.activeResumeId = library.activeResumeId;
    state.resume = state.resumeVersions.find((version) => version.id === state.activeResumeId).resume;
    if (!saveState()) {
      state.apps = previousApps;
      Object.assign(state, previousLibrary);
      renderAll();
      return { added: 0, skipped, saved: false, resumeVersionsSkipped: library.skipped || 0, error: "The import could not be saved. Your existing records were kept." };
    }
    renderAll();
    return { added, skipped, saved: true, resumeImported, resumeVersionsAdded: library.added, resumeVersionsSkipped: library.skipped || 0 };
  }

  function importCsvFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rows = parseCsv(String(reader.result || ""));
        if (!rows.length) throw new Error("No rows found.");
        const first = rows[0].map(normalizeHeader);
        const isHeader = first.some((header) => ["company", "companyname", "role", "jobtitle"].includes(header));
        const result = [];
        if (isHeader) {
          const map = first.map((header) => HEADER_MAP[header] || "");
          for (const row of rows.slice(1)) {
            const record = {};
            map.forEach((key, index) => { if (key && row[index] != null) record[key] = undoSpreadsheetEscape(row[index]); });
            result.push(record);
          }
        } else {
          // Backwards compatible with the original tracker CSV export.
          rows.forEach((row) => result.push({ company: undoSpreadsheetEscape(row[0]), role: undoSpreadsheetEscape(row[1]), location: undoSpreadsheetEscape(row[2]), status: undoSpreadsheetEscape(row[3]), priority: undoSpreadsheetEscape(row[4]), applied: undoSpreadsheetEscape(row[5]), deadline: undoSpreadsheetEscape(row[6]), nextStep: undoSpreadsheetEscape(row[7]), url: undoSpreadsheetEscape(row[8]), notes: undoSpreadsheetEscape(row[9]) }));
        }
        if (!result.length) throw new Error("No application rows were found in this CSV.");
        const report = mergeImported(result);
        if (!report.saved) { toast(report.error || "The CSV could not be imported.", "error"); return; }
        if (report.added) toast(`Imported ${report.added} application${report.added === 1 ? "" : "s"}${report.skipped ? ` · skipped ${report.skipped} empty or duplicate row${report.skipped === 1 ? "" : "s"}` : ""}. Existing records were kept.`);
        else if (report.skipped) toast("No new records were imported. Existing entries were left unchanged.", "error");
        else toast("No application rows were found in this CSV.", "error");
      } catch (error) { toast(error && error.message ? error.message : "This file could not be read as a tracker CSV.", "error"); }
    };
    reader.onerror = () => toast("Could not read that CSV file.", "error");
    reader.readAsText(file);
  }

  function exportBackup() {
    const backup = { app: "Pipeline", schemaVersion: 2, exportedAt: new Date().toISOString(), apps: state.apps, resume: normalizeResume(state.resume), resumeVersions: state.resumeVersions, activeResumeId: state.activeResumeId };
    downloadFile(`pipeline-backup-${todayISO()}.json`, JSON.stringify(backup, null, 2), "application/json");
    toast("Full backup downloaded. Keep it somewhere safe.");
  }

  function importBackupFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ""));
        const source = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.apps) ? parsed.apps : null;
        if (!source) throw new Error("That file isn’t a Pipeline backup.");
        const resumeBackup = !Array.isArray(parsed) && (Array.isArray(parsed.resumeVersions) || (parsed.resume && typeof parsed.resume === "object"))
          ? { resume: parsed.resume, resumeVersions: parsed.resumeVersions, activeResumeId: parsed.activeResumeId } : null;
        const importResume = resumeBackup && window.confirm("This backup contains saved CV data. Add its versions to this workspace? Existing CVs and applications will be kept.");
        const report = mergeImported(source, importResume ? resumeBackup : null);
        if (!report.saved) { toast(report.error || "The backup could not be restored.", "error"); return; }
        if (report.added || report.resumeImported) toast(`Backup merged${report.added ? ` · ${report.added} application${report.added === 1 ? "" : "s"} added` : ""}${report.skipped ? ` · ${report.skipped} applications skipped as duplicates or invalid` : ""}${report.resumeVersionsAdded ? ` · ${report.resumeVersionsAdded} CV version${report.resumeVersionsAdded === 1 ? "" : "s"} added` : ""}${report.resumeVersionsSkipped ? ` · ${report.resumeVersionsSkipped} CV version${report.resumeVersionsSkipped === 1 ? "" : "s"} not imported (version limit)` : ""}. Existing records were kept.`);
        else if (report.skipped || report.resumeVersionsSkipped) toast(`No new records were restored${report.resumeVersionsSkipped ? ` · ${report.resumeVersionsSkipped} CV version${report.resumeVersionsSkipped === 1 ? "" : "s"} not imported (version limit)` : ""}. Your existing data was not changed.`, "error");
        else toast("The backup contains no application records to restore.", "error");
      } catch (error) { toast(error && error.message ? error.message : "The backup could not be read.", "error"); }
    };
    reader.onerror = () => toast("Could not read that backup file.", "error");
    reader.readAsText(file);
  }

  function handleAppAction(action, id) {
    if (action === "detail") openDetails(id);
    else if (action === "edit" || action === "edit-from-detail") { if ($("#detail-dialog").open) $("#detail-dialog").close(); openEditApplication(id); }
    else if (action === "delete" || action === "delete-from-detail") requestDelete(id);
    else if (action === "prepare-email") prepareApplicationEmail(id);
    else if (action === "confirm-sent") requestSendConfirmation({ type: "stage", id });
  }

  function handleGlobalClick(event) {
    const nav = event.target.closest("[data-nav]");
    if (nav) { event.preventDefault(); setView(nav.dataset.nav); return; }
    const appAction = event.target.closest("[data-act]");
    if (appAction) { handleAppAction(appAction.dataset.act, appAction.dataset.id); return; }
    const openApp = event.target.closest("[data-open-id]");
    if (openApp) { openDetails(openApp.dataset.openId); return; }
    const actionButton = event.target.closest("[data-action]");
    if (!actionButton) return;
    switch (actionButton.dataset.action) {
      case "new": openNewApplication(); break;
      case "settings": $("#settings-dialog").showModal(); break;
      case "account": window.PipelineCloud?.openAccount(); break;
      case "migrate-local": window.PipelineCloud?.openMigration(); break;
      case "sign-out": window.PipelineCloud?.signOut(); break;
      case "reload-cloud": window.PipelineCloud?.reloadCloudVersion(); break;
      case "close-migration": $("#migration-dialog").close(); break;
      case "close-app": $("#app-dialog").close(); break;
      case "close-settings": $("#settings-dialog").close(); break;
      case "close-detail": $("#detail-dialog").close(); break;
      case "close-confirm": $("#confirm-dialog").close(); pendingConfirm = null; break;
      case "close-send-confirmation": $("#send-confirmation-dialog").close(); pendingSend = null; break;
      case "export-csv": exportCsv(); break;
      case "backup-export": exportBackup(); break;
      case "backup-import": $("#json-input").click(); break;
      case "import-csv": $("#csv-input").click(); break;
      case "clear-all": requestClearAll(); break;
    }
  }

  function handleCalendarClick(event) {
    const cell = event.target.closest("[data-date]");
    if (!cell) return;
    selectedCalendarDate = cell.dataset.date;
    const date = new Date(`${selectedCalendarDate}T12:00:00`);
    calendarCursor = new Date(date.getFullYear(), date.getMonth(), 1);
    renderCalendar();
  }

  function handleStatusChange(event) {
    const select = event.target.closest('select[data-act="status"]');
    if (!select) return;
    const id = select.dataset.id;
    const newStatus = select.value;
    select.className = select.classList.contains("kanban-stage-select")
      ? `kanban-stage-select ${stageClass(newStatus)}`
      : `inline-stage ${stageClass(newStatus)}`;
    changeStatus(id, newStatus);
  }

  function installBoardDragDrop() {
    const board = $("#board-view");
    board.addEventListener("dragstart", (event) => {
      const card = event.target.closest(".kanban-card");
      if (!card) return;
      event.dataTransfer.setData("text/plain", card.dataset.id);
      event.dataTransfer.effectAllowed = "move";
      card.classList.add("dragging");
    });
    board.addEventListener("dragend", (event) => {
      const card = event.target.closest(".kanban-card");
      if (card) card.classList.remove("dragging");
      $$(".kanban-column", board).forEach((column) => column.classList.remove("is-drop-target"));
    });
    board.addEventListener("dragover", (event) => {
      const column = event.target.closest(".kanban-column");
      if (!column) return;
      event.preventDefault();
      column.classList.add("is-drop-target");
      event.dataTransfer.dropEffect = "move";
    });
    board.addEventListener("dragleave", (event) => {
      const column = event.target.closest(".kanban-column");
      if (column && !column.contains(event.relatedTarget)) column.classList.remove("is-drop-target");
    });
    board.addEventListener("drop", (event) => {
      const column = event.target.closest(".kanban-column");
      if (!column) return;
      event.preventDefault();
      const id = event.dataTransfer.getData("text/plain");
      changeStatus(id, column.dataset.status);
    });
  }

  function bindEvents() {
    document.addEventListener("click", handleGlobalClick);
    $("#app-form").addEventListener("submit", submitApplication);
    [$("#f-company"), $("#f-role"), $("#f-url")].forEach((field) => field.addEventListener("input", () => {
      field.removeAttribute("aria-invalid");
      if (!$("#f-company").value.trim() || !$("#f-role").value.trim()) return;
      $("#form-error").hidden = true;
    }));
    $("#f-resume-version").addEventListener("change", (event) => {
      const version = state.resumeVersions.find((item) => item.id === event.target.value);
      $("#f-resume").value = version ? version.name : "";
    });
    $("#applications-body").addEventListener("change", handleStatusChange);
    $("#board-view").addEventListener("change", handleStatusChange);
    $("#search-input").addEventListener("input", renderApplications);
    $("#status-filter").addEventListener("change", renderApplications);
    $("#sort-select").addEventListener("change", renderApplications);
    $("#clear-search").addEventListener("click", () => { $("#search-input").value = ""; $("#status-filter").value = "All"; renderApplications(); });
    $("#clear-filters").addEventListener("click", () => { $("#search-input").value = ""; $("#status-filter").value = "All"; renderApplications(); });
    $("#calendar-grid").addEventListener("click", handleCalendarClick);
    $("#calendar-grid").addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); handleCalendarClick(event); } });
    $("#calendar-prev").addEventListener("click", () => { calendarCursor = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth() - 1, 1); selectedCalendarDate = ""; renderCalendar(); });
    $("#calendar-next").addEventListener("click", () => { calendarCursor = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth() + 1, 1); selectedCalendarDate = ""; renderCalendar(); });
    $("#calendar-today").addEventListener("click", () => { calendarCursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1); selectedCalendarDate = todayISO(); renderCalendar(); });
    $$(".view-toggle-btn").forEach((button) => button.addEventListener("click", () => { listMode = button.dataset.mode; $$(".view-toggle-btn").forEach((item) => { item.classList.toggle("is-selected", item === button); item.setAttribute("aria-pressed", item === button ? "true" : "false"); }); renderApplications(); }));
    $("#theme-toggle").addEventListener("click", () => { if (window.PipelineCloud && !window.PipelineCloud.canEdit()) { toast("Resolve the cloud sync issue before making more changes.", "error"); return; } state.theme = (state.theme === "dark" || (state.theme === "system" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches)) ? "light" : "dark"; saveState(); applyTheme(); });
    $("#theme-select").addEventListener("change", (event) => { if (window.PipelineCloud && !window.PipelineCloud.canEdit()) { toast("Resolve the cloud sync issue before making more changes.", "error"); return; } state.theme = event.target.value; saveState(); applyTheme(); toast("Appearance preference saved."); });
    $("#confirm-clear").addEventListener("click", confirmAction);
    $("#confirm-send").addEventListener("click", confirmSendAction);
    $("#send-confirmation-dialog").addEventListener("close", () => { pendingSend = null; });
    $("#csv-input").addEventListener("change", (event) => { const file = event.target.files && event.target.files[0]; event.target.value = ""; if (file) importCsvFile(file); });
    $("#json-input").addEventListener("change", (event) => { const file = event.target.files && event.target.files[0]; event.target.value = ""; if (file) importBackupFile(file); });
    installBoardDragDrop();
    document.addEventListener("keydown", (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setView("applications"); $("#search-input").focus(); }
      if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName) && !$("dialog[open]")) { event.preventDefault(); setView("applications"); $("#search-input").focus(); }
      if (event.key.toLowerCase() === "n" && !event.metaKey && !event.ctrlKey && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName) && !$("dialog[open]")) { event.preventDefault(); openNewApplication(); }
    });
    window.addEventListener("storage", (event) => {
      if (event.key === STORAGE_KEY && (!window.PipelineCloud || window.PipelineCloud.isLocalMode())) { state = loadState(STORAGE_KEY); renderAll(); toast("Tracker updated in another tab."); }
      if (event.key === THEME_KEY && (!window.PipelineCloud || window.PipelineCloud.isLocalMode())) { state.theme = event.newValue || "system"; applyTheme(); }
    });
    if (window.matchMedia) window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if (state.theme === "system") applyTheme(); });
  }

  function addJobToTracker(job) {
    const shell = $("#app-shell");
    if (!shell || shell.classList.contains("is-locked")) return { ok: false, reason: "locked" };
    if (window.PipelineCloud && !window.PipelineCloud.canEdit()) return { ok: false, reason: "sync-blocked" };
    const company = safeText(job && job.company, 120);
    const role = safeText(job && job.role, 140);
    const url = safeUrl(job && job.url);
    if (!company || !role || !url) return { ok: false, reason: "invalid" };
    const duplicate = state.apps.some((app) => app.company.toLocaleLowerCase() === company.toLocaleLowerCase()
      && app.role.toLocaleLowerCase() === role.toLocaleLowerCase()
      && safeUrl(app.url) === url);
    if (duplicate) return { ok: false, reason: "duplicate" };
    const now = new Date().toISOString();
    const app = normalizeApplication({
      company,
      role,
      status: "Saved",
      priority: "Medium",
      location: safeText(job.location, 120),
      jobType: safeText(job.jobType, 60),
      source: "Jobicy",
      url,
      createdAt: now,
      updatedAt: now,
      history: [generateHistory("Created", `Saved Jobicy listing: ${role}`, now)]
    });
    state.apps.unshift(app);
    if (!saveState()) {
      state.apps.shift();
      renderAll();
      return { ok: false, reason: "save-failed" };
    }
    renderAll();
    return { ok: true, id: app.id };
  }

  function init() {
    populateStatusOptions();
    const date = new Date();
    $("#today-label").textContent = date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
    if (state.corrupted) toast("Saved data could not be read. Import a recent JSON backup if you have one.", "error");
    bindEvents();
    renderAll();
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
      navigator.serviceWorker.register("./service-worker.js", { updateViaCache: "none" })
        .then((registration) => registration.update())
        .catch(() => { /* offline support is an enhancement, not a blocker */ });
    }
    if (window.PipelineCloud) {
      window.PipelineCloud.init({
        setWorkspace(workspace) {
          state = normalizeWorkspaceRecord(workspace);
        },
        renderAll,
        loadState,
        getWorkspace: () => ({ apps: state.apps, theme: state.theme || "system", resume: normalizeResume(state.resume), resumeVersions: state.resumeVersions, activeResumeId: state.activeResumeId }),
        saveState,
        normalizeApplication,
        normalizeWorkspaceRecord,
        newId: uid,
        generateHistory,
        toast
      });
    }
  }

  window.PipelineApp = Object.freeze({
    addJobToTracker,
    getResume: () => normalizeResume(state.resume),
    getResumeVersions: () => state.resumeVersions.map((version) => ({ ...version, resume: normalizeResume(version.resume) })),
    getActiveResumeId: () => state.activeResumeId,
    setActiveResumeVersion(id) {
      const shell = $("#app-shell");
      if (!shell || shell.classList.contains("is-locked") || !id || !state.resumeVersions.some((version) => version.id === id) || (window.PipelineCloud && !window.PipelineCloud.canEdit())) return false;
      const previous = { resume: state.resume, activeResumeId: state.activeResumeId };
      const version = state.resumeVersions.find((item) => item.id === id);
      state.activeResumeId = id;
      state.resume = normalizeResume(version.resume);
      if (!saveState()) { Object.assign(state, previous); return false; }
      renderAll(); return true;
    },
    saveResume(value, id) {
      const shell = $("#app-shell");
      if (!shell || shell.classList.contains("is-locked") || (window.PipelineCloud && !window.PipelineCloud.canEdit())) return false;
      const targetId = id || state.activeResumeId;
      const version = state.resumeVersions.find((item) => item.id === targetId);
      if (!version || targetId !== state.activeResumeId) return false;
      const previous = { resume: normalizeResume(state.resume), resumeVersions: state.resumeVersions.map((item) => ({ ...item, resume: normalizeResume(item.resume) })) };
      const normalized = normalizeResume(value);
      version.resume = normalized; version.updatedAt = new Date().toISOString(); state.resume = normalized;
      if (!saveState()) { state.resume = previous.resume; state.resumeVersions = previous.resumeVersions; return false; }
      return true;
    },
    createResumeVersion(name, sourceId) {
      const shell = $("#app-shell");
      if (!shell || shell.classList.contains("is-locked") || (window.PipelineCloud && !window.PipelineCloud.canEdit()) || state.resumeVersions.length >= 30) return null;
      const source = state.resumeVersions.find((version) => version.id === (sourceId || state.activeResumeId));
      if (!source) return null;
      const previous = { resume: state.resume, resumeVersions: state.resumeVersions, activeResumeId: state.activeResumeId };
      const now = new Date().toISOString();
      const version = { id: `cv-${uid()}`, name: safeText(name, 80) || "My CV", createdAt: now, updatedAt: now, resume: normalizeResume(JSON.parse(JSON.stringify(source.resume))) };
      state.resumeVersions = [...state.resumeVersions, version]; state.activeResumeId = version.id; state.resume = version.resume;
      if (!saveState()) { Object.assign(state, previous); return null; }
      renderAll(); return { ...version, resume: normalizeResume(version.resume) };
    },
    renameResumeVersion(id, name) {
      const shell = $("#app-shell");
      if (!shell || shell.classList.contains("is-locked") || (window.PipelineCloud && !window.PipelineCloud.canEdit())) return null;
      const version = state.resumeVersions.find((item) => item.id === id);
      const cleanName = safeText(name, 80);
      if (!version || !cleanName) return null;
      const previousName = version.name; const previousUpdatedAt = version.updatedAt; version.name = cleanName; version.updatedAt = new Date().toISOString();
      if (!saveState()) { version.name = previousName; version.updatedAt = previousUpdatedAt; return null; }
      renderAll(); return { ...version, resume: normalizeResume(version.resume) };
    },
    deleteResumeVersion(id) {
      const shell = $("#app-shell");
      if (!shell || shell.classList.contains("is-locked") || (window.PipelineCloud && !window.PipelineCloud.canEdit()) || state.resumeVersions.length <= 1) return false;
      const index = state.resumeVersions.findIndex((item) => item.id === id);
      if (index < 0) return false;
      const deleted = state.resumeVersions[index];
      const previous = { resume: state.resume, resumeVersions: state.resumeVersions, activeResumeId: state.activeResumeId, apps: state.apps };
      state.resumeVersions = state.resumeVersions.filter((item) => item.id !== id);
      state.apps = state.apps.map((app) => app.resumeVersionId === id ? { ...app, resumeVersionId: null, resume: app.resume || deleted.name } : app);
      if (state.activeResumeId === id) state.activeResumeId = state.resumeVersions[Math.min(index, state.resumeVersions.length - 1)].id;
      state.resume = state.resumeVersions.find((item) => item.id === state.activeResumeId).resume;
      if (!saveState()) { Object.assign(state, previous); return false; }
      renderAll(); return true;
    },
    getApplicationsForResume(id) { return state.apps.filter((app) => app.resumeVersionId === id).length; },
    getAppliedCount() { return state.apps.filter(isConfirmedApplied).length; },
    navigateTo: setView
  });
  init();
})();

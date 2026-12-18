(function (root) {
  "use strict";

  const API_URL = "https://jobicy.com/api/jobs?count=100";
  const CACHE_KEY = "pipeline-jobicy-cache-v1";
  const CACHE_VERSION = 1;
  const MAX_JOBS = 100;
  const REQUEST_TIMEOUT_MS = 12000;

  function cleanText(value, max = 300) {
    return String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
  }

  function safeApplyUrl(value) {
    const raw = cleanText(value, 1000);
    if (!raw) return "";
    try {
      const url = new URL(raw);
      const host = url.hostname.toLowerCase();
      if (url.protocol !== "https:" || url.username || url.password || !(host === "jobicy.com" || host.endsWith(".jobicy.com"))) return "";
      return url.href;
    } catch (_) {
      return "";
    }
  }

  function normalizeJob(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const title = cleanText(raw.jobTitle || raw.title, 180);
    const company = cleanText(raw.companyName || raw.company, 160);
    if (!title || !company) return null;
    const publishedRaw = cleanText(raw.pubDate || raw.publishedAt || raw.date, 80);
    const publishedTime = publishedRaw ? Date.parse(publishedRaw) : NaN;
    const publishedAt = Number.isFinite(publishedTime) ? new Date(publishedTime).toISOString() : "";
    const jobType = Array.isArray(raw.jobType) ? raw.jobType.map((part) => cleanText(part, 50)).filter(Boolean).join(", ") : cleanText(raw.jobType || raw.type, 100);
    return {
      id: cleanText(raw.id, 100),
      title,
      company,
      location: cleanText(raw.jobGeo || raw.location, 180),
      publishedAt,
      url: safeApplyUrl(raw.url || raw.jobUrl),
      jobType
    };
  }

  function mapJobicyResponse(payload) {
    if (!payload || typeof payload !== "object" || !Array.isArray(payload.jobs)) throw new Error("Jobicy returned an unexpected response.");
    return payload.jobs.slice(0, MAX_JOBS).map(normalizeJob).filter(Boolean);
  }

  function readCache(storage, now = Date.now()) {
    try {
      const raw = storage && storage.getItem(CACHE_KEY);
      if (!raw) return null;
      const cache = JSON.parse(raw);
      if (!cache || cache.version !== CACHE_VERSION || !Array.isArray(cache.jobs) || cache.jobs.length > MAX_JOBS) return null;
      const savedAtTime = Date.parse(cache.savedAt || "");
      if (!Number.isFinite(savedAtTime) || savedAtTime > now + 60000) return null;
      const jobs = cache.jobs.map(normalizeJob).filter(Boolean);
      return { savedAt: new Date(savedAtTime).toISOString(), jobs };
    } catch (_) {
      return null;
    }
  }

  function writeCache(storage, jobs, now = Date.now()) {
    if (!storage || !Array.isArray(jobs)) return false;
    try {
      storage.setItem(CACHE_KEY, JSON.stringify({ version: CACHE_VERSION, savedAt: new Date(now).toISOString(), jobs: jobs.slice(0, MAX_JOBS) }));
      return true;
    } catch (_) {
      return false;
    }
  }

  async function refreshJobs(options = {}) {
    const storage = options.storage || null;
    const fetcher = options.fetcher || (root && root.fetch ? root.fetch.bind(root) : null);
    const onUpdate = typeof options.onUpdate === "function" ? options.onUpdate : function () {};
    const now = typeof options.now === "number" ? options.now : Date.now();
    const cached = readCache(storage, now);
    onUpdate({ jobs: cached ? cached.jobs : [], source: cached ? "cache" : "empty", savedAt: cached ? cached.savedAt : "" });
    if (typeof fetcher !== "function") {
      const error = new Error("Fetch is not available.");
      onUpdate({ jobs: cached ? cached.jobs : [], source: cached ? "stale" : "error", savedAt: cached ? cached.savedAt : "", error });
      return { jobs: cached ? cached.jobs : [], source: cached ? "stale" : "error", savedAt: cached ? cached.savedAt : "", error };
    }

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    let timeout = null;
    try {
      if (controller) timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      const response = await fetcher(API_URL, {
        method: "GET",
        mode: "cors",
        cache: "no-store",
        headers: { Accept: "application/json" },
        ...(controller ? { signal: controller.signal } : {})
      });
      if (!response || !response.ok) throw new Error(`Jobicy returned HTTP ${response ? response.status : "error"}.`);
      const jobs = mapJobicyResponse(await response.json());
      const savedAt = new Date(typeof options.now === "number" ? options.now : Date.now()).toISOString();
      writeCache(storage, jobs, typeof options.now === "number" ? options.now : Date.now());
      const result = { jobs, source: "network", savedAt };
      onUpdate(result);
      return result;
    } catch (error) {
      const result = { jobs: cached ? cached.jobs : [], source: cached ? "stale" : "error", savedAt: cached ? cached.savedAt : "", error };
      onUpdate(result);
      return result;
    } finally {
      if (timeout !== null) clearTimeout(timeout);
    }
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
  }

  function formatPublishedDate(value) {
    const timestamp = Date.parse(value || "");
    return Number.isFinite(timestamp)
      ? new Date(timestamp).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
      : "Date unavailable";
  }

  function createPageController(doc, win) {
    const page = doc.getElementById("public-jobs");
    const shell = doc.getElementById("app-shell");
    const list = doc.getElementById("jobs-list");
    const status = doc.getElementById("jobs-status");
    const count = doc.getElementById("jobs-count");
    const search = doc.getElementById("jobs-search");
    if (!page || !shell || !list || !status || !count || !search) return null;

    const storage = (() => { try { return win.localStorage; } catch (_) { return null; } })();
    const fetcher = win.fetch ? win.fetch.bind(win) : null;
    let jobs = [];
    let visibleJobs = [];
    let visitNumber = 0;
    const addedJobs = new Set();

    function setStatus(message, kind = "info") {
      status.textContent = message;
      status.dataset.kind = kind;
    }

    function render() {
      const query = cleanText(search.value, 100).toLocaleLowerCase();
      visibleJobs = jobs.filter((job) => `${job.title} ${job.company} ${job.location}`.toLocaleLowerCase().includes(query));
      count.textContent = query ? `Showing ${visibleJobs.length} of ${jobs.length} jobs` : `${jobs.length} ${jobs.length === 1 ? "job" : "jobs"}`;
      if (!visibleJobs.length) {
        list.innerHTML = `<div class="jobs-empty"><strong>${jobs.length ? "No jobs match that search." : "No job listings to show yet."}</strong><span>${jobs.length ? "Try another title, company or location." : "Refresh the feed or try again when you’re online."}</span></div>`;
        return;
      }
      list.innerHTML = visibleJobs.map((job, index) => {
        const applyLink = job.url
          ? `<a class="button button-primary" href="${escapeHtml(job.url)}" target="_blank" rel="noopener noreferrer">Apply</a>`
          : `<button class="button button-secondary" type="button" disabled aria-label="Application link unavailable">Apply unavailable</button>`;
        const jobKey = job.id || job.url || `${job.company}|${job.title}`;
        const added = addedJobs.has(jobKey);
        return `<article class="job-card"><div class="job-card-heading"><div><p class="job-published">${escapeHtml(formatPublishedDate(job.publishedAt))}</p><h2>${escapeHtml(job.title)}</h2><p class="job-company">${escapeHtml(job.company)}</p></div><span class="job-type">${escapeHtml(job.jobType || "Jobicy listing")}</span></div><p class="job-location">${escapeHtml(job.location || "Location not specified")}</p><div class="job-card-actions">${applyLink}<button class="button button-secondary" type="button" data-add-job="${index}"${added ? " disabled" : ""}>${added ? "Added" : "Add to my tracker"}</button></div></article>`;
      }).join("");
    }

    function updateFromFeed(result, requestId) {
      if (requestId !== visitNumber) return;
      jobs = result.jobs;
      render();
      if (result.source === "cache") {
        setStatus(jobs.length ? `Showing ${jobs.length} saved jobs while we check for updates…` : "Checking the live Jobicy feed…");
      } else if (result.source === "network") {
        setStatus(jobs.length ? `Live feed updated · ${jobs.length} ${jobs.length === 1 ? "job" : "jobs"}.` : "Jobicy has no current listings to show.", "success");
      } else if (result.source === "stale") {
        const saved = result.savedAt ? new Date(result.savedAt).toLocaleString() : "earlier";
        setStatus(`Couldn’t refresh the live feed. Showing ${jobs.length} saved ${jobs.length === 1 ? "job" : "jobs"} from ${saved}.`, "warning");
      } else if (result.source === "empty") {
        setStatus("Loading the live Jobicy feed…");
      } else {
        setStatus("The live Jobicy feed couldn’t be reached. Check your connection and try again.", "error");
      }
    }

    function refresh() {
      const requestId = ++visitNumber;
      setStatus("Loading the live Jobicy feed…");
      return refreshJobs({ storage, fetcher, onUpdate: (result) => updateFromFeed(result, requestId) });
    }

    function openJobs({ updateHistory = true } = {}) {
      const wasOpen = !page.hidden;
      shell.hidden = true;
      page.hidden = false;
      if (updateHistory && win.location && win.location.hash !== "#jobs") win.history.pushState({ publicJobs: true }, "", "#jobs");
      if (!wasOpen) win.scrollTo?.(0, 0);
      return refresh();
    }

    function closeJobs({ updateHistory = true } = {}) {
      page.hidden = true;
      shell.hidden = false;
      if (updateHistory && win.location && win.location.hash === "#jobs") win.history.replaceState(null, "", `${win.location.pathname}${win.location.search}`);
    }

    doc.addEventListener("click", (event) => {
      const openButton = event.target.closest("[data-public-jobs-open]");
      if (openButton) {
        event.preventDefault();
        openJobs();
        return;
      }
      const backButton = event.target.closest("[data-public-jobs-back]");
      if (backButton) {
        event.preventDefault();
        closeJobs();
        return;
      }
      const retryButton = event.target.closest("[data-jobs-retry]");
      if (retryButton) {
        event.preventDefault();
        refresh();
        return;
      }
      const addButton = event.target.closest("[data-add-job]");
      if (!addButton) return;
      event.preventDefault();
      const job = visibleJobs[Number(addButton.dataset.addJob)];
      if (!job) return;
      if (!job.url) {
        setStatus("This listing has no valid Jobicy application link, so it can’t be added.", "error");
        return;
      }
      const api = win.PipelineApp;
      if (!api || typeof api.addJobToTracker !== "function") {
        setStatus("The tracker isn’t ready yet. Return to the tracker and try again.", "warning");
        return;
      }
      const result = api.addJobToTracker({ company: job.company, role: job.title, location: job.location, jobType: job.jobType, url: job.url });
      if (result && result.ok) {
        addedJobs.add(job.id || job.url || `${job.company}|${job.title}`);
        render();
        setStatus(`${job.title} at ${job.company} was added to your tracker.`, "success");
      } else if (result && result.reason === "duplicate") {
        addedJobs.add(job.id || job.url || `${job.company}|${job.title}`);
        render();
        setStatus(`${job.title} is already in your tracker.`, "info");
      } else if (result && result.reason === "locked") {
        setStatus("To save a job, return to the tracker and sign in or choose device-only mode first.", "warning");
      } else if (result && result.reason === "sync-blocked") {
        setStatus("Your tracker is read-only while a cloud sync issue is unresolved. Resolve it in the tracker before adding jobs.", "warning");
      } else {
        setStatus("This job couldn’t be saved. Your existing tracker records were not changed.", "error");
      }
    });

    search.addEventListener("input", render);
    win.addEventListener("hashchange", () => {
      if (win.location.hash === "#jobs") openJobs({ updateHistory: false });
      else if (!page.hidden) closeJobs({ updateHistory: false });
    });

    if (win.location && win.location.hash === "#jobs") openJobs({ updateHistory: false });
    else page.hidden = true;

    return { openJobs, closeJobs, refresh, render };
  }

  const api = { API_URL, CACHE_KEY, cleanText, safeApplyUrl, normalizeJob, mapJobicyResponse, readCache, writeCache, refreshJobs, escapeHtml, formatPublishedDate, createPageController };
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root && root.document) {
    root.JobicyJobs = api;
    root.JobicyJobs.controller = createPageController(root.document, root);
  }
})(typeof window !== "undefined" ? window : globalThis);

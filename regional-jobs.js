(function (root) {
  "use strict";

  const API_URL = "https://www.arbeitnow.com/api/job-board-api";
  const CACHE_KEY = "pipeline-arbeitnow-cache-v1";
  const CACHE_VERSION = 1;
  const MAX_JOBS = 50;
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
      if (url.protocol !== "https:" || url.username || url.password || !(host === "arbeitnow.com" || host.endsWith(".arbeitnow.com"))) return "";
      return url.href;
    } catch (_) {
      return "";
    }
  }

  function normalizePublishedAt(value) {
    if (value == null || value === "") return "";
    let timestamp;
    if (typeof value === "number" || /^\d+(?:\.\d+)?$/.test(String(value).trim())) {
      timestamp = Number(value);
      if (timestamp < 100000000000) timestamp *= 1000;
    } else {
      timestamp = Date.parse(String(value));
    }
    return Number.isFinite(timestamp) && Number.isFinite(new Date(timestamp).getTime())
      ? new Date(timestamp).toISOString()
      : "";
  }

  function normalizeJob(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const title = cleanText(raw.title, 180);
    const company = cleanText(raw.company_name || raw.company, 160);
    const url = safeApplyUrl(raw.url);
    if (!title || !company || !url) return null;
    return {
      id: cleanText(raw.slug || raw.id || url, 180),
      title,
      company,
      location: cleanText(raw.location, 180),
      publishedAt: normalizePublishedAt(raw.created_at == null ? raw.publishedAt : raw.created_at),
      url
    };
  }

  function mapArbeitnowResponse(payload) {
    if (!payload || typeof payload !== "object" || !Array.isArray(payload.data)) {
      throw new Error("Arbeitnow returned an unexpected response.");
    }
    const jobs = [];
    const seenUrls = new Set();
    for (const raw of payload.data) {
      const job = normalizeJob(raw);
      if (!job || seenUrls.has(job.url)) continue;
      seenUrls.add(job.url);
      jobs.push(job);
      if (jobs.length >= MAX_JOBS) break;
    }
    return jobs;
  }

  function filterJobs(jobs, query) {
    const normalizedQuery = cleanText(query, 100).toLocaleLowerCase();
    const source = Array.isArray(jobs) ? jobs : [];
    return normalizedQuery
      ? source.filter((job) => `${job.title} ${job.company} ${job.location}`.toLocaleLowerCase().includes(normalizedQuery))
      : source.slice(0, MAX_JOBS);
  }

  function readCache(storage, now = Date.now()) {
    try {
      const raw = storage && storage.getItem(CACHE_KEY);
      if (!raw) return null;
      const cache = JSON.parse(raw);
      if (!cache || cache.version !== CACHE_VERSION || !Array.isArray(cache.jobs) || cache.jobs.length > MAX_JOBS) return null;
      const savedAtTime = Date.parse(cache.savedAt || "");
      if (!Number.isFinite(savedAtTime) || savedAtTime > now + 60000) return null;
      return {
        savedAt: new Date(savedAtTime).toISOString(),
        jobs: cache.jobs.map(normalizeJob).filter(Boolean).slice(0, MAX_JOBS)
      };
    } catch (_) {
      return null;
    }
  }

  function writeCache(storage, jobs, now = Date.now()) {
    if (!storage || !Array.isArray(jobs)) return false;
    try {
      const normalized = jobs.map(normalizeJob).filter(Boolean).slice(0, MAX_JOBS);
      storage.setItem(CACHE_KEY, JSON.stringify({ version: CACHE_VERSION, savedAt: new Date(now).toISOString(), jobs: normalized }));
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
      const result = { jobs: cached ? cached.jobs : [], source: cached ? "stale" : "error", savedAt: cached ? cached.savedAt : "", error };
      onUpdate(result);
      return result;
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
      if (!response || !response.ok) throw new Error(`Arbeitnow returned HTTP ${response ? response.status : "error"}.`);
      const jobs = mapArbeitnowResponse(await response.json());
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

  function formatRefreshDate(value) {
    const timestamp = Date.parse(value || "");
    return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : "";
  }

  function createPageController(doc, win) {
    const section = doc.getElementById("arbeitnow-section");
    const list = doc.getElementById("arbeitnow-list");
    const status = doc.getElementById("arbeitnow-status");
    const count = doc.getElementById("arbeitnow-count");
    const refreshed = doc.getElementById("arbeitnow-refreshed");
    const search = doc.getElementById("jobs-search");
    if (!section || !list || !status || !count || !refreshed) return null;

    const storage = (() => { try { return win.localStorage; } catch (_) { return null; } })();
    const fetcher = win.fetch ? win.fetch.bind(win) : null;
    let jobs = [];
    let requestNumber = 0;

    function setStatus(message, kind = "info") {
      status.textContent = message;
      status.dataset.kind = kind;
    }

    function render() {
      const visibleJobs = filterJobs(jobs, search ? search.value : "");
      const hasQuery = Boolean(cleanText(search ? search.value : "", 100));
      count.textContent = hasQuery ? `Showing ${visibleJobs.length} of ${jobs.length} listings` : `${jobs.length} ${jobs.length === 1 ? "listing" : "listings"}`;
      if (!visibleJobs.length) {
        if (hasQuery && jobs.length) {
          list.innerHTML = '<div class="jobs-empty"><strong>No Arbeitnow listings match your search.</strong><span>Try another title, company or location.</span></div>';
          return;
        }
        list.innerHTML = '<div class="jobs-empty"><strong>No current Arbeitnow listings to show.</strong><span>Refresh the feed or try again when you’re online.</span></div>';
        return;
      }
      list.innerHTML = visibleJobs.map((job) => {
        const label = `Apply for ${job.title} at ${job.company} on Arbeitnow (opens in a new tab)`;
        return `<article class="job-card arbeitnow-card"><div><p class="job-published">Posted ${escapeHtml(formatPublishedDate(job.publishedAt))}</p><h3>${escapeHtml(job.title)}</h3><p class="job-company">${escapeHtml(job.company)}</p><p class="job-location">${escapeHtml(job.location || "Location not specified")}</p></div><div class="job-card-actions"><a class="button button-primary" href="${escapeHtml(job.url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(label)}">Apply</a></div></article>`;
      }).join("");
    }

    function update(result, requestId) {
      if (requestId !== requestNumber) return;
      jobs = result.jobs;
      render();
      const time = formatRefreshDate(result.savedAt);
      if (result.source === "cache") {
        refreshed.textContent = time ? `Cached snapshot from ${time}` : "Showing a saved snapshot";
        setStatus(jobs.length ? "Showing saved Arbeitnow listings while checking for fresh results…" : "Checking the live Arbeitnow feed…");
      } else if (result.source === "network") {
        refreshed.textContent = time ? `Fetched ${time} · Arbeitnow updates its feed hourly` : "Feed fetched · Arbeitnow updates hourly";
        setStatus(jobs.length ? `Showing ${jobs.length} live ${jobs.length === 1 ? "listing" : "listings"} from Arbeitnow.` : "Arbeitnow has no valid current listings to show.", jobs.length ? "success" : "info");
      } else if (result.source === "stale") {
        refreshed.textContent = time ? `Last successful fetch: ${time}` : "Showing a saved snapshot";
        setStatus(`Couldn’t refresh Arbeitnow. Showing ${jobs.length} cached ${jobs.length === 1 ? "listing" : "listings"}.`, "warning");
      } else if (result.source === "empty") {
        refreshed.textContent = "The feed is refreshed when this page is opened.";
        setStatus("Loading live listings from Arbeitnow…");
      } else {
        refreshed.textContent = "No successful fetch yet.";
        setStatus("The Arbeitnow feed couldn’t be reached. Check your connection and try again.", "error");
      }
    }

    function refresh() {
      const requestId = ++requestNumber;
      setStatus("Loading live listings from Arbeitnow…");
      return refreshJobs({ storage, fetcher, onUpdate: (result) => update(result, requestId) });
    }

    doc.addEventListener("click", (event) => {
      if (event.target.closest("[data-arbeitnow-refresh]")) {
        event.preventDefault();
        refresh();
        return;
      }
      if (event.target.closest("[data-public-jobs-open]")) refresh();
    });
    win.addEventListener("hashchange", () => {
      if (win.location.hash === "#jobs") refresh();
    });
    if (search) search.addEventListener("input", render);
    if (win.location && win.location.hash === "#jobs") refresh();

    return { refresh, render };
  }

  const api = {
    API_URL, CACHE_KEY, MAX_JOBS, cleanText, safeApplyUrl, normalizePublishedAt,
    normalizeJob, mapArbeitnowResponse, filterJobs, readCache, writeCache, refreshJobs,
    escapeHtml, formatPublishedDate, formatRefreshDate, createPageController
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root && root.document) {
    root.ArbeitnowJobs = api;
    root.ArbeitnowJobs.controller = createPageController(root.document, root);
  }
})(typeof window !== "undefined" ? window : globalThis);

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const jobsFeed = require("../jobs-feed.js");

function makeStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    values
  };
}

function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, async json() { return payload; } };
}

const apiJob = {
  id: "feed-1",
  jobTitle: "Senior QA Analyst",
  companyName: "Example Works",
  jobGeo: "Remote, UK",
  pubDate: "2026-12-18T08:21:30+00:00",
  url: "https://jobicy.com/jobs/example-role",
  jobType: "Full-time"
};

test("maps the live Jobicy schema and keeps only the required public card fields", () => {
  const mapped = jobsFeed.mapJobicyResponse({ jobs: [apiJob, { jobTitle: "Missing company" }, null] });
  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].title, "Senior QA Analyst");
  assert.equal(mapped[0].company, "Example Works");
  assert.equal(mapped[0].location, "Remote, UK");
  assert.equal(mapped[0].publishedAt, "2026-12-18T08:21:30.000Z");
  assert.equal(mapped[0].url, apiJob.url);
  assert.equal(mapped[0].jobType, "Full-time");
  assert.equal(mapped[0].description, undefined);
});

test("accepts only HTTPS Jobicy posting links and rejects unsafe or unrelated URLs", () => {
  assert.equal(jobsFeed.safeApplyUrl("https://jobicy.com/jobs/role?ref=feed"), "https://jobicy.com/jobs/role?ref=feed");
  assert.equal(jobsFeed.safeApplyUrl("https://www.jobicy.com/jobs/role"), "https://www.jobicy.com/jobs/role");
  assert.equal(jobsFeed.safeApplyUrl("http://jobicy.com/jobs/role"), "");
  assert.equal(jobsFeed.safeApplyUrl("https://jobicy.com.evil.test/jobs/role"), "");
  assert.equal(jobsFeed.safeApplyUrl("javascript:alert(1)"), "");
  assert.equal(jobsFeed.safeApplyUrl("https://user:pass@jobicy.com/jobs/role"), "");
});

test("renders valid browser cache immediately, then fetches fresh data and replaces it", async () => {
  const firstTime = Date.parse("2026-12-17T12:00:00.000Z");
  const secondTime = Date.parse("2026-12-18T12:00:00.000Z");
  const storage = makeStorage();
  jobsFeed.writeCache(storage, [jobsFeed.normalizeJob({ ...apiJob, id: "cached-1", jobTitle: "Cached role" })], firstTime);
  const updates = [];
  let requestedUrl = "";
  let requestOptions;
  const result = await jobsFeed.refreshJobs({
    storage,
    now: secondTime,
    fetcher: async (url, options) => {
      requestedUrl = url;
      requestOptions = options;
      return response({ jobs: [{ ...apiJob, id: "fresh-1", jobTitle: "Fresh role" }] });
    },
    onUpdate(update) { updates.push(update); }
  });
  assert.equal(updates[0].source, "cache");
  assert.equal(updates[0].jobs[0].title, "Cached role");
  assert.equal(requestedUrl, "https://jobicy.com/api/jobs?count=100");
  assert.equal(requestOptions.cache, "no-store");
  assert.equal(requestOptions.mode, "cors");
  assert.equal(result.source, "network");
  assert.equal(result.jobs[0].title, "Fresh role");
  assert.equal(jobsFeed.readCache(storage, secondTime).jobs[0].title, "Fresh role");
});

test("uses stale cached listings after a network failure and reports a first-load error without cache", async () => {
  const now = Date.parse("2026-12-18T12:00:00.000Z");
  const storage = makeStorage();
  const cachedJob = jobsFeed.normalizeJob({ ...apiJob, id: "cached", jobTitle: "Offline role" });
  jobsFeed.writeCache(storage, [cachedJob], now - 3600000);
  const stale = await jobsFeed.refreshJobs({ storage, now, fetcher: async () => { throw new TypeError("offline"); } });
  assert.equal(stale.source, "stale");
  assert.equal(stale.jobs[0].title, "Offline role");
  const empty = await jobsFeed.refreshJobs({ storage: makeStorage(), now, fetcher: async () => { throw new TypeError("offline"); } });
  assert.equal(empty.source, "error");
  assert.deepEqual(empty.jobs, []);
});

test("ignores malformed cache data and retains safe text escaping for untrusted feed fields", () => {
  const storage = makeStorage({ [jobsFeed.CACHE_KEY]: "{bad json" });
  assert.equal(jobsFeed.readCache(storage), null);
  assert.equal(jobsFeed.escapeHtml(`<img src=x onerror="alert(1)">`), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  const mapped = jobsFeed.normalizeJob({ ...apiJob, jobTitle: "<script>alert(1)</script>" });
  assert.equal(mapped.title, "<script>alert(1)</script>");
});

test("public Jobs markup is separate from the locked app shell, credits Jobicy, and keeps Nigeria as a board link", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const shellStart = html.indexOf('<div class="app-shell is-locked" id="app-shell">');
  const publicStart = html.indexOf('<section class="public-jobs-page" id="public-jobs"');
  const shellClose = html.indexOf("\n  </div>\n\n  <section class=\"public-jobs-page\"", shellStart);
  assert.ok(shellStart >= 0);
  assert.ok(publicStart > shellStart);
  assert.ok(shellClose > shellStart && shellClose < publicStart);
  assert.match(html, /data-public-jobs-open[^>]*>Browse public jobs/);
  assert.match(html, /href="https:\/\/jobicy\.com\/"[^>]*>Jobs by Jobicy<\/a>/);
  assert.match(html, /href="https:\/\/jobberman\.com\/jobs"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>Nigeria jobs/);
  assert.match(html, /id="arbeitnow-section"[\s\S]*?Europe jobs[\s\S]*?Jobs by Arbeitnow/);
  assert.doesNotMatch(html, /href="https:\/\/arbeitnow\.com"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>Europe jobs/);
  assert.match(html, /id="jobs-search"/);
  assert.match(html, /id="jobs-list"/);
  const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
  assert.match(css, /\.app-shell\.is-locked[^\n]*display: none/);
});

test("both feed assets are loaded after the tracker adapter and included in the service worker shell", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.ok(html.indexOf('src="./app.js"') < html.indexOf('src="./jobs-feed.js"'));
  assert.ok(html.indexOf('src="./jobs-feed.js"') < html.indexOf('src="./regional-jobs.js"'));
  const worker = fs.readFileSync(path.join(__dirname, "..", "service-worker.js"), "utf8");
  assert.match(worker, /"\.\/jobs-feed\.js"/);
  assert.match(worker, /"\.\/regional-jobs\.js"/);
});

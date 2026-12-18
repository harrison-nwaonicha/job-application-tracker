const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const feed = require("../regional-jobs.js");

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
  slug: "example-qa-role",
  title: "Senior QA Analyst",
  company_name: "Example Works",
  location: "Berlin",
  created_at: 1797609653,
  url: "https://www.arbeitnow.com/jobs/example-works/senior-qa-analyst",
  description: "This field must not be copied to the public card.",
  tags: ["not shown"]
};

test("maps only the approved minimal fields and converts Unix-second posting dates", () => {
  const [mapped] = feed.mapArbeitnowResponse({ data: [apiJob, { ...apiJob, title: "Missing URL", url: "" }, null] });
  assert.equal(mapped.title, "Senior QA Analyst");
  assert.equal(mapped.company, "Example Works");
  assert.equal(mapped.location, "Berlin");
  assert.equal(mapped.url, apiJob.url);
  assert.equal(mapped.publishedAt, new Date(1797609653 * 1000).toISOString());
  assert.equal(mapped.description, undefined);
  assert.equal(mapped.tags, undefined);
});

test("only HTTPS Arbeitnow listing URLs are accepted", () => {
  assert.equal(feed.safeApplyUrl("https://arbeitnow.com/jobs/role"), "https://arbeitnow.com/jobs/role");
  assert.equal(feed.safeApplyUrl("https://www.arbeitnow.com/jobs/role"), "https://www.arbeitnow.com/jobs/role");
  assert.equal(feed.safeApplyUrl("http://arbeitnow.com/jobs/role"), "");
  assert.equal(feed.safeApplyUrl("https://arbeitnow.com.evil.test/jobs/role"), "");
  assert.equal(feed.safeApplyUrl("https://user:pass@arbeitnow.com/jobs/role"), "");
  assert.equal(feed.safeApplyUrl("javascript:alert(1)"), "");
});

test("returns at most 50 unique valid listings from the API response", () => {
  const data = Array.from({ length: 65 }, (_, index) => ({
    ...apiJob,
    slug: `role-${index}`,
    url: `https://www.arbeitnow.com/jobs/example/role-${index}`
  }));
  data.splice(4, 0, { ...data[3] });
  const jobs = feed.mapArbeitnowResponse({ data });
  assert.equal(jobs.length, 50);
  assert.equal(new Set(jobs.map((job) => job.url)).size, 50);
  assert.equal(jobs[0].title, "Senior QA Analyst");
});

test("search filters regional listings by title, company, or location without changing the source list", () => {
  const jobs = feed.mapArbeitnowResponse({ data: [
    { ...apiJob, url: "https://arbeitnow.com/jobs/example/berlin", location: "Berlin" },
    { ...apiJob, title: "Product Designer", company_name: "Northwind", url: "https://arbeitnow.com/jobs/example/northwind", location: "Munich" }
  ] });
  assert.deepEqual(feed.filterJobs(jobs, "designer").map((job) => job.title), ["Product Designer"]);
  assert.deepEqual(feed.filterJobs(jobs, "Northwind").map((job) => job.company), ["Northwind"]);
  assert.deepEqual(feed.filterJobs(jobs, "Munich").map((job) => job.location), ["Munich"]);
  assert.equal(feed.filterJobs(jobs, "  ").length, 2);
  assert.equal(jobs.length, 2);
});

test("rejects malformed API payloads and safely escapes untrusted listing text", () => {
  assert.throws(() => feed.mapArbeitnowResponse({ jobs: [] }), /unexpected response/i);
  const mapped = feed.normalizeJob({ ...apiJob, title: '<img src=x onerror="alert(1)">' });
  assert.equal(feed.escapeHtml(mapped.title), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  assert.equal(feed.normalizePublishedAt("not-a-date"), "");
});

test("shows a saved cache first, then replaces it with a fresh API response", async () => {
  const now = Date.parse("2026-12-18T12:00:00.000Z");
  const storage = makeStorage();
  const cached = feed.normalizeJob({ ...apiJob, slug: "cached", title: "Cached role", url: "https://arbeitnow.com/jobs/example/cached" });
  feed.writeCache(storage, [cached], now - 3600000);
  const updates = [];
  let requestedUrl = "";
  let requestOptions;
  const result = await feed.refreshJobs({
    storage,
    now,
    fetcher: async (url, options) => {
      requestedUrl = url;
      requestOptions = options;
      return response({ data: [{ ...apiJob, slug: "fresh", title: "Fresh role", url: "https://arbeitnow.com/jobs/example/fresh" }] });
    },
    onUpdate(update) { updates.push(update); }
  });
  assert.equal(updates[0].source, "cache");
  assert.equal(updates[0].jobs[0].title, "Cached role");
  assert.equal(requestedUrl, feed.API_URL);
  assert.equal(requestOptions.mode, "cors");
  assert.equal(requestOptions.cache, "no-store");
  assert.equal(result.source, "network");
  assert.equal(result.jobs[0].title, "Fresh role");
  assert.equal(feed.readCache(storage, now).jobs[0].title, "Fresh role");
});

test("uses the cached snapshot after a network error and reports errors without a cache", async () => {
  const now = Date.parse("2026-12-18T12:00:00.000Z");
  const storage = makeStorage();
  feed.writeCache(storage, [feed.normalizeJob(apiJob)], now - 60000);
  const stale = await feed.refreshJobs({ storage, now, fetcher: async () => { throw new TypeError("offline"); } });
  assert.equal(stale.source, "stale");
  assert.equal(stale.jobs.length, 1);
  const empty = await feed.refreshJobs({ storage: makeStorage(), now, fetcher: async () => { throw new TypeError("offline"); } });
  assert.equal(empty.source, "error");
  assert.deepEqual(empty.jobs, []);
});

test("public Jobs markup has prominent Arbeitnow credit and only a Nigeria Jobberman board shortcut", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.match(html, /id="arbeitnow-section"/);
  assert.match(html, /id="arbeitnow-list"/);
  assert.match(html, /Jobs by Arbeitnow/);
  assert.match(html, /href="https:\/\/jobberman\.com\/jobs"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>Nigeria jobs/);
  assert.doesNotMatch(html, /href="https:\/\/arbeitnow\.com"[^>]*>Europe jobs/);
  const source = fs.readFileSync(path.join(__dirname, "..", "regional-jobs.js"), "utf8");
  assert.match(source, /target="_blank" rel="noopener noreferrer" aria-label=/);
  assert.match(source, /id|Arbeitnow/);
});

test("regional feed script loads after the tracker adapter and is in the service-worker shell", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.ok(html.indexOf('src="./app.js"') < html.indexOf('src="./jobs-feed.js"'));
  assert.ok(html.indexOf('src="./jobs-feed.js"') < html.indexOf('src="./regional-jobs.js"'));
  const worker = fs.readFileSync(path.join(__dirname, "..", "service-worker.js"), "utf8");
  assert.match(worker, /"\.\/regional-jobs\.js"/);
});

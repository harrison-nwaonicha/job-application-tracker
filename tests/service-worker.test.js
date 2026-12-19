const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "..", "service-worker.js"), "utf8");

function createWorker() {
  const scope = "https://tracker.test/job-application-tracker/";
  const handlers = new Map();
  const store = new Map();
  let network = async (request) => new Response(`network:${request.url}`, { status: 200 });

  function cacheKey(request) {
    return typeof request === "string" ? new URL(request, scope).href : request.url;
  }

  class FakeCache {
    constructor(name) { this.name = name; if (!store.has(name)) store.set(name, new Map()); }
    async addAll(requests) {
      for (const request of requests) {
        const response = await network(request);
        if (!response.ok) throw new Error(`Precache failed: ${request.url}`);
        await this.put(request, response);
      }
    }
    async put(request, response) {
      store.get(this.name).set(cacheKey(request), response.clone());
    }
    async match(request, options = {}) {
      const wanted = new URL(cacheKey(request));
      for (const [stored, response] of store.get(this.name)) {
        const actual = new URL(stored);
        if (actual.origin === wanted.origin && actual.pathname === wanted.pathname && (options.ignoreSearch || actual.search === wanted.search)) return response.clone();
      }
      return undefined;
    }
  }

  const caches = {
    async open(name) { return new FakeCache(name); },
    async keys() { return [...store.keys()]; },
    async delete(name) { return store.delete(name); },
    async match(request, options) {
      for (const name of store.keys()) {
        const result = await new FakeCache(name).match(request, options);
        if (result) return result;
      }
      return undefined;
    }
  };
  const self = {
    location: { origin: "https://tracker.test" },
    registration: { scope },
    clients: { claim: () => { throw new Error("The worker must not claim active tabs"); } },
    skipWaiting: () => { throw new Error("The worker must not skip waiting"); },
    addEventListener(type, callback) { handlers.set(type, callback); }
  };
  const context = vm.createContext({
    self, caches,
    fetch: (...args) => network(...args),
    Request, Response, URL, Promise, Map, Set, console
  });
  vm.runInContext(source, context, { filename: "service-worker.js" });

  async function dispatch(type, values = {}) {
    let completion;
    let response;
    const event = {
      ...values,
      waitUntil(promise) { completion = promise; },
      respondWith(promise) { response = promise; }
    };
    handlers.get(type)(event);
    if (completion) await completion;
    if (response) response = await response;
    return { response, completion };
  }

  return {
    store, caches, dispatch,
    setNetwork(next) { network = next; },
    getNetwork() { return network; },
    scope
  };
}

test("precache is installed before activation and only obsolete Pipeline caches are removed", async () => {
  const worker = createWorker();
  await worker.caches.open("pipeline-shell-v3");
  await worker.caches.open("pipeline-shell-v4");
  await worker.caches.open("unrelated-cache");
  await worker.dispatch("install");
  assert.ok(worker.store.has("pipeline-shell-v6"));
  assert.equal(worker.store.get("pipeline-shell-v6").size, 12);
  assert.equal(worker.store.get("pipeline-shell-v6").has(`${worker.scope}resume-builder.js`), true);
  assert.equal(worker.store.get("pipeline-shell-v6").has(`${worker.scope}resume-export.js`), true);
  assert.equal(worker.store.get("pipeline-shell-v6").has(`${worker.scope}jobs-feed.js`), true);
  assert.equal(worker.store.get("pipeline-shell-v6").has(`${worker.scope}regional-jobs.js`), true);
  assert.equal(worker.store.get("pipeline-shell-v6").has(`${worker.scope}qa-config.js`), false);
  await worker.dispatch("activate");
  assert.equal(worker.store.has("pipeline-shell-v3"), false);
  assert.equal(worker.store.has("pipeline-shell-v4"), false);
  assert.equal(worker.store.has("unrelated-cache"), true);
});

test("online app asset requests revalidate and replace cached content; offline requests use that fresh cache", async () => {
  const worker = createWorker();
  await worker.dispatch("install");
  const assetUrl = `${worker.scope}app.js`;
  let observedCacheMode = "";
  worker.setNetwork(async (request, options) => {
    observedCacheMode = options && options.cache;
    return new Response("release-B-app.js", { status: 200 });
  });
  const request = new Request(assetUrl);
  let result = await worker.dispatch("fetch", { request });
  assert.equal(await result.response.text(), "release-B-app.js");
  assert.equal(observedCacheMode, "no-cache");

  worker.setNetwork(async () => { throw new TypeError("offline"); });
  result = await worker.dispatch("fetch", { request });
  assert.equal(await result.response.text(), "release-B-app.js");
});

test("offline navigation returns the cached shell or a clear 503 before the first successful visit", async () => {
  const worker = createWorker();
  await worker.dispatch("install");
  worker.setNetwork(async () => { throw new TypeError("offline"); });
  let result = await worker.dispatch("fetch", { request: { url: `${worker.scope}?offline=1`, method: "GET", mode: "navigate" } });
  assert.equal(result.response.status, 200);
  assert.match(await result.response.text(), /^network:/);

  const freshWorker = createWorker();
  freshWorker.setNetwork(async () => { throw new TypeError("offline"); });
  result = await freshWorker.dispatch("fetch", { request: { url: `${freshWorker.scope}?offline=1`, method: "GET", mode: "navigate" } });
  assert.equal(result.response.status, 503);
  assert.match(await result.response.text(), /offline and this app has not been cached/i);
});

test("external and non-GET requests are not intercepted", async () => {
  const worker = createWorker();
  let result = await worker.dispatch("fetch", { request: { url: "https://api.example.test/data", method: "GET", mode: "cors" } });
  assert.equal(result.response, undefined);
  result = await worker.dispatch("fetch", { request: { url: `${worker.scope}app.js`, method: "POST", mode: "cors" } });
  assert.equal(result.response, undefined);
});

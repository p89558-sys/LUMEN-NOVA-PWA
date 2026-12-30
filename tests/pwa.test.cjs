const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");

function browserHarness(source, game) {
  const elements = new Map();
  const getElementById = id => {
    if (!elements.has(id)) elements.set(id, { id, value: "", innerHTML: "", onclick: null, onchange: null, files: [], hidden: false, click() {} });
    return elements.get(id);
  };
  const navButtons = [{ dataset: { tab: "pick" }, onclick: null }];
  const sections = [{ id: "pick", hidden: false }, { id: "history", hidden: true }];
  const storage = new Map();
  const document = {
    getElementById,
    querySelectorAll(selector) {
      if (selector === "nav button") return navButtons;
      if (selector === "main section") return sections;
      return [];
    },
    createElement() { return { href: "", download: "", click() {} }; }
  };
  getElementById("candidatePeriod");
  const context = {
    document,
    localStorage: {
      getItem: key => storage.has(key) ? storage.get(key) : null,
      setItem: (key, value) => storage.set(key, String(value))
    },
    crypto: {
      randomUUID: () => "test-uuid",
      getRandomValues: array => { array.fill(0); return array; }
    },
    navigator: { serviceWorker: { register: async () => ({ scope: "./" }) } },
    location: { protocol: "https:", hostname: "example.test" },
    URL: { createObjectURL: () => "blob:test", revokeObjectURL() {} },
    Blob: class BlobMock { constructor(parts, options) { this.parts = parts; this.options = options; } },
    setTimeout: fn => fn(),
    alert() {},
    console,
    Date,
    Uint32Array,
    Map,
    Set,
    Object,
    Array,
    String,
    Number,
    Math,
    JSON,
    RegExp,
    Error,
    Promise
  };
  context.globalThis = context;
  vm.runInNewContext(source + "\n;globalThis.__api = { getState: () => S, setState: value => { S = value; }, validNumbers, normalizeLoadedState, parseCsv, toCsv, csvCell, compareCandidate, render };", context, { filename: game + "/app.js" });
  return { context, elements, storage, navButtons, sections, api: context.__api };
}

async function importFile(harness, elementId, content) {
  const element = harness.elements.get(elementId);
  await element.onchange({ target: { files: [{ text: async () => content }], value: "selected" } });
}

for (const game of ["539", "4star"]) {
  const dir = game === "539" ? "LUMEN_PWA" : "NOVA_PWA";
  const appPath = path.join(root, dir, "app.js");
  const swPath = path.join(root, dir, "sw.js");
  const appSource = fs.readFileSync(appPath, "utf8");
  const swSource = fs.readFileSync(swPath, "utf8");

  test(game + ": app and service worker parse", () => {
    assert.doesNotThrow(() => new vm.Script(appSource));
    assert.doesNotThrow(() => new vm.Script(swSource));
  });

  test(game + ": candidate number validation", () => {
    const h = browserHarness(appSource, game);
    assert.equal(h.api.validNumbers(game === "539" ? "0102030405" : "0032"), true);
    assert.equal(h.api.validNumbers("bad"), false);
  });

  test(game + ": save stores the selected draw period", () => {
    const h = browserHarness(appSource, game);
    h.api.setState({ history: [], draws: [], current: [game === "539" ? "0102030405" : "0032", game === "539" ? "1112131415" : "4567"] });
    h.elements.get("candidatePeriod").value = "20261230";
    h.elements.get("save").onclick();
    const history = h.api.getState().history;
    assert.equal(history.length, 2);
    assert.deepEqual(Array.from(history, row => row.period), ["20261230", "20261230"]);
  });

  test(game + ": restore restores current candidates, history and draws", async () => {
    const h = browserHarness(appSource, game);
    const numbers = game === "539" ? "0102030405" : "0032";
    const draw = game === "539"
      ? { period: "20261230", date: "2026-12-30", numbers: [1, 2, 3, 4, 5] }
      : { period: "20261230", date: "2026-12-30", result: "0032" };
    const backup = { schema: "LOTTERY_BACKUP_V1", game, current: [numbers], history: [{ id: "1", at: "2026-12-30T00:00:00Z", group: 1, numbers, period: "20261230" }], draws: [draw] };
    await h.elements.get("restore").onchange({ target: { files: [{ text: async () => JSON.stringify(backup) }], value: "selected" } });
    const state = h.api.getState();
    assert.deepEqual(Array.from(state.current), [numbers]);
    assert.equal(state.history.length, 1);
    assert.equal(state.draws.length, 1);
    assert.ok(h.elements.get("hist").innerHTML.includes("期別 20261230"));
    assert.ok(!h.elements.get("hist").innerHTML.includes("尚未對獎"));
  });

  test(game + ": malformed backup is rejected without replacing live data", async () => {
    const h = browserHarness(appSource, game);
    const original = { history: [], draws: [], current: [game === "539" ? "0102030405" : "0032"] };
    h.api.setState(original);
    const invalid = { schema: "LOTTERY_BACKUP_V1", game, history: [], draws: [], current: ["INVALID"] };
    await h.elements.get("restore").onchange({ target: { files: [{ text: async () => JSON.stringify(invalid) }], value: "selected" } });
    assert.deepEqual(Array.from(h.api.getState().current), original.current);
  });

  test(game + ": CSV parser handles BOM, quoted commas and escaped quotes", () => {
    const h = browserHarness(appSource, game);
    const rows = h.api.parseCsv('\uFEFFperiod,draw_date,result,note\r\n20261230,2026-12-30,"0032","say ""hi, there"""');
    assert.equal(rows[0].period, "20261230");
    assert.equal(rows[0].result, "0032");
    assert.equal(rows[0].note, 'say "hi, there"');
    assert.throws(() => h.api.parseCsv('a,b\n"not closed,1'), /CSV 引號未配對/);
  });

  test(game + ": CSV export neutralizes spreadsheet formulas", () => {
    const h = browserHarness(appSource, game);
    assert.equal(h.api.csvCell("=1+1"), "\"'=1+1\"");
    assert.equal(h.api.csvCell("normal"), "\"normal\"");
  });

  test(game + ": imported draw links to candidate by period", async () => {
    const h = browserHarness(appSource, game);
    const numbers = game === "539" ? "0102030405" : "0032";
    h.api.setState({ history: [{ id: "1", at: "2026-12-30T00:00:00Z", group: 1, numbers, period: "20261230" }], draws: [], current: [] });
    const csv = game === "539"
      ? "period,draw_date,n1,n2,n3,n4,n5\n20261230,2026-12-30,1,2,3,4,5"
      : "period,draw_date,result\n20261230,2026-12-30,0032";
    await importFile(h, "drawfile", csv);
    assert.equal(h.api.getState().draws.length, 1);
    h.api.render();
    assert.ok(h.elements.get("hist").innerHTML.includes(game === "539" ? "5 個號碼相同" : "4 個位置相同"));
  });

  test(game + ": service worker install and activation are scoped", async () => {
    const handlers = new Map();
    const opened = [];
    const deleted = [];
    let claimed = false;
    let skipped = false;
    const cacheStore = new Set(["lottery-539-v011", "lottery-4star-v011", "other-cache"]);
    const caches = {
      async open(name) {
        opened.push(name);
        return { async addAll(paths) { assert.equal(paths.length, 5); } };
      },
      async keys() { return Array.from(cacheStore); },
      async delete(name) { deleted.push(name); cacheStore.delete(name); return true; },
      async match() { return undefined; }
    };
    const self = {
      addEventListener: (name, handler) => handlers.set(name, handler),
      skipWaiting: () => { skipped = true; return Promise.resolve(); },
      clients: { claim: async () => { claimed = true; } }
    };
    vm.runInNewContext(swSource, { self, caches, fetch: async () => ({ ok: true }), Promise }, { filename: game + "/sw.js" });
    let installPromise;
    handlers.get("install")({ waitUntil: promise => { installPromise = promise; } });
    await installPromise;
    assert.equal(skipped, true);
    assert.equal(opened[0], game === "539" ? "lottery-539-v012" : "lottery-4star-v012");
    let activatePromise;
    handlers.get("activate")({ waitUntil: promise => { activatePromise = promise; } });
    await activatePromise;
    assert.equal(claimed, true);
    assert.deepEqual(Array.from(deleted), [game === "539" ? "lottery-539-v011" : "lottery-4star-v011"]);
    assert.ok(cacheStore.has(game === "539" ? "lottery-4star-v011" : "lottery-539-v011"));
  });
}

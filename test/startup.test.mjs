// The background page runs once per process, so what it does on starting with
// rules already stored has a file of its own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installBrowser, load, settle } from "./support.mjs";

const blocked = "/pages/blocked.html";
const state = installBrowser({
  store: {
    sites: {
      "reddit.com": {
        enabled: false,
        resumeAt: Date.now() - 5_000,
        rules: [{ match: "www.reddit.com/*", target: blocked }],
      },
      "x.com": {
        enabled: false,
        rules: [{ match: "x.com/", target: "https://a.com/" }],
      },
    },
  },
});
await load("background.js");
await settle();

test("a pause that ended while Firefox was closed is switched back on", () => {
  const { sites } = state.store;
  assert.deepEqual(sites["reddit.com"], {
    enabled: true,
    rules: [{ match: "www.reddit.com/*", target: blocked }],
  });
  assert.equal(sites["x.com"].enabled, false);
  assert.deepEqual(
    state.dynamic.map((rule) => rule.condition.regexFilter),
    ["^https?://www\\.reddit\\.com/.*"],
  );
  assert.equal(state.alarms.has("resume"), false);
});

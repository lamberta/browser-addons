import { test } from "node:test";
import assert from "node:assert/strict";
import { installBrowser, load } from "./support.mjs";

const state = installBrowser();
const { missingOrigins, requestPermissions, releaseUnusedOrigins } =
  await load("permissions.js");

const rule = (match) => ({ match, target: "/pages/blocked.html" });
const rules = [
  rule("www.youtube.com/"),
  rule("www.youtube.com/shorts/*"),
  rule("*.reddit.com/*"),
];

test("a rule needs its host, over http and https, and nothing else", async () => {
  assert.deepEqual(await missingOrigins(rules), [
    "*://www.youtube.com/*",
    "*://*.reddit.com/*",
  ]);
});

test("one request covers every rule passed", async () => {
  assert.equal(await requestPermissions(...rules), true);
  assert.deepEqual(await missingOrigins(rules), []);
});

test("access no remaining rule needs is handed back", async () => {
  await releaseUnusedOrigins(rules.slice(0, 2));
  assert.deepEqual([...state.granted], ["*://www.youtube.com/*"]);
});

test("access to all sites, which only the user can have granted, is left alone", async () => {
  for (const all of ["*://*/*", "<all_urls>", "https://*/*"])
    state.granted.add(all);
  await releaseUnusedOrigins([]);
  assert.deepEqual(
    [...state.granted],
    ["*://*/*", "<all_urls>", "https://*/*"],
  );
});

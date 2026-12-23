// Runs the background page against the mock. The tests share one page and one
// store, so they run in order and each sets the rules it needs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installBrowser, load, settle } from "./support.mjs";

const state = installBrowser();
await load("background.js");
await settle();
const { getSites, setSites } = await load("storage.js");

const blocked = "/pages/blocked.html";
const subscriptions = "https://www.youtube.com/feed/subscriptions";
const youtube = { match: "www.youtube.com/", target: subscriptions };
const shorts = { match: "m.youtube.com/shorts/*", target: subscriptions };
const reddit = { match: "www.reddit.com/*", target: blocked };

const on = (...rules) => ({ enabled: true, rules });
const off = (...rules) => ({ enabled: false, rules });
async function store(sites) {
  await browser.storage.local.set({ sites });
  await settle();
}

const filters = () => state.dynamic.map((rule) => rule.condition.regexFilter);
const destinations = () =>
  state.dynamic.map((rule) => rule.action.redirect.url);

/** What a tab reports when its address changes. */
async function visit(tabId, url) {
  browser.tabs.onUpdated.fire(tabId, { url });
  await settle(10);
}
const reloadsOf = (tabId) => state.reloads.filter((id) => id === tabId).length;

/* ------------------------------------------------------------------ startup */

test("a fresh install has no rules and nothing in DNR", () => {
  assert.equal(state.store.sites, undefined);
  assert.deepEqual(state.dynamic, []);
});

test("the navigation watcher passes no filter, which Firefox for Android rejects", () => {
  const { listeners } = browser.tabs.onUpdated;
  assert.equal(listeners.length, 1);
  assert.equal(listeners[0].filter, undefined);
});

test("the extension's button opens settings, and so does installing, once", async () => {
  browser.action.onClicked.fire({ id: 1 });
  browser.runtime.onInstalled.fire({ reason: "install" });
  browser.runtime.onInstalled.fire({ reason: "update" });
  browser.runtime.onInstalled.fire({ reason: "browser_update" });
  await settle();
  assert.equal(state.optionsOpened, 2);
});

/* ---------------------------------------------------------- storage to DNR */

test("stored rules reach DNR as case-insensitive regexes, with ids by position", async () => {
  await store({ "reddit.com": on(reddit), "youtube.com": on(shorts, youtube) });
  assert.deepEqual(
    state.dynamic.map((rule) => [rule.id, rule.condition.regexFilter]),
    [
      [1, "^https?://www\\.reddit\\.com/.*"],
      [2, "^https?://m\\.youtube\\.com/shorts/.*"],
      [3, "^https?://www\\.youtube\\.com/$"],
    ],
  );
  for (const { condition } of state.dynamic) {
    assert.equal(condition.isUrlFilterCaseSensitive, false);
    assert.deepEqual(condition.resourceTypes, ["main_frame"]);
  }
});

test("a block rule redirects to this install's block page", () => {
  assert.deepEqual(destinations(), [
    "moz-extension://uuid/pages/blocked.html",
    subscriptions,
    subscriptions,
  ]);
});

test("changes made in quick succession end with the last one", async () => {
  const { withAdded } = await load("sites.js");
  void setSites(withAdded({}, [reddit]));
  void setSites(withAdded({}, [reddit, youtube]));
  void setSites(withAdded({}, [youtube]));
  await settle();
  assert.deepEqual(filters(), ["^https?://www\\.youtube\\.com/$"]);
});

test("a site that's off is left out of DNR", async () => {
  await store({ "reddit.com": off(reddit), "youtube.com": on(youtube) });
  assert.deepEqual(destinations(), [subscriptions]);
});

test("storing the same rules again leaves DNR alone; another destination doesn't", async () => {
  const before = state.updates;
  await store({ "reddit.com": off(reddit), "youtube.com": on(youtube) });
  assert.equal(state.updates, before);

  const elsewhere = { ...youtube, target: "https://www.youtube.com/feed/you" };
  await store({ "reddit.com": off(reddit), "youtube.com": on(elsewhere) });
  assert.equal(state.updates, before + 1);
  assert.deepEqual(destinations(), [elsewhere.target]);
});

test("malformed sites and rules are dropped, not thrown on", async () => {
  const rule = { match: "c.com/y", target: "https://x.org/" };
  await store({
    "a.com": { enabled: "yes", rules: [rule] },
    "b.com": { enabled: true },
    "c.com": { enabled: true, rules: [{ match: "c.com/" }, "c.com/x", rule] },
    "d.com": null,
    "e.com": { enabled: true, rules: [{ match: "e.com/" }] },
  });
  assert.deepEqual(await getSites(), { "c.com": on(rule) });
  assert.deepEqual(filters(), ["^https?://c\\.com/y$"]);
});

test("clearing storage clears DNR", async () => {
  await browser.storage.local.remove("sites");
  await settle();
  assert.deepEqual(state.dynamic, []);
});

/* ------------------------------------------------------------------- pauses */

test("a paused site is left out of DNR and schedules a wake-up at its resume time", async () => {
  const later = Date.now() + 60_000;
  await store({
    "reddit.com": { ...off(reddit), resumeAt: later },
    "youtube.com": on(youtube),
  });
  assert.deepEqual(destinations(), [subscriptions]);
  assert.equal(state.alarms.get("resume"), later);
});

test("other alarms are ignored", async () => {
  state.store.sites["reddit.com"].resumeAt = Date.now() - 1; // time has passed
  browser.alarms.onAlarm.fire({ name: "something-else" });
  await settle();
  assert.equal(state.store.sites["reddit.com"].enabled, false);
});

test("the alarm switches due sites back on and clears itself", async () => {
  browser.alarms.onAlarm.fire({ name: "resume" });
  await settle();
  assert.deepEqual(state.store.sites["reddit.com"], on(reddit));
  assert.equal(state.dynamic.length, 2);
  assert.equal(state.alarms.has("resume"), false);
});

/* -------------------------------------------------------- in-app navigation */

test("in-app navigation to a matched address reloads the tab, once", async () => {
  await store({ "reddit.com": off(reddit), "youtube.com": on(shorts) });
  await visit(1, "https://m.youtube.com/shorts/abc");
  assert.equal(reloadsOf(1), 1);

  // The reload came back unchanged, so the network layer declined it.
  await visit(1, "https://m.youtube.com/shorts/abc");
  assert.equal(reloadsOf(1), 1);
});

test("unmatched addresses, and those of a site that's off, are left alone", async () => {
  await visit(2, "https://m.youtube.com/watch?v=x");
  await visit(2, "https://www.instagram.com/");
  await visit(2, "https://www.reddit.com/r/all");
  assert.equal(reloadsOf(2), 0);
});

/** A site that answers each redirect by putting the old address back. */
async function bounce(tabId, url, times) {
  for (let round = 0; round < times; round += 1) {
    await visit(tabId, url);
    await visit(tabId, subscriptions);
  }
}

test("a site that keeps putting a matched address back is reloaded five times, then left alone", async () => {
  await bounce(3, "https://m.youtube.com/shorts/abc", 8);
  assert.equal(reloadsOf(3), 5);
});

test("another tab, another address or a pause starts the count again", async (t) => {
  await bounce(4, "https://m.youtube.com/shorts/abc", 8);
  assert.equal(reloadsOf(4), 5, "another tab");

  await bounce(4, "https://m.youtube.com/shorts/xyz", 3);
  assert.equal(reloadsOf(4), 8, "another address");

  await bounce(3, "https://m.youtube.com/shorts/abc", 1);
  assert.equal(reloadsOf(3), 5, "still within ten seconds of the last one");
  const now = Date.now();
  t.mock.method(Date, "now", () => now + 11_000);
  await bounce(3, "https://m.youtube.com/shorts/abc", 2);
  assert.equal(reloadsOf(3), 7, "after a pause");
});

test("an address is matched without its #fragment, as DNR sees the reload", async () => {
  await store({ "youtube.com": on(youtube) });
  await visit(5, "https://www.youtube.com/#top");
  assert.equal(reloadsOf(5), 1);
});

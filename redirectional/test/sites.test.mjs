import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./support.mjs";

const sites = await load("sites.js");
const { siteOf, sorted, withAdded, withoutRule, withoutSite } = sites;
const { allRules, activeRules, switchOn, switchOff } = sites;
const { clashes, withImported, resumeDue, nextResume } = sites;

const rule = (match, target = "https://example.org/") => ({ match, target });
const matches = (list) => list.map((each) => each.match);

/** Each site as [name, on/off, resume time, its patterns]. */
const shape = (all) =>
  Object.entries(all).map(([name, site]) => [
    name,
    site.enabled,
    site.resumeAt,
    matches(site.rules),
  ]);

test("siteOf drops a leading *., www. or m., unless only the ending would be left", () => {
  const cases = {
    "www.youtube.com/": "youtube.com",
    "m.youtube.com/shorts/*": "youtube.com",
    "*.youtube.com/": "youtube.com",
    "*.m.youtube.com/": "youtube.com",
    "youtube.com/": "youtube.com",
    "music.youtube.com/": "music.youtube.com",
    "news.ycombinator.com/": "news.ycombinator.com",
    "www.bbc.co.uk/": "bbc.co.uk",
    "bbc.co.uk/": "bbc.co.uk",
    "www.abc.net.au/": "abc.net.au",
    "x.com/": "x.com",
    "192.168.1.10/": "192.168.1.10",
    "mobile.example.com/": "mobile.example.com",
    "www.m.example.com/": "m.example.com",
    "m.me/": "m.me",
    "*.m.me/": "m.me",
    "www.com/": "www.com",
  };
  for (const [match, site] of Object.entries(cases))
    assert.equal(siteOf(match), site, match);
});

test("adding files rules by site, sorted, and switches those sites on", () => {
  const start = withAdded({}, [
    rule("www.youtube.com/shorts/*"),
    rule("www.facebook.com/"),
    rule("m.youtube.com/"),
  ]);
  const off = switchOff(start, "facebook.com", undefined);
  const paused = switchOff(off, "youtube.com", 9);
  const next = withAdded(paused, [rule("*.youtube.com/x"), rule("bbc.co.uk/")]);

  assert.deepEqual(shape(next), [
    ["bbc.co.uk", true, undefined, ["bbc.co.uk/"]],
    ["facebook.com", false, undefined, ["www.facebook.com/"]],
    [
      "youtube.com",
      true,
      undefined,
      ["*.youtube.com/x", "m.youtube.com/", "www.youtube.com/shorts/*"],
    ],
  ]);
  assert.ok(!("resumeAt" in next["youtube.com"]));
});

test("sorted orders sites and the rules in each", () => {
  const out = sorted({
    "b.com": { enabled: true, rules: [rule("b.com/z"), rule("b.com/a")] },
    "a.com": { enabled: false, rules: [rule("a.com/")] },
  });
  assert.deepEqual(shape(out), [
    ["a.com", false, undefined, ["a.com/"]],
    ["b.com", true, undefined, ["b.com/a", "b.com/z"]],
  ]);
});

test("switching keeps order; on drops the pause; off sets or omits it", () => {
  const start = withAdded({}, [rule("a.com/"), rule("b.com/")]);
  const paused = switchOff(start, "a.com", 500);
  assert.deepEqual(shape(paused), [
    ["a.com", false, 500, ["a.com/"]],
    ["b.com", true, undefined, ["b.com/"]],
  ]);
  assert.ok(!("resumeAt" in switchOff(start, "a.com", undefined)["a.com"]));
  assert.deepEqual(switchOn(paused, "a.com")["a.com"], {
    enabled: true,
    rules: [rule("a.com/")],
  });
  assert.equal(switchOn(start, "nope.com"), start);
  assert.equal(switchOff(start, "nope.com", 1), start);
});

test("withoutSite, allRules, activeRules", () => {
  const added = withAdded({}, [
    rule("a.com/"),
    rule("b.com/"),
    rule("b.com/x"),
  ]);
  const all = switchOff(added, "b.com", undefined);
  assert.deepEqual(Object.keys(withoutSite(all, "b.com")), ["a.com"]);
  assert.deepEqual(matches(allRules(all)), ["a.com/", "b.com/", "b.com/x"]);
  assert.deepEqual(matches(activeRules(all)), ["a.com/"]);
});

test("withoutRule removes one rule, keeps the site's on/off, and drops a site left empty", () => {
  const added = withAdded({}, [
    rule("a.com/"),
    rule("a.com/x"),
    rule("b.com/"),
  ]);
  const all = switchOff(added, "a.com", 500);
  assert.deepEqual(shape(withoutRule(all, "a.com/x")), [
    ["a.com", false, 500, ["a.com/"]],
    ["b.com", true, undefined, ["b.com/"]],
  ]);
  assert.deepEqual(Object.keys(withoutRule(all, "b.com/")), ["a.com"]);
  assert.deepEqual(withoutRule(all, "nope.com/"), all);
});

/* ------------------------------------------------------------------- pauses */

test("resumeDue switches on only what's due, and returns the same object when nothing is", () => {
  const rules = [rule("x.com/")];
  const all = {
    "a.com": { enabled: false, resumeAt: 100, rules },
    "b.com": { enabled: false, resumeAt: 500, rules },
    "c.com": { enabled: false, rules },
    "d.com": { enabled: true, rules },
  };
  assert.equal(resumeDue(all, 50), all);
  assert.deepEqual(shape(resumeDue(all, 100)), [
    ["a.com", true, undefined, ["x.com/"]],
    ["b.com", false, 500, ["x.com/"]],
    ["c.com", false, undefined, ["x.com/"]],
    ["d.com", true, undefined, ["x.com/"]],
  ]);
});

test("nextResume is the earliest pending time", () => {
  const rules = [rule("x.com/")];
  assert.equal(nextResume({}), undefined);
  assert.equal(nextResume({ "a.com": { enabled: true, rules } }), undefined);
  assert.equal(
    nextResume({
      "a.com": { enabled: false, resumeAt: 900, rules },
      "b.com": { enabled: false, resumeAt: 300, rules },
      "c.com": { enabled: false, rules },
    }),
    300,
  );
});

/* ------------------------------------------------------------------- import */

const subscriptions = "https://www.youtube.com/feed/subscriptions";
const mobile = "https://m.youtube.com/feed/subscriptions";
const mine = {
  "x.com": { enabled: true, rules: [rule("x.com/", "https://a.com/")] },
  "youtube.com": {
    enabled: false,
    resumeAt: 5,
    rules: [
      rule("www.youtube.com/", "/pages/blocked.html"),
      rule("www.youtube.com/shorts/*", "https://a.com/"),
    ],
  },
};
const file = {
  "anything.example": {
    enabled: false,
    rules: [rule("x.com/", "https://b.com/")],
  },
  "reddit.com": {
    enabled: false,
    rules: [rule("www.reddit.com/*", "/pages/blocked.html")],
  },
  "youtube.com": {
    enabled: true,
    rules: [
      rule("m.youtube.com/", mobile),
      rule("www.youtube.com/", subscriptions),
      rule("www.youtube.com/shorts/*", "https://a.com/"),
    ],
  },
};

/** Each site as [name, on/off, resume time, "pattern → destination"…]. */
const view = (all) =>
  Object.entries(all).map(([name, site]) => [
    name,
    site.enabled,
    site.resumeAt,
    ...site.rules.map((each) => `${each.match} → ${each.target}`),
  ]);

test("clashes: the file's rules for patterns you send somewhere else", () => {
  assert.deepEqual(matches(clashes(mine, file)), [
    "x.com/",
    "www.youtube.com/",
  ]);
  assert.deepEqual(clashes(mine, mine), []);
  assert.deepEqual(clashes({}, file), []);
});

test("import keeping mine: new rules go under the file's names; yours, and your on/off, stay", () => {
  assert.deepEqual(view(withImported(mine, file, false)), [
    ["reddit.com", false, undefined, "www.reddit.com/* → /pages/blocked.html"],
    ["x.com", true, undefined, "x.com/ → https://a.com/"],
    [
      "youtube.com",
      false,
      5,
      `m.youtube.com/ → ${mobile}`,
      "www.youtube.com/ → /pages/blocked.html",
      "www.youtube.com/shorts/* → https://a.com/",
    ],
  ]);
});

test("import using the file's: clashing rules take its destinations; on/off is still yours", () => {
  assert.deepEqual(view(withImported(mine, file, true)), [
    ["reddit.com", false, undefined, "www.reddit.com/* → /pages/blocked.html"],
    ["x.com", true, undefined, "x.com/ → https://b.com/"],
    [
      "youtube.com",
      false,
      5,
      `m.youtube.com/ → ${mobile}`,
      `www.youtube.com/ → ${subscriptions}`,
      "www.youtube.com/shorts/* → https://a.com/",
    ],
  ]);
});

test("import into nothing gives the file; an empty file changes nothing; patterns stay unique", () => {
  assert.deepEqual(view(withImported({}, file, false)), view(file));
  assert.deepEqual(withImported(mine, {}, true), mine);
  const all = matches(allRules(withImported(mine, file, true)));
  assert.equal(new Set(all).size, all.length);
});

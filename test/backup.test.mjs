import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./support.mjs";

const { exportSites, importSites } = await load("backup.js");
const { withAdded, switchOff } = await load("sites.js");

const subscriptions = "https://www.youtube.com/feed/subscriptions";
const rule = (match, target = "https://a.com/") => ({ match, target });
const file = (sites) => JSON.stringify({ version: 1, sites });

const added = withAdded({}, [
  rule("www.reddit.com/*", "/pages/blocked.html"),
  rule("www.youtube.com/", subscriptions),
]);
const sites = switchOff(added, "youtube.com", undefined);

test("export is version 1, nested by site, on/off per site", () => {
  assert.deepEqual(JSON.parse(exportSites(sites)), {
    version: 1,
    sites: {
      "reddit.com": {
        enabled: true,
        rules: [rule("www.reddit.com/*", "/pages/blocked.html")],
      },
      "youtube.com": {
        enabled: false,
        rules: [rule("www.youtube.com/", subscriptions)],
      },
    },
  });
  assert.ok(exportSites(sites).endsWith("}\n"));
});

test("round trip restores exactly what was exported", () => {
  assert.deepEqual(importSites(exportSites(sites)), { ok: true, value: sites });
});

test("a paused site is exported as on; one that's off for good stays off; no pause time in the file", () => {
  const text = exportSites({
    "x.com": { enabled: false, resumeAt: 123, rules: [rule("x.com/")] },
    "y.com": { enabled: false, rules: [rule("y.com/")] },
  });
  const exported = JSON.parse(text).sites;
  assert.equal(exported["x.com"].enabled, true);
  assert.equal(exported["y.com"].enabled, false);
  assert.ok(!text.includes("resumeAt"));
});

test("the file's names and on/off are taken as they are, sorted", () => {
  const result = importSites(
    file({
      "z.com": { enabled: false, rules: [rule("z.com/b"), rule("z.com/a")] },
      "anything.example": { rules: [rule("www.youtube.com/shorts/*")] },
    }),
  );
  assert.deepEqual(result.value, {
    "anything.example": {
      enabled: true,
      rules: [rule("www.youtube.com/shorts/*")],
    },
    "z.com": { enabled: false, rules: [rule("z.com/a"), rule("z.com/b")] },
  });
});

test("input is normalized like typed input; sites with no rules drop out", () => {
  const result = importSites(
    file({
      "x.com": { rules: [rule("  https://x.com ", " example.com ")] },
      "y.com": { rules: [] },
    }),
  );
  assert.deepEqual(result.value, {
    "x.com": { enabled: true, rules: [rule("x.com/", "https://example.com/")] },
  });
});

test("rejects the whole file on the first problem, and says where", () => {
  const good = { rules: [rule("ok.com/")] };
  const cases = [
    [
      {
        "ok.com": good,
        "x.com": { rules: [rule("x.com/a"), rule("x.com/", "/options.html")] },
      },
      /^x\.com, rule 2 \(x\.com\/\): Enter the destination/,
    ],
    [
      { "x.com": { rules: [rule("localhost")] } },
      /^x\.com, rule 1 \(localhost\): Enter the address to match/,
    ],
    [
      { "x.com": { rules: [rule("x.com/*", "https://x.com/feed")] } },
      /^x\.com, rule 1 .*redirect forever/,
    ],
    [
      { "x.com": { rules: [rule("x.com/", "/pages/../options.html")] } },
      /^x\.com, rule 1 .*Enter the destination/,
    ],
    [
      { "x.com": { rules: [{ match: "x.com/" }] } },
      /^x\.com, rule 1 needs a "match" and a "target"/,
    ],
    [{ "x.com": { rules: ["x.com/"] } }, /^x\.com, rule 1 needs/],
    [{ "x.com": { enabled: "yes", rules: [] } }, /^x\.com: "enabled" must be/],
    [{ "x.com": { enabled: true } }, /^x\.com needs a list of "rules"/],
    [{ "x.com": [] }, /^x\.com needs a list of "rules"/],
    [
      {
        "x.com": { rules: [rule("x.com/a")] },
        "y.com": { rules: [rule("https://x.com/a")] },
      },
      /^y\.com, rule 1 repeats x\.com\/a\.$/,
    ],
    [{ constructor: good }, /^"constructor" can't be used as a site name/],
    [{ " ": good }, /^" " can't be used as a site name/],
  ];
  for (const [entries, message] of cases) {
    const result = importSites(file(entries));
    assert.equal(result.ok, false, message);
    assert.match(result.error, message);
  }

  // Written out, because an object literal would set this one as a prototype.
  const proto = importSites(
    '{"version":1,"sites":{"__proto__":{"rules":[{"match":"x.com/","target":"https://a.com/"}]}}}',
  );
  assert.match(proto.error, /^"__proto__" can't be used as a site name/);
});

test("rejects files that aren't backups", () => {
  const others = [
    "",
    "not json",
    "null",
    "[]",
    "{}",
    '{"sites":{}}',
    '{"version":2,"sites":{}}',
    '{"version":1,"sites":[]}',
    '{"version":1,"rules":[]}',
  ];
  for (const text of others) assert.equal(importSites(text).ok, false, text);
  assert.equal(importSites("nope").error, "That file isn't valid JSON.");
  assert.equal(
    importSites("{}").error,
    "That isn't a Redirectional backup file.",
  );
});

test("an empty backup imports as no rules", () => {
  assert.deepEqual(JSON.parse(exportSites({})), { version: 1, sites: {} });
  assert.deepEqual(importSites(exportSites({})), { ok: true, value: {} });
});

test("unknown top-level keys are ignored, so settings can be added later", () => {
  const text = JSON.stringify({
    version: 1,
    theme: "dark",
    sites: { "x.com": { rules: [rule("x.com/")] } },
  });
  assert.deepEqual(Object.keys(importSites(text).value), ["x.com"]);
});

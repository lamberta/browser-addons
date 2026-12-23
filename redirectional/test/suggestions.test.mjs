// What every bundle in suggestions.json has to satisfy, whatever it holds: a
// new or changed suggestion that breaks one of these fails here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./support.mjs";

const { SUGGESTIONS, rulesOf, offered } = await load("suggestions.js");
const { matchesUrl } = await load("matching.js");
const { siteOf } = await load("sites.js");
const { default: file } = await load("suggestions.json", {
  with: { type: "json" },
});

test("every rule in every suggestion is valid", () => {
  for (const suggestion of SUGGESTIONS)
    assert.equal(
      rulesOf(suggestion).length,
      suggestion.rules.length,
      suggestion.title,
    );
});

test("bundles carry only title, description and rules; rules only match and target", () => {
  for (const suggestion of SUGGESTIONS) {
    assert.deepEqual(Object.keys(suggestion).sort(), [
      "description",
      "rules",
      "title",
    ]);
    for (const draft of suggestion.rules)
      assert.deepEqual(Object.keys(draft).sort(), ["match", "target"]);
  }
});

test("each bundle is keyed by the one site all its rules land in, in alphabetical order", () => {
  for (const [key, suggestion] of Object.entries(file)) {
    const sites = new Set(
      rulesOf(suggestion).map((rule) => siteOf(rule.match)),
    );
    assert.deepEqual([...sites], [key]);
  }
  assert.deepEqual(Object.keys(file), Object.keys(file).sort());
});

test("no destination in a bundle lands on one of the bundle's own patterns", () => {
  for (const suggestion of SUGGESTIONS) {
    const rules = rulesOf(suggestion);
    for (const { target } of rules)
      for (const { match } of rules)
        assert.equal(matchesUrl(match, target), false, `${match} ← ${target}`);
  }
});

test("offered: everything at first; hidden while any of its patterns is in use", () => {
  const [first, ...rest] = SUGGESTIONS;
  const rules = rulesOf(first);
  assert.deepEqual(offered([]), SUGGESTIONS);
  assert.deepEqual(offered(rules), rest);
  assert.deepEqual(offered(rules.slice(1)), rest, "one rule deleted");
  assert.deepEqual(offered(rules.slice(-1)), rest, "one rule left");
});

test("offered: only a suggestion's own patterns hide it, whatever they point to", () => {
  const [first] = SUGGESTIONS;
  const [{ match }] = rulesOf(first);
  const blocked = (pattern) => ({
    match: pattern,
    target: "/pages/blocked.html",
  });

  const elsewhere = `${match.split("/")[0]}/a-page-no-suggestion-uses`;
  assert.ok(offered([blocked(elsewhere)]).includes(first));
  assert.ok(!offered([blocked(match)]).includes(first));
});

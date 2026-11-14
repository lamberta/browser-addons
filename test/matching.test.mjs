import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./support.mjs";

const { parseRule, matchesUrl, toRegexFilter, isLocalPage } =
  await load("matching.js");

const draft = (match, target = "https://example.org/") => ({ match, target });
const accepts = (match, target) => parseRule(draft(match, target)).ok;
function parsed(match, target) {
  const result = parseRule(draft(match, target));
  assert.ok(result.ok, result.error);
  return result.value;
}

test("patterns are stored without a scheme, host lower-cased, bare hosts get a slash", () => {
  assert.equal(parsed("https://www.YouTube.com").match, "www.youtube.com/");
  assert.equal(
    parsed("http://www.youtube.com/shorts/*").match,
    "www.youtube.com/shorts/*",
  );
  assert.equal(
    parsed("  www.youtube.com/Shorts/* ").match,
    "www.youtube.com/Shorts/*",
  );
  assert.equal(parsed("*.youtube.com").match, "*.youtube.com/");
});

test("destinations without a scheme get https://; local pages are kept", () => {
  assert.equal(
    parsed("x.com/", "www.youtube.com/feed/subscriptions").target,
    "https://www.youtube.com/feed/subscriptions",
  );
  assert.equal(
    parsed("x.com/", "http://example.org/a").target,
    "http://example.org/a",
  );
  assert.equal(
    parsed("x.com/", "/pages/blocked.html").target,
    "/pages/blocked.html",
  );
});

test("web destinations are stored the way the browser writes them", () => {
  assert.equal(parsed("x.com/", "example.org").target, "https://example.org/");
  assert.equal(
    parsed("x.com/", "HTTPS://Example.org/A b#top").target,
    "https://example.org/A%20b#top",
  );
});

test("http and https both match", () => {
  const { match } = parsed("www.youtube.com/");
  assert.equal(matchesUrl(match, "https://www.youtube.com/"), true);
  assert.equal(matchesUrl(match, "http://www.youtube.com/"), true);
  assert.equal(matchesUrl(match, "ftp://www.youtube.com/"), false);
});

test("exact vs prefix matching", () => {
  const exact = parsed("www.youtube.com/").match;
  assert.equal(matchesUrl(exact, "https://www.youtube.com/watch?v=1"), false);
  assert.equal(matchesUrl(exact, "https://www.youtube.com/?app=m"), false);

  const prefix = parsed("www.youtube.com/shorts/*").match;
  assert.equal(
    matchesUrl(prefix, "https://www.youtube.com/shorts/abc?x=1"),
    true,
  );
  assert.equal(matchesUrl(prefix, "https://www.youtube.com/feed"), false);

  // A "?" is itself, not a wildcard.
  const query = parsed("www.instagram.com/?a=1").match;
  assert.equal(matchesUrl(query, "https://www.instagram.com/?a=1"), true);
  assert.equal(matchesUrl(query, "https://www.instagram.com/xa=1"), false);
});

test("*. matches the domain and every subdomain, and nothing else", () => {
  const { match } = parsed("*.youtube.com/shorts/*");
  const matching = [
    "https://youtube.com/shorts/a",
    "https://www.youtube.com/shorts/a",
    "http://m.youtube.com/shorts/a",
    "https://a.b.youtube.com/shorts/",
  ];
  const others = [
    "https://notyoutube.com/shorts/a",
    "https://youtube.com.evil.com/shorts/a",
    "https://evil.com/?x=.youtube.com/shorts/a",
    "https://evil.com/.youtube.com/shorts/a",
    "https://www.youtube.com/watch",
  ];
  for (const url of matching) assert.equal(matchesUrl(match, url), true, url);
  for (const url of others) assert.equal(matchesUrl(match, url), false, url);
});

test("the regex given to DNR is the one matchesUrl uses", () => {
  assert.equal(
    toRegexFilter(parsed("*.youtube.com/shorts/*").match),
    "^https?://(?:[^/]+\\.)?youtube\\.com/shorts/.*",
  );
  assert.equal(
    toRegexFilter(parsed("www.youtube.com/").match),
    "^https?://www\\.youtube\\.com/$",
  );
});

test("matching ignores case, like the DNR rules", () => {
  const { match } = parsed("www.youtube.com/shorts/*");
  assert.equal(matchesUrl(match, "https://WWW.YouTube.com/Shorts/x"), true);
});

test("bad patterns are rejected", () => {
  const bad = [
    "",
    "youtube",
    "*.com/",
    "www.*.com/",
    "ftp://x.com/",
    "x.com:8080/",
    "user@x.com/",
    "*youtube.com/",
    "/shorts/*",
  ];
  for (const match of bad) assert.equal(accepts(match), false, match);
});

test("bad destinations are rejected", () => {
  const bad = [
    "",
    "/options.html",
    "/pages/../options.html",
    "/pages/foo.js",
    "ftp://x.com/",
    "javascript:alert(1)",
  ];
  for (const target of bad) assert.equal(accepts("x.com/", target), false);
});

test("a redirect into its own pattern is rejected", () => {
  assert.equal(accepts("www.youtube.com/*", "www.youtube.com/feed"), false);
  assert.equal(accepts("*.youtube.com/*", "https://m.youtube.com/feed"), false);

  // The browser asks for each of these as https://www.youtube.com/, with the
  // slash and without the fragment.
  const home = [
    "www.youtube.com",
    "https://www.youtube.com",
    "HTTPS://WWW.YOUTUBE.COM",
    "https://www.youtube.com/#top",
  ];
  for (const target of home)
    assert.equal(accepts("www.youtube.com", target), false, target);

  // Another page on the same site is fine.
  assert.equal(accepts("www.youtube.com/", "www.youtube.com/feed"), true);
});

test("only plain files inside pages/ count as local pages", () => {
  const local = [
    "/pages/blocked.html",
    "/pages/foo.html",
    "/pages/word-of-the-day.html",
  ];
  const others = [
    "/options.html",
    "/pages/../options.html",
    "/pages/foo.js",
    "/pages/sub/x.html",
    "/pages/.html",
    "pages/blocked.html",
  ];
  for (const path of local) assert.equal(isLocalPage(path), true, path);
  for (const path of others) assert.equal(isLocalPage(path), false, path);
});

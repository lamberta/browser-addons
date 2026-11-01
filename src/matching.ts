import type { MatchPattern, Result, Rule, RuleDraft } from "./types.ts";
import { err, ok } from "./types.ts";

const escape = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A pattern as a regular expression. The redirect engine gets this exact
 * source as DNR's `regexFilter`, and `matchesUrl` uses it too, so the network
 * layer and the in-app navigation watcher can't disagree.
 *
 * Either scheme matches. A `*.` host matches the domain and any subdomain, but
 * can't reach past the first `/`, so `evil.com/?x=.youtube.com/` doesn't match
 * `*.youtube.com/`. A `*` in the path matches anything.
 */
export function toRegexFilter(match: MatchPattern): string {
  const slash = match.indexOf("/");
  const host = match.slice(0, slash);
  const path = escape(match.slice(slash)).replaceAll("\\*", ".*");
  const domain = host.startsWith("*.")
    ? `(?:[^/]+\\.)?${escape(host.slice(2))}`
    : escape(host);
  return `^https?://${domain}${path}${match.endsWith("*") ? "" : "$"}`;
}

/** Used for the loop check below, and by the in-app navigation watcher. */
export function matchesUrl(match: MatchPattern, url: string): boolean {
  return new RegExp(toRegexFilter(match), "i").test(url);
}

function isAbsoluteHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * A page we ship in `public/pages/`, e.g. `/pages/blocked.html`. One plain file
 * name, so nothing can reach outside that folder — it's the only one websites
 * are allowed to be redirected into (see web_accessible_resources).
 */
export function isLocalPage(target: string): boolean {
  return /^\/pages\/[\w-]+\.html$/.test(target);
}

/**
 * The only place a MatchPattern is minted. Takes an address with or without
 * http:// or https:// and keeps it without, lower-cases the host, and adds the
 * trailing slash a bare host is requested with, since matching is strict
 * about it.
 */
function parseMatch(raw: string): Result<MatchPattern> {
  const address = raw.trim().replace(/^https?:\/\//i, "");
  const slash = address.indexOf("/");
  const host = (slash === -1 ? address : address.slice(0, slash)).toLowerCase();
  const path = slash === -1 ? "/" : address.slice(slash);

  if (!/^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) {
    return err(
      "Enter the address to match, e.g. www.youtube.com/ or *.youtube.com/shorts/*",
    );
  }
  return ok(`${host}${path}` as MatchPattern);
}

/**
 * A destination that starts with a host name, like `www.youtube.com/feed`,
 * gets https://. Anything else is left for validation to judge — so
 * `/options.html` can't turn into a host called `options.html`.
 */
const withScheme = (target: string): string =>
  /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(target)
    ? `https://${target}`
    : target;

/**
 * Either a usable Rule comes out, or a message explaining why not.
 *
 * Catches a rule whose destination matches its own pattern. It does not catch a
 * cycle across several rules — see AGENTS.md.
 */
export function parseRule(draft: RuleDraft): Result<Rule> {
  const match = parseMatch(draft.match);
  if (!match.ok) return match;

  const target = withScheme(draft.target.trim());
  if (!isAbsoluteHttpUrl(target) && !isLocalPage(target)) {
    return err(
      "Enter the destination, e.g. www.youtube.com/feed/subscriptions",
    );
  }
  if (matchesUrl(match.value, target)) {
    return err(
      "The destination matches this rule's own pattern, so it would redirect forever.",
    );
  }
  return ok({ match: match.value, target });
}

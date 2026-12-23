import type { Rule } from "./types.ts";
import { isLocalPage, toRegexFilter } from "./matching.ts";

/**
 * Firefox serves extension pages from a random per-install address, so a local
 * page is stored as a path and only turned into a URL here. It's rebuilt on
 * every background start, because background.ts always resyncs.
 */
function destinationFor(rule: Rule): string {
  return isLocalPage(rule.target)
    ? browser.runtime.getURL(rule.target)
    : rule.target;
}

function toDnrRule(
  rule: Rule,
  index: number,
): browser.declarativeNetRequest.Rule {
  return {
    // Rules have no ids of their own. DNR's only need to be unique within the
    // ruleset, and every sync replaces it whole.
    id: index + 1,
    priority: 1,
    condition: {
      regexFilter: toRegexFilter(rule.match),
      isUrlFilterCaseSensitive: false,
      // Top-level navigations only — never images, scripts or iframes.
      resourceTypes: ["main_frame"],
    },
    action: {
      type: "redirect",
      redirect: { url: destinationFor(rule) },
    },
  };
}

/** What sets one of our rules apart; the rest is the same in every rule. */
const keyOf = (rule: browser.declarativeNetRequest.Rule): string =>
  JSON.stringify([
    rule.id,
    rule.condition.regexFilter,
    rule.action.redirect?.url,
  ]);

/**
 * Full replacement rather than a diff. The rule count is tiny, and "storage is
 * the source of truth" is far easier to reason about when the sync is total.
 *
 * Skipped when DNR already holds these rules, as it usually does: the
 * background page resyncs every time it wakes, and tab events wake it often.
 */
async function replaceAll(rules: readonly Rule[]): Promise<void> {
  const existing = await browser.declarativeNetRequest.getDynamicRules();
  const wanted = rules.map(toDnrRule);
  const have = existing.map(keyOf);
  if (
    have.length === wanted.length &&
    wanted.every((rule, index) => keyOf(rule) === have[index])
  )
    return;

  await browser.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((rule) => rule.id),
    addRules: wanted,
  });
}

let queue: Promise<void> = Promise.resolve();

/**
 * Makes `rules` — those of every site that's on — the whole DNR ruleset.
 *
 * Serialised, because `replaceAll` reads the current ids before overwriting
 * them. Two overlapping calls — say, a quick pair of toggles — would both read
 * the same ids and the second would fail on duplicates. Chaining makes
 * read-then-write atomic with respect to us.
 */
export function syncDnrRules(rules: readonly Rule[]): Promise<void> {
  queue = queue.catch(() => {}).then(() => replaceAll(rules));
  return queue;
}

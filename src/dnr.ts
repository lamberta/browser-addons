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

/**
 * Full replacement rather than a diff. The rule count is tiny, and "storage is
 * the source of truth" is far easier to reason about when the sync is total.
 */
async function replaceAll(rules: readonly Rule[]): Promise<void> {
  const existing = await browser.declarativeNetRequest.getDynamicRules();
  await browser.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((rule) => rule.id),
    addRules: rules.map(toDnrRule),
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

import type { Rule } from "./types.ts";

/**
 * The only access a rule needs: its host, over http and https. Firefox's DNR
 * requires host permission for the URL being matched, not for where a
 * navigation is redirected to. A `*.` host stays a valid pattern:
 * `*://*.youtube.com/*`.
 */
function originOf(rule: Rule): string {
  return `*://${rule.match.slice(0, rule.match.indexOf("/"))}/*`;
}

function originsOf(rules: readonly Rule[]): string[] {
  return [...new Set(rules.map(originOf))];
}

/** The origins these rules need that Firefox hasn't granted. */
export async function missingOrigins(
  rules: readonly Rule[],
): Promise<string[]> {
  const origins = originsOf(rules);
  const granted = await Promise.all(
    origins.map((origin) =>
      browser.permissions.contains({ origins: [origin] }),
    ),
  );
  return origins.filter((_, index) => granted[index] !== true);
}

/**
 * One prompt covering every rule passed; Firefox only asks about origins not
 * already granted. Must be reached synchronously from a user gesture.
 */
export function requestPermissions(
  ...rules: readonly Rule[]
): Promise<boolean> {
  return browser.permissions.request({ origins: originsOf(rules) });
}

/** Hands back access to any site no remaining rule needs. */
export async function releaseUnusedOrigins(
  rules: readonly Rule[],
): Promise<void> {
  const required = new Set(originsOf(rules));
  const { origins = [] } = await browser.permissions.getAll();
  const stale = origins.filter((origin) => !required.has(origin));
  if (stale.length === 0) return;

  try {
    await browser.permissions.remove({ origins: stale });
  } catch (error) {
    // Best-effort housekeeping. Holding an unused grant is harmless.
    console.warn("Could not release unused site access:", error);
  }
}

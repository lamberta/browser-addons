import type { Rule, Site, Sites } from "./types.ts";

/** Stored nested by site: `{ "youtube.com": { enabled, resumeAt?, rules } }`. */
const KEY = "sites";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * browser.storage hands back `unknown`. This is the one place a MatchPattern is
 * asserted rather than parsed — it's the trust boundary, so it belongs here.
 * Malformed records are dropped rather than thrown on, so one bad entry can't
 * break the settings page.
 */
function isRule(value: unknown): value is Rule {
  return (
    isRecord(value) &&
    typeof value["match"] === "string" &&
    typeof value["target"] === "string"
  );
}

/** A site only exists while it has rules, so one with none left is dropped. */
function parseSite(value: unknown): Site | undefined {
  if (!isRecord(value)) return undefined;
  const { enabled, resumeAt, rules: stored } = value;
  const rules = Array.isArray(stored) ? stored.filter(isRule) : [];
  if (typeof enabled !== "boolean" || rules.length === 0) return undefined;

  return typeof resumeAt === "number"
    ? { enabled, resumeAt, rules }
    : { enabled, rules };
}

function parseSites(value: unknown): Sites {
  const sites: Record<string, Site> = {};
  if (!isRecord(value)) return sites;
  for (const [name, site] of Object.entries(value)) {
    const parsed = parseSite(site);
    if (parsed !== undefined) sites[name] = parsed;
  }
  return sites;
}

export async function getSites(): Promise<Sites> {
  const stored = await browser.storage.local.get(KEY);
  return parseSites(stored[KEY]);
}

export async function setSites(sites: Sites): Promise<void> {
  await browser.storage.local.set({ [KEY]: sites });
}

/** Fires in every extension page, including the one that made the change. */
export function onSitesChanged(listener: (sites: Sites) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    const change = changes[KEY];
    if (area === "local" && change !== undefined)
      listener(parseSites(change.newValue));
  });
}

import { parseRule } from "./matching.ts";
import { sorted } from "./sites.ts";
import type { Result, Rule, Site, Sites } from "./types.ts";
import { err, ok } from "./types.ts";

/**
 * The backup file, nested by site like storage:
 *
 *     { "version": 1,
 *       "sites": {
 *         "youtube.com": { "enabled": true, "rules": [{ match, target }] } } }
 *
 * Other settings can join as new top-level keys; import ignores keys it
 * doesn't know.
 */
const VERSION = 1;

export function exportSites(sites: Sites): string {
  const entries = Object.entries(sites).map(
    ([name, { enabled, resumeAt, rules }]) => [
      name,
      // A site that's off for a while is written as on: the pause belongs to
      // this browser.
      { enabled: enabled || resumeAt !== undefined, rules },
    ],
  );
  const file = { version: VERSION, sites: Object.fromEntries(entries) };
  return `${JSON.stringify(file, null, 2)}\n`;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Parsed exactly like typed input. `label` says where it is in the file. */
function readRule(entry: unknown, label: string): Result<Rule> {
  const fields: Record<string, unknown> = isRecord(entry) ? entry : {};
  const { match, target } = fields;
  if (typeof match !== "string" || typeof target !== "string")
    return err(`${label} needs a "match" and a "target".`);

  const parsed = parseRule({ match, target });
  return parsed.ok ? parsed : err(`${label} (${match}): ${parsed.error}`);
}

/**
 * The file's sites. Rejects the whole file on the first bad rule, so an import
 * never half-happens. A site's `enabled` defaults to on.
 */
export function importSites(text: string): Result<Sites> {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return err("That file isn't valid JSON.");
  }
  const entries =
    isRecord(file) && file["version"] === VERSION ? file["sites"] : undefined;
  if (!isRecord(entries)) return err("That isn't a Redirectional backup file.");

  const sites: Record<string, Site> = {};
  const seen = new Set<string>();

  for (const [name, value] of Object.entries(entries)) {
    // Sites are looked up by name on plain objects, where a name every object
    // already has, such as "constructor", would find something else.
    if (name.trim() === "" || name in Object.prototype)
      return err(`"${name}" can't be used as a site name.`);

    const site: Record<string, unknown> = isRecord(value) ? value : {};
    const enabled = site["enabled"] ?? true;
    if (typeof enabled !== "boolean")
      return err(`${name}: "enabled" must be true or false.`);
    const list = site["rules"];
    if (!Array.isArray(list)) return err(`${name} needs a list of "rules".`);

    const rules: Rule[] = [];
    for (const [index, entry] of list.entries()) {
      const label = `${name}, rule ${index + 1}`;
      const rule = readRule(entry, label);
      if (!rule.ok) return rule;
      const { match } = rule.value;
      if (seen.has(match)) return err(`${label} repeats ${match}.`);
      seen.add(match);
      rules.push(rule.value);
    }
    if (rules.length > 0) sites[name] = { enabled, rules };
  }
  return ok(sorted(sites));
}

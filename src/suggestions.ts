import { parseRule } from "./matching.ts";
import bundles from "./suggestions.json" with { type: "json" };
import type { Rule, RuleDraft } from "./types.ts";

/**
 * Ready-made rules offered on the settings page. Nothing is active until the
 * user adds one, which is also when Firefox asks for access to the site.
 */
export interface Suggestion {
  readonly title: string;
  readonly description: string;
  readonly rules: readonly RuleDraft[];
}

/**
 * From `suggestions.json`, which holds one bundle per site, keyed by the site
 * it fills, in the order they're shown. The build checks the file's shape
 * against `Suggestion`; `rulesToAdd` checks each rule like typed input.
 */
const file: Readonly<Record<string, Suggestion>> = bundles;
export const SUGGESTIONS: readonly Suggestion[] = Object.values(file);

/**
 * The rules adding `suggestion` would create, parsed exactly like typed input.
 * Patterns already in `existing` are skipped, whatever their target, so adding
 * never duplicates a rule. Empty means the suggestion is fully added.
 */
export function rulesToAdd(
  suggestion: Suggestion,
  existing: readonly Rule[],
): Rule[] {
  const taken = new Set(existing.map((rule) => rule.match));
  const added: Rule[] = [];

  for (const draft of suggestion.rules) {
    const parsed = parseRule(draft);
    if (!parsed.ok) {
      console.error(
        `Skipping malformed suggestion "${draft.match}": ${parsed.error}`,
      );
      continue;
    }
    if (!taken.has(parsed.value.match)) added.push(parsed.value);
  }
  return added;
}

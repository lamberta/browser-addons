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
 * against `Suggestion`; `rulesOf` checks each rule like typed input.
 */
const file: Readonly<Record<string, Suggestion>> = bundles;
export const SUGGESTIONS: readonly Suggestion[] = Object.values(file);

/** `suggestion`'s rules, parsed exactly like typed input. */
export function rulesOf(suggestion: Suggestion): Rule[] {
  return suggestion.rules.flatMap((draft) => {
    const parsed = parseRule(draft);
    if (parsed.ok) return [parsed.value];
    console.error(
      `Skipping malformed suggestion "${draft.match}": ${parsed.error}`,
    );
    return [];
  });
}

/**
 * The suggestions to offer: those with none of their patterns in `existing`,
 * whatever the targets. So once added, a suggestion stays hidden until every
 * one of its rules is deleted, and adding it never duplicates a pattern.
 */
export function offered(existing: readonly Rule[]): Suggestion[] {
  const taken = new Set(existing.map((rule) => rule.match));
  return SUGGESTIONS.filter(
    (suggestion) => !rulesOf(suggestion).some((rule) => taken.has(rule.match)),
  );
}

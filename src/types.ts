declare const brand: unique symbol;
type Branded<T, B extends string> = T & { readonly [brand]: B };

/**
 * An address pattern without its scheme — it matches over http and https
 * alike — such as `www.youtube.com/shorts/*`. A `*` in the path matches
 * anything; a leading `*.` on the host matches the domain and every subdomain.
 * Dots, slashes and query strings are literal, so nothing needs escaping.
 *
 * Branded so that a plain string can't be passed where a pattern is expected.
 * `parseRule` makes one from input; storage vouches for the ones it saved.
 */
export type MatchPattern = Branded<string, "MatchPattern">;

/**
 * Every rule is a redirect. `target` is an http(s) URL or a page we ship, such
 * as `/pages/blocked.html` — which is all blocking is.
 */
export interface Rule {
  readonly match: MatchPattern;
  readonly target: string;
}

/** A site's rules, which are switched on and off together. */
export interface Site {
  readonly enabled: boolean;
  /** Set while the site is off for a while: when it turns back on, in ms. */
  readonly resumeAt?: number;
  readonly rules: readonly Rule[];
}

/**
 * Sites by name, such as `youtube.com` (see `siteOf`). Kept in alphabetical
 * order, as are the rules in each.
 */
export type Sites = Readonly<Record<string, Site>>;

/** Raw input — from the form, a suggestion or a backup — before parsing. */
export interface RuleDraft {
  readonly match: string;
  readonly target: string;
}

export type Result<T, E = string> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

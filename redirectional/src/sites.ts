import type { MatchPattern, Rule, Site, Sites } from "./types.ts";

/** How long "Turn it back on after…" waits. */
export const PAUSE_MINUTES = 20;

/**
 * The site a rule is listed under: its host without a leading `*.`, `www.` or
 * `m.`, so `www.youtube.com/`, `m.youtube.com/shorts/*` and `*.youtube.com/`
 * share one. Only the start of the host is looked at, so there's no list of
 * country codes or domains to keep up. Any other subdomain, such as
 * `music.youtube.com`, is a site of its own.
 *
 * `www.` or `m.` stays when it is the name itself, as in `m.me`: dropping it
 * would leave only the ending.
 */
export function siteOf(match: MatchPattern): string {
  const host = match.slice(0, match.indexOf("/"));
  return host.replace(/^(\*\.)?((www|m)\.(?=.*\.))?/, "");
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Sites, and the rules in each, in alphabetical order. */
export function sorted(sites: Sites): Sites {
  return Object.fromEntries(
    Object.entries(sites)
      .sort(([a], [b]) => compare(a, b))
      .map(([name, site]) => [
        name,
        {
          ...site,
          rules: site.rules.toSorted((a, b) => compare(a.match, b.match)),
        },
      ]),
  );
}

/**
 * `sites` with `rules` added, each under its own site, and those sites switched
 * on — a rule just added never sits silently off.
 */
export function withAdded(sites: Sites, rules: readonly Rule[]): Sites {
  const next: Record<string, Site> = { ...sites };
  for (const rule of rules) {
    const name = siteOf(rule.match);
    next[name] = { enabled: true, rules: [...(next[name]?.rules ?? []), rule] };
  }
  return sorted(next);
}

export const withoutSite = (sites: Sites, name: string): Sites =>
  Object.fromEntries(Object.entries(sites).filter(([key]) => key !== name));

/** `sites` without the rule for `match`; a site left with no rules goes too. */
export function withoutRule(sites: Sites, match: string): Sites {
  return Object.fromEntries(
    Object.entries(sites).flatMap(([name, site]): [string, Site][] => {
      const rules = site.rules.filter((rule) => rule.match !== match);
      return rules.length === 0 ? [] : [[name, { ...site, rules }]];
    }),
  );
}

export const allRules = (sites: Sites): Rule[] =>
  Object.values(sites).flatMap((site) => site.rules);

/** `incoming`'s rules for patterns `sites` sends somewhere else. */
export function clashes(sites: Sites, incoming: Sites): Rule[] {
  const targets = new Map(allRules(sites).map((r) => [r.match, r.target]));
  return allRules(incoming).filter((rule) => {
    const target = targets.get(rule.match);
    return target !== undefined && target !== rule.target;
  });
}

/**
 * `sites` with `incoming`'s new rules added under `incoming`'s site names. A
 * pattern both have stays where it is, taking `incoming`'s target only if
 * `preferIncoming`. Sites already there keep their on/off; new ones take
 * `incoming`'s.
 */
export function withImported(
  sites: Sites,
  incoming: Sites,
  preferIncoming: boolean,
): Sites {
  const targets = new Map(allRules(incoming).map((r) => [r.match, r.target]));
  const have = new Set(allRules(sites).map((rule) => rule.match));
  const next: Record<string, Site> = {};

  for (const [name, site] of Object.entries(sites)) {
    const rules = preferIncoming
      ? site.rules.map((rule) => ({
          ...rule,
          target: targets.get(rule.match) ?? rule.target,
        }))
      : site.rules;
    next[name] = { ...site, rules };
  }
  for (const [name, site] of Object.entries(incoming)) {
    const rules = site.rules.filter((rule) => !have.has(rule.match));
    if (rules.length === 0) continue;
    const mine = next[name];
    next[name] =
      mine === undefined
        ? { ...site, rules }
        : { ...mine, rules: [...mine.rules, ...rules] };
  }
  return sorted(next);
}

/** The rules that should redirect: those of every site that's on. */
export const activeRules = (sites: Sites): Rule[] =>
  Object.values(sites).flatMap((site) => (site.enabled ? site.rules : []));

/** On, with any pending resume dropped. */
export function switchOn(sites: Sites, name: string): Sites {
  const site = sites[name];
  if (site === undefined) return sites;
  return { ...sites, [name]: { enabled: true, rules: site.rules } };
}

/** Off until `resumeAt` (ms since the epoch), or for good when undefined. */
export function switchOff(
  sites: Sites,
  name: string,
  resumeAt: number | undefined,
): Sites {
  const site = sites[name];
  if (site === undefined) return sites;
  const off = { enabled: false, rules: site.rules };
  return {
    ...sites,
    [name]: resumeAt === undefined ? off : { ...off, resumeAt },
  };
}

/** Every site whose pause is over, switched back on; `sites` itself if none. */
export function resumeDue(sites: Sites, now: number): Sites {
  return Object.entries(sites)
    .filter(([, site]) => site.resumeAt !== undefined && site.resumeAt <= now)
    .reduce((next, [name]) => switchOn(next, name), sites);
}

/** When the next pause ends, if any is pending. */
export function nextResume(sites: Sites): number | undefined {
  const times = Object.values(sites).flatMap((site) => site.resumeAt ?? []);
  return times.length === 0 ? undefined : Math.min(...times);
}

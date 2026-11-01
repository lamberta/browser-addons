import type { MatchPattern, Rule, Site, Sites } from "./types.ts";

/** How long "Turn it back on after…" waits. */
export const PAUSE_MINUTES = 20;

/**
 * The site a rule is listed under: its host without a leading `*.`, `www.` or
 * `m.`, so `www.youtube.com/`, `m.youtube.com/shorts/*` and `*.youtube.com/`
 * share one. Only the start of the host is looked at, so there's no list of
 * country codes or domains to keep up. Any other subdomain, such as
 * `music.youtube.com`, is a site of its own.
 */
export function siteOf(match: MatchPattern): string {
  const host = match.slice(0, match.indexOf("/"));
  return host.replace(/^(\*\.)?(www\.|m\.)?/, "");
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

export const allRules = (sites: Sites): Rule[] =>
  Object.values(sites).flatMap((site) => site.rules);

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

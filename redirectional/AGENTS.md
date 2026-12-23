# AGENTS.md

Notes for working on Redirectional: what the code can't tell you. The
repo's `AGENTS.md` covers the toolchain, style and Firefox lessons every
add-on shares. Using and building it are in `README.md`; publishing a version
is in the repo's `RELEASING.md`.

Listed on [Firefox Add-ons][listing]. `public/pages/` holds the pages a rule
can redirect to, such as `blocked.html`.

[listing]: https://addons.mozilla.org/firefox/addon/redirectional/

## How it works

- **`storage.local` is the source of truth.** The settings page only writes
  storage. The background page watches it and rebuilds the whole DNR ruleset
  when it differs; its only write is switching paused sites back on.
- **Redirects happen in DNR,** on `main_frame` requests, before the page
  renders. Blocking is a redirect to `/pages/blocked.html`.
- **In-app navigation gets a reload.** Instagram and YouTube change the URL
  with `history.pushState`, which DNR never sees, so `navigation.ts` reloads
  the tab when its URL matches an active rule. It decides whether to reload,
  never where to go, and never imports `dnr.ts`. A site that puts the matched
  address straight back would be reloaded forever, so after five reloads of
  one address in a tab, each within ten seconds of the last, it stops.
- **`toRegexFilter` is the one definition of a match.** DNR gets it as
  `regexFilter`, and `matchesUrl`, used by the navigation watcher and the loop
  check, runs the same regex.

## Data

- **Storage and the backup file share one shape,** nested by site:
  `{ "youtube.com": { enabled, resumeAt?, rules: [{ match, target }] } }`.
  On/off belongs to the site, and a site exists only while it has rules.
  Rules have no state or ids of their own, and a pattern appears only once.
- **A site's name comes from `siteOf` when a rule is added:** the host
  without a leading `*.`, `www.` or `m.`, unless only the ending would be
  left, as with `m.me`. Names already in storage or a backup are used as they
  are.
- **Adding a rule switches its site on.** Importing adds the file's new rules
  under the file's site names: sites you have keep their on/off, new ones
  take the file's. Patterns both have with different targets are settled by
  one question for all of them. A file that fails any check changes nothing.
- **A pause is `enabled: false` plus `resumeAt`.** One alarm wakes the
  background for the earliest, and a pause that ended while Firefox was closed
  is caught at startup. Export writes a paused site as on.
- **The backup file's `version`** only changes for something an older reader
  would misread. Other settings can join as new top-level keys, which import
  ignores.
- **Stored rules are out in the world once a version is listed.** Nothing
  reads an older shape today, so change what's under `sites` only together
  with a migration for what people already have.
- **Suggestions are data in `suggestions.json`,** keyed by the site each
  fills. Bundles include mobile hosts, which need their own destinations, so
  they don't use `*.`. A suggestion is offered while none of its patterns is
  in use, so deleting some of its rules doesn't bring it back. A rule added
  to a bundle later only reaches people who add the bundle from then on.
  JSON can't hold comments, so what each site needs is noted below.
- **Preset destinations are `<option data-target>` entries** in
  `options.html`. Keep them plain URLs or local pages.

### Suggested sites

A destination the site rewrites back into a matching address loops, so check
each bundle on a device, desktop and Android, before shipping it.

- **Facebook.** `?sk=h_chr` is the chronological feed, and `filter=all` keeps
  friends, groups and pages in it. The mobile site has no such feed and drops
  the parameters, landing back on `/`, so a rule on `m.facebook.com/` loops.
  On mobile only Reels are redirected, to the home page.
- **Instagram.** `?variant=following` is the Following feed. Phones get
  `www.instagram.com` too, so there are no `m.` rules. Its tabs change the URL
  in-app; tested on Android.
- **YouTube.** Phones get `m.youtube.com`, with its own rules. Tested on
  Android.

## Constraints

- **Site access is per rule.** Adding a rule asks for its host, as
  `*://host/*`, and deleting gives back what no rule needs. Access to all
  sites is never given back: no rule asks for it, so the user granted it in
  Firefox's add-ons manager. Import can't ask, since reading the file is
  awaited before the sites are known, so the access banner offers Grant
  instead.
- **Local pages are stored as paths,** like `/pages/blocked.html`, because
  each install has its own random `moz-extension://` origin; `dnr.ts`
  resolves them. Only `pages/` is web-accessible, and `isLocalPage` accepts
  one file name in it, nothing else.
- **`MatchPattern` is branded** and only comes from `parseMatch` or the
  storage `isRule` guard. Any other source lets unvalidated strings reach DNR.
- **`suggestions.json` is a JSON module,** so it's type-checked against
  `Suggestion`.
- **`icon.svg` uses the source poster's pixel coordinates,** cropped by
  `viewBox`: a 750×599 reproduction of El Lissitzky's *Beat the Whites with
  the Red Wedge*. Edit in those coordinates.

## Left out on purpose

- **No popup.** The extension's button opens the settings page.
- **No per-rule on/off.** A rule can be deleted on its own, but only a whole
  site switches on and off.
- **No confirmation for deleting a rule.** Deleting a site, which takes all
  its rules, asks first, as switching one off does.
- **No content scripts or `scripting` permission.** The cost: in-app
  navigation briefly shows the original page before the reload, which is less
  dependable on Android, where the background has to wake. Back after an
  in-app redirect fires the rule again.
- **No sync.** Export and import move rules between devices.
- **No loop detection across rules.** Only a rule whose destination matches
  its own pattern is rejected.
- **No order among overlapping rules.** Every rule has the same DNR priority,
  so when two patterns match one address, such as `x.com/*` and `x.com/a/*`,
  Firefox decides which applies.

## Verifying a change

Beyond the repo's steps: in the extension's console,
`browser.storage.local.get()` and
`browser.declarativeNetRequest.getDynamicRules()` should agree; if they don't,
look at `dnr.ts` or its listener. `browser.storage.local.clear()` and a Reload
start from nothing.

## Before a release

On desktop and on a phone, installed over the previous version. Also install
once in a new Firefox profile, with no rules from before: the settings page
should open, and everything below but the first check should hold.

- The rules from before are still listed, and still redirect.
- Adding a suggestion asks for access to its site. Its addresses then
  redirect when typed, and when reached by tapping around inside the site,
  such as Instagram's Reels tab or YouTube's Shorts.
- A rule set to "block it" shows the blocked page.
- A site switches off, shows when it's back on, and switches on again.
- A rule deletes straight away; a site asks first.
- Export on one device, Import on the other, then Grant access.
- After restarting Firefox the rules still apply.

A suggestion that's new or changed needs the second check on both, since a
site can send a destination straight back (see Suggested sites).

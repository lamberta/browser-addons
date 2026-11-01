# AGENTS.md

Notes for working on Redirectional: what the code can't tell you. Using,
developing and deploying it are in `README.md`.

Firefox for desktop and Android, Manifest V3, `browser.*` namespace.
TypeScript compiled by `tsc`, with no bundler and no runtime dependencies.

```
public/             shared HTML, CSS and icon, copied as is
public/pages/       pages a rule can redirect to, e.g. blocked.html
platform/firefox/   the manifest, the only Firefox-specific file
src/                TypeScript and suggestions.json
dist/firefox/       the build Firefox loads and Mozilla signs
```

## How it works

- **`storage.local` is the source of truth.** The settings page only writes
  storage. The background page watches it and rebuilds the whole DNR ruleset;
  its only write is switching paused sites back on.
- **Redirects happen in DNR,** on `main_frame` requests, before the page
  renders. Blocking is a redirect to `/pages/blocked.html`.
- **In-app navigation gets a reload.** Instagram and YouTube change the URL
  with `history.pushState`, which DNR never sees, so `navigation.ts` reloads
  the tab when its URL matches an active rule. It decides whether to reload,
  never where to go, and never imports `dnr.ts`.
- **`toRegexFilter` is the one definition of a match.** DNR gets it as
  `regexFilter`, and `matchesUrl`, used by the navigation watcher and the loop
  check, runs the same regex.

## Data

- **Storage and the backup file share one shape,** nested by site:
  `{ "youtube.com": { enabled, resumeAt?, rules: [{ match, target }] } }`.
  On/off belongs to the site. Rules have no state or ids of their own, and a
  pattern appears only once.
- **A site's name comes from `siteOf` when a rule is added:** the host
  without a leading `*.`, `www.` or `m.`. Names already in storage or a backup
  are used as they are.
- **Adding a rule switches its site on. Importing replaces everything** with
  the file, on/off included.
- **A pause is `enabled: false` plus `resumeAt`.** One alarm wakes the
  background for the earliest, and a pause that ended while Firefox was closed
  is caught at startup. Export writes a paused site as on.
- **The backup file's `version`** only changes for something an older reader
  would misread. Other settings can join as new top-level keys, which import
  ignores.
- **Suggestions are data in `suggestions.json`,** keyed by the site each
  fills. Bundles include mobile hosts, which need their own destinations, so
  they don't use `*.`. A suggestion shows while any of its rules is missing,
  and changing one only affects future adds. JSON can't hold comments, so
  what each site needs is noted below.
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
- **TikTok.** Untested on a device.
- **YouTube.** Phones get `m.youtube.com`, with its own rules. Tested on
  Android.

## Constraints

- **Site access is per rule.** The manifest has no `host_permissions`. Adding
  a rule asks for its host, as `*://host/*`, and deleting or importing gives
  back what no rule needs. `requestPermissions` must run inside the click with
  nothing awaited before it; that's why Import can't ask, and the access
  banner offers Grant instead.
- **Local pages are stored as paths,** like `/pages/blocked.html`, because
  each install has its own random `moz-extension://` origin; `dnr.ts`
  resolves them. Only `pages/` is web-accessible, and `isLocalPage` accepts
  one file name in it, nothing else.
- **`MatchPattern` is branded** and only comes from `parseMatch` or the
  storage `isRule` guard. Any other source lets unvalidated strings reach DNR.
- **Imports in `src/` use `.ts` extensions;** `tsc` rewrites them to `.js`.
- **`suggestions.json` is a JSON module** (`with { type: "json" }`), so it's
  bundled and type-checked against `Suggestion`. Firefox supports it from 138.
- **DNR values are string literals,** like `"main_frame"` and `"redirect"`.
  Firefox doesn't guarantee the enum objects.
- **Check Android support for every option, not just every API.** `npm run
  lint` flags APIs Firefox for Android lacks, but not their arguments: the
  `tabs.onUpdated` filter is desktop-only, and passing it on Android broke the
  in-app navigation watcher. MDN's compatibility tables list Android
  separately.
- **`strict_min_version` is 142,** the first Android release with
  `data_collection_permissions`.
- **`icon.svg` uses the source poster's pixel coordinates,** cropped by
  `viewBox`: a 750×599 reproduction of El Lissitzky's *Beat the Whites with
  the Red Wedge*. Edit in those coordinates.

## Left out on purpose

- **No popup.** The extension's button opens the settings page.
- **No confirmation on delete.** Only switching a site off asks.
- **No content scripts or `scripting` permission.** The cost: in-app
  navigation briefly shows the original page before the reload, which is less
  dependable on Android, where the background has to wake. Back after an
  in-app redirect fires the rule again.
- **`storage.local`, not `sync`.** Firefox for Android doesn't sync extension
  data; export and import move rules between devices.
- **No loop detection across rules.** Only a rule whose destination matches
  its own pattern is rejected.

## Toolchain

- **npm stays inside the project.** `.npmrc` keeps the cache in
  `.npm-cache/` and blocks install scripts, and web-ext runs with
  `NO_UPDATE_NOTIFIER=1`. Run npm from the project root.
- **Install warnings come from web-ext's dependencies** and only affect the
  dev tools. Don't run `npm audit fix --force`; it downgrades web-ext.
- **Prettier, default settings, pinned version,** over `src/`, including
  `suggestions.json`. Wrap comments at 80 by hand. HTML, CSS and Markdown are
  laid out by hand.
- **`npm run release` (listed) and `npm run sign` (unlisted)** both run
  `upload` and share the add-on's ID and version numbers. Mozilla never signs
  a number twice. Credentials come from `WEB_EXT_API_KEY` and
  `WEB_EXT_API_SECRET`.
- **Every upload includes the source,** since Mozilla reviews the source of
  transpiled code. `npm run source` zips an explicit file list, so add any new
  top-level file the build needs. The README's Develop section is the build
  instructions reviewers follow.
- **A temporary add-on loses its storage when removed** unless
  `extensions.webextensions.keepStorageOnUninstall` and
  `extensions.webextensions.keepUuidOnUninstall` are set in `about:config`.

## Other browsers

Firefox is the only target. `public/` and `src/` are shared,
`platform/<browser>/` holds what differs, and each browser builds into
`dist/<browser>/`. A Chrome port would need a manifest with
`background.service_worker` and no `browser_specific_settings`, `chrome.*`
aliased to `browser.*`, Chrome's types and its own `--outDir`, and Chrome's
packaging in place of web-ext.

## Verifying a change

`npm run format`, `check`, `build` and `lint`, then **Reload** in
`about:debugging`. In the extension's console, `browser.storage.local.get()`
and `browser.declarativeNetRequest.getDynamicRules()` should agree; if they
don't, look at `dnr.ts` or its listener. `browser.storage.local.clear()` and a
Reload start from nothing.

# AGENTS.md

Notes for working in this repo: what the code can't tell you. It holds
Firefox add-ons, one per folder, that share one toolchain. Read this, then
the add-on's own `AGENTS.md`. Building is in `README.md`; publishing a
version is in `RELEASING.md`.

Most of these add-ons are small quality-of-life tools for the owner's own
browsing. Some are listed on addons.mozilla.org; the rest are private, which
only means they aren't published there. All the code here is public, and
`README.md` lists every add-on.

```
AGENTS.md README.md RELEASING.md LICENSE   shared notes and the license
package.json package-lock.json             npm workspaces: the dev tools, once
tsconfig.base.json .prettierrc .npmrc      shared settings
scripts/source.sh                          zips an add-on's source for review
<add-on>/
  AGENTS.md README.md                      its design notes; its user and build docs
  package.json                             its scripts, and no dependencies
  tsconfig.json                            extends ../tsconfig.base.json
  platform/firefox/manifest.json           the manifest, which holds the version
  public/                                  HTML, CSS and icons, copied as is
  src/                                     TypeScript
  test/                                    tests, run in Node against the build
  dist/firefox/                            the build Firefox loads and Mozilla signs
  web-ext-artifacts/                       signed copies and source.zip
```

## How add-ons are built

- **Firefox for desktop and Android, Manifest V3, `browser.*` namespace.**
  TypeScript compiled by `tsc`, with no bundler and no runtime dependencies.
- **An add-on stands alone.** Nothing imports across folders: without a
  bundler, `tsc` can't take code from outside an add-on's `src/`, and each
  release would depend on files elsewhere. Copy what another add-on has; a
  shared folder can come once two add-ons need the same code.
- **Imports in `src/` use `.ts` extensions;** `tsc` rewrites them to `.js`.
- **Data files can be JSON modules** (`with { type: "json" }`), bundled and
  type-checked like code. Firefox supports them from 138.
- **DNR values are string literals,** like `"main_frame"` and `"redirect"`.
  Firefox doesn't guarantee the enum objects.
- **Check Android support for every option, not just every API.** `npm run
  lint` flags APIs Firefox for Android lacks, but not their arguments: the
  `tabs.onUpdated` filter is desktop-only, and passing it on Android broke
  Redirectional's navigation watcher. MDN's compatibility tables list Android
  separately.
- **`strict_min_version` is 142** for desktop and Android. Every manifest
  declares `data_collection_permissions`, and 142 is the first Android
  release with it.
- **Ask for host access when it's needed.** Use `optional_host_permissions`
  rather than `host_permissions`, and ask for a site when the user chooses
  something that needs it. `permissions.request` must run inside the click,
  with nothing awaited before it.
- **`storage.local`, not `sync`.** Firefox for Android doesn't sync extension
  data.
- **Each add-on's id is `<folder>@lamberta`,** and `homepage_url` is
  `https://github.com/lamberta/browser-addons`.

## Style

- **Strict TypeScript,** with the options in `tsconfig.base.json`. Values
  from outside, such as storage, files and typed input, are checked once,
  where they come in. A validated string can be a branded type, so an
  unchecked one can't take its place.
- **Comments say why,** not what. Wrap them at 80 by hand.
- **Prettier, default settings, pinned version,** over each add-on's `src/`
  and `test/`. HTML, CSS and Markdown are laid out by hand.
- **Tests run the built modules in Node,** the background page against an
  in-memory `browser` in `test/support.mjs`. They check what the add-on
  does, not what Firefox does.
- **Docs are plain and short.** Each add-on's `AGENTS.md` keeps what the code
  can't say: how it works, the data it stores, and what was left out on
  purpose and why.

## Toolchain

- **npm stays inside the project.** `.npmrc` keeps the cache in
  `.npm-cache/` and blocks install scripts, and web-ext runs with
  `NO_UPDATE_NOTIFIER=1`. Install from the root, with `npm ci` or
  `npm install -D`. Run an add-on's scripts in its folder, or from the root
  with `-w <add-on>`. npm in an add-on's folder writes its logs to a
  `.npm-cache/` there, which git and `source.zip` leave out.
- **Install warnings come from web-ext's dependencies** and only affect the
  dev tools. Don't run `npm audit fix --force`; it downgrades web-ext.
- **Every upload includes the source,** since Mozilla reviews the source of
  transpiled code. `scripts/source.sh` zips an explicit list of root files
  with the add-on's folder, so add any new root file a build needs. The
  add-on's README has the build instructions reviewers follow, so keep them
  exact.
- **A temporary add-on loses its storage when removed** unless
  `extensions.webextensions.keepStorageOnUninstall` and
  `extensions.webextensions.keepUuidOnUninstall` are set in `about:config`.

## Verifying a change

In the add-on's folder: `npm run format`, `npm test` and `npm run lint`, then
**Reload** in `about:debugging`. Permissions, DNR and anything on Android
still need a device; each add-on's `AGENTS.md` lists what to try there
before a release.

## Starting a new add-on

1. Make `<name>/` as laid out above. Copy `package.json`, `tsconfig.json` and
   `test/support.mjs` from `redirectional/`, and change the name in
   `package.json`; the scripts work as they are.
2. Write the manifest: the id and `homepage_url` above, `strict_min_version`
   142 under both `gecko` and `gecko_android`, and
   `data_collection_permissions`. Start the version low, such as 0.1.0:
   Mozilla signs each number once.
3. Add the folder to `workspaces` in the root `package.json`, and run
   `npm install` at the root to update the lockfile.
4. Write its `AGENTS.md` and `README.md`, and add it to the root README's
   table.
5. To install it for good, sign it as in `RELEASING.md`. A private add-on
   only ever uses `npm run sign`.

## Other browsers

Firefox is the only target. In each add-on, `public/` and `src/` are shared,
`platform/<browser>/` holds what differs, and each browser builds into
`dist/<browser>/`. A Chrome port would need a manifest with
`background.service_worker` and no `browser_specific_settings`, `chrome.*`
aliased to `browser.*`, Chrome's types and its own `--outDir`, and Chrome's
packaging in place of web-ext.

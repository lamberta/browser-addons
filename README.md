# Redirectional

Use URL redirection rules to own your attention.

Redirect or block pages before they load: YouTube's generated home page to
your subscriptions, Instagram's algorithmic feed to accounts you follow, or
any URL anywhere else. For Firefox on desktop and Android.

## Install

Get Redirectional from [Firefox Add-ons][listing], on desktop or Android.

[listing]: https://addons.mozilla.org/firefox/addon/redirectional/

## Use

The settings page opens after installing, and the extension's button opens it
again. Nothing runs until you add a rule: start with a suggestion for Facebook,
Instagram, TikTok or YouTube, and Firefox asks for access to that site.

A rule matches an address, over http or https, and either sends you somewhere
else, such as Wordnik's word of the day, or blocks the page:

| Pattern | Matches |
| --- | --- |
| `www.youtube.com/` | that page only |
| `www.youtube.com/shorts/*` | everything under `/shorts/` |
| `*.youtube.com/shorts/*` | the same on every subdomain |

Rules are grouped by site, its `www.` and `m.` addresses together. Each site
has an on/off switch and a ✕ to delete it. Switching off asks first, and turns
back on after 20 minutes unless you untick that.

To copy rules to another device, **Export** them and **Import** the file
there, which replaces its rules, then choose **Grant access**.

Redirectional reads only the addresses of tabs on sites you've allowed, never
page content, and collects no data.

## Develop

Needs Node (`brew install node`).

```sh
npm install
npm run build    # build into dist/firefox/
npm run check    # type-check only
npm run format   # format src/ with Prettier
npm run lint     # Mozilla's add-on validator, including Android
```

To try a build, open `about:debugging#/runtime/this-firefox`, choose **Load
Temporary Add-on…** and pick `dist/firefox/manifest.json`. **Reload** after
each build; **Inspect** opens its console. A temporary copy lasts until Firefox
restarts, and its rules go with it.

Suggestions live in `src/suggestions.json`: one bundle per site, each with a
title, a description and its rules.

Design notes are in [AGENTS.md](AGENTS.md).

## Deploy

Firefox only installs extensions Mozilla has signed. Mozilla never signs the
same `version` twice, so bump it in `platform/firefox/manifest.json` before
each upload.

1. **Once,** generate an
   [API key](https://addons.mozilla.org/developers/addon/api/key/) on
   addons.mozilla.org. The JWT secret is a password: keep it in a password
   manager, and regenerate it if it's ever exposed.

2. **In each terminal session,** set the credentials:

   ```sh
   export WEB_EXT_API_KEY='user:…'                          # JWT issuer
   read -s WEB_EXT_API_SECRET && export WEB_EXT_API_SECRET  # paste JWT secret
   ```

3. **Test privately (optional).** `npm run sign` signs a copy that isn't
   published; it's listed only on the add-on's [versions page][versions],
   which only its owner sees. On desktop, install it from **Add-ons and
   themes** → **Install Add-on From File…**. On Android, download it from the
   versions page, open **Settings → About Firefox**, tap the logo five times,
   then choose **Settings → Install Extension from File**.

4. **Release.** `npm run release` uploads the version to Firefox Add-ons;
   once Mozilla approves it, installs update themselves.

Both commands upload the source too, for Mozilla's reviewers, and save the
signed `.xpi` in `web-ext-artifacts/`.

[versions]: https://addons.mozilla.org/developers/addon/redirectional/versions

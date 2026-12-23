# Redirectional

Use URL redirection rules to own your attention.

Redirect or block pages before they load: YouTube's generated home page to
your subscriptions, Instagram's algorithmic feed to accounts you follow, or
any URL anywhere else. For Firefox on desktop and Android.

## Install

Get Redirectional from [Firefox Add-ons][listing], on desktop or Android.
The source is on [GitHub][repo].

[listing]: https://addons.mozilla.org/firefox/addon/redirectional/
[repo]: https://github.com/lamberta/browser-addons

## Use

The settings page opens after installing. To open it again, choose
Redirectional in Firefox's Extensions menu, which on Android is in the main
menu. Nothing runs until you add a rule: start with a suggestion for Facebook,
Instagram or YouTube, and Firefox asks for access to that site.

A rule matches an address, over http or https, and either sends you somewhere
else, such as Wordnik's word of the day, or blocks the page:

| Pattern | Matches |
| --- | --- |
| `www.youtube.com/` | that page only, not `www.youtube.com/?app=m` |
| `www.youtube.com/shorts/*` | everything under `/shorts/` |
| `*.youtube.com/shorts/*` | the same on every subdomain |

Rules are grouped by site, its `www.` and `m.` addresses together. Each site
has an on/off switch and a ✕ that deletes it with all its rules, and each rule
inside has its own ✕. Switching a site off or deleting it asks first; off lasts
20 minutes unless you untick that.

To copy rules to another device, **Export** them and **Import** the file
there, then choose **Grant access**. Import adds the file's rules to the ones
there; where both send the same address to different places, it asks which to
keep.

Rules don't apply in private windows unless you allow Redirectional to run in
them, in Firefox's add-ons manager.

Redirectional reads only the addresses of tabs on sites you've allowed, never
page content, and collects no data.

## Develop

Needs macOS or Linux, and Node 20 or newer with its npm (`brew install node`).
Releases are built with Node 26 and npm 11.

Redirectional is one folder in a repo of add-ons that share their dev tools.
Install them once, at the top of the repo or of the source zip:

```sh
npm ci           # install the versions in package-lock.json
```

Then, in this folder:

```sh
npm run build    # build into dist/firefox/
npm test         # build, then run the tests
npm run format   # format src/ and test/ with Prettier
npm run lint     # Mozilla's add-on validator, including Android
```

`npm ci` and `npm run build` are the whole build: `dist/firefox/` is what
Mozilla signs, file for file.

To try a build, open `about:debugging#/runtime/this-firefox`, choose **Load
Temporary Add-on…** and pick `dist/firefox/manifest.json`. **Reload** after
each build; **Inspect** opens its console. A temporary copy lasts until Firefox
restarts, and its rules go with it.

Suggestions live in `src/suggestions.json`: one bundle per site, each with a
title, a description and its rules. `npm test` checks them.

Publishing a version is in the repo's [RELEASING.md](../RELEASING.md). Design
notes are in [AGENTS.md](AGENTS.md), and those shared by every add-on in the
repo's [AGENTS.md](../AGENTS.md).

# Releasing

How a version gets from this folder into people's browsers. Firefox only
installs extensions Mozilla has signed, and these two commands get that done:

| Command | Channel | What you get |
| --- | --- | --- |
| `npm run sign` | unlisted | A signed copy in `web-ext-artifacts/` that isn't published. For testing, above all on a phone. |
| `npm run release` | listed | A new version on the [public listing][listing]. Installed copies update themselves. |

Both build, run the tests and Mozilla's validator, and upload the source for
Mozilla's reviewers. Neither goes ahead if a test fails.

**Mozilla signs each version number once, on either channel.** A test copy
uses its number up, so the release after it needs the next one.

## Once

1. **API key.** Generate one on the [API key page][key]. The JWT secret is a
   password: keep it in a password manager, never in this folder, and
   regenerate it if it's ever exposed.

2. **The first public version goes up by hand.** `npm run release` adds
   versions to a listing that exists; creating the listing takes details the
   command doesn't send. So, the first time only, set `version` in
   `platform/firefox/manifest.json` to a number the [versions page][versions]
   doesn't list, commit, and build the upload:

   ```sh
   npm test && npm run lint && npm run source
   npx web-ext build --source-dir dist/firefox --artifacts-dir web-ext-artifacts --overwrite-dest
   ```

   On the [versions page][versions] choose **Upload New Version**, set where
   to host it to **On this site**, and upload
   `web-ext-artifacts/redirectional-<version>.zip`. Say yes when asked about
   source code and upload `web-ext-artifacts/source.zip`. Then fill in the
   listing: Firefox and Android, the categories, the license (GNU GPL v3 or
   later), and the [GitHub repo][repo] as the support site. Then tag it, as
   in step 7 below.

   `web-ext sign` can also create the listing, given its details in a file
   passed with `--amo-metadata`; uploading by hand shows each field instead.

## Each release

1. **Start clean.** Everything is committed, and `npm ci` has run.

2. **Set the credentials,** once per terminal session:

   ```sh
   export WEB_EXT_API_KEY='user:…'                          # JWT issuer
   read -s WEB_EXT_API_SECRET && export WEB_EXT_API_SECRET  # paste JWT secret
   ```

3. **Bump `version`** in `platform/firefox/manifest.json`.

4. **Test a signed copy.** `npm run sign`, install the `.xpi` it saves, and go
   through [the checks](#what-to-check). Skip this, and the next step, for a
   change no device needs to see.
   - Desktop: **Add-ons and themes** → gear → **Install Add-on From File…**
   - Android: download the file from the [versions page][versions]. Open
     **Settings → About Firefox**, tap the logo five times, then choose
     **Settings → Install Extension from File**.

5. **Bump `version` again** and commit.

6. **`npm run release`.** It returns once Mozilla has the upload. The version
   goes live when Mozilla approves it, which the [versions page][versions]
   shows.

7. **Tag it:** `git tag v1.2.3 && git push origin main v1.2.3`.

## What to check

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
site can send a destination straight back (see AGENTS.md).

## When something goes wrong

| What you see | What it means |
| --- | --- |
| The version already exists | That number was signed before, perhaps as a test copy. Bump it and run the command again. |
| Authentication fails | The credentials aren't set in this terminal, or the key was regenerated. Repeat step 2. |
| An upload is refused over the Distribution Agreement | Mozilla revises it now and then. Accept the current one in the Developer Hub. |
| Validation fails | `npm run lint` runs the same checks here, and should report no errors or warnings. |
| `npm run sign` ends with "Approval: timeout exceeded" | The upload worked. Download the signed file from the [versions page][versions] once it's there. |
| A reviewer asks how to build it | The README's Develop section is the answer, and `web-ext-artifacts/source.zip` is what they were sent. |
| A released version is broken | Disable it on the [versions page][versions], then release a fix under the next number. |

[listing]: https://addons.mozilla.org/firefox/addon/redirectional/
[versions]: https://addons.mozilla.org/developers/addon/redirectional/versions
[key]: https://addons.mozilla.org/developers/addon/api/key/
[repo]: https://github.com/lamberta/redirectional

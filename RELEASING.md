# Releasing

How a version of an add-on gets from this repo into people's browsers.
Firefox only installs extensions Mozilla has signed, and these two commands,
run in the add-on's folder, get that done:

| Command | Channel | What you get |
| --- | --- | --- |
| `npm run sign` | unlisted | A signed copy in `web-ext-artifacts/` that isn't published. For testing, above all on a phone, and for private add-ons. |
| `npm run release` | listed | A new version on the add-on's public listing. Installed copies update themselves. |

Both build, run the tests and Mozilla's validator, and upload the source for
Mozilla's reviewers. Neither goes ahead if a test fails.

**Mozilla signs each version number once, on either channel.** A test copy
uses its number up, so the release after it needs the next one.

Below, `<add-on>` is the add-on's folder, which is also its name on
addons.mozilla.org. Its pages there:

- Versions: `https://addons.mozilla.org/developers/addon/<add-on>/versions`
- Public listing: `https://addons.mozilla.org/firefox/addon/<add-on>/`

## Once

1. **API key,** one for every add-on. Generate it on the [API key page][key].
   The JWT secret is a password: keep it in a password manager, never in
   this repo, and regenerate it if it's ever exposed.

2. **An add-on's first public version goes up by hand.** `npm run release`
   adds versions to a listing that exists; creating the listing takes
   details the command doesn't send. So, the first time only, set `version`
   in `<add-on>/platform/firefox/manifest.json` to a number its versions
   page doesn't list, commit, and build the upload in the add-on's folder:

   ```sh
   npm test && npm run lint && npm run source
   npx web-ext build --source-dir dist/firefox --artifacts-dir web-ext-artifacts --overwrite-dest
   ```

   On the versions page choose **Upload New Version**. Where to host it
   starts at the last choice made: choose **Change**, then **On this site**.
   Upload `web-ext-artifacts/<add-on>-<version>.zip`, say yes when asked
   about source code, and upload `web-ext-artifacts/source.zip`. Then fill
   in the listing: Firefox and Android, the categories, the license (GNU GPL
   v3 or later), and the [GitHub repo][repo] as the support site. Then tag
   it, as in step 7 below.

   After it's submitted, **Edit Product Page → Media** takes the icon and
   screenshots, which don't need a review. Upload the icon as a square PNG:
   the listing doesn't use an SVG from the manifest, though Firefox does.

   `web-ext sign` can also create the listing, given its details in a file
   passed with `--amo-metadata`; uploading by hand shows each field instead.

## Each release

1. **Start clean.** Everything is committed, and `npm ci` has run at the
   root.

2. **Set the credentials,** once per terminal session:

   ```sh
   export WEB_EXT_API_KEY='user:…'                          # JWT issuer
   read -s WEB_EXT_API_SECRET && export WEB_EXT_API_SECRET  # paste JWT secret
   ```

3. **Bump `version`** in `<add-on>/platform/firefox/manifest.json`, and `cd`
   into the add-on's folder.

4. **Test a signed copy.** `npm run sign`, install the `.xpi` it saves, and
   go through the checks in the add-on's `AGENTS.md`. Skip this, and the
   next step, for a change no device needs to see.
   - Desktop: **Add-ons and themes** → gear → **Install Add-on From File…**
   - Android: download the file from the versions page. Open
     **Settings → About Firefox**, tap the logo five times, then choose
     **Settings → Install Extension from File**.

5. **Bump `version` again** and commit.

6. **`npm run release`.** It returns once Mozilla has the upload. The version
   goes live when Mozilla approves it, which the versions page shows.

7. **Tag it** with the add-on's name:
   `git tag <add-on>-v1.2.3 && git push origin main <add-on>-v1.2.3`.

## Private add-ons

A private add-on is only ever signed unlisted: bump `version`, commit, run
`npm run sign`, install the `.xpi`, and tag it as above. Nothing updates
it, so install each new version the same way.

## When something goes wrong

| What you see | What it means |
| --- | --- |
| The version already exists | That number was signed before, perhaps as a test copy. Bump it and run the command again. |
| Authentication fails | The credentials aren't set in this terminal, or the key was regenerated. Repeat step 2. |
| An upload is refused over the Distribution Agreement | Mozilla revises it now and then. Accept the current one in the Developer Hub. |
| Validation fails | `npm run lint` runs the same checks here, and should report no errors or warnings. |
| `npm run sign` ends with "Approval: timeout exceeded" | The upload worked. Download the signed file from the versions page once it's there. |
| **Upload New Version** only offers "On your own" | The add-on is set to invisible. Set **Listing visibility** to visible on the versions page. |
| A reviewer asks how to build it | The add-on's README has a Develop section, and `web-ext-artifacts/source.zip` is what they were sent. |
| A released version is broken | Disable it on the versions page, then release a fix under the next number. |

[key]: https://addons.mozilla.org/developers/addon/api/key/
[repo]: https://github.com/lamberta/browser-addons

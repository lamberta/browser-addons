# Browser add-ons

Firefox add-ons, for desktop and Android: small tools that make the web a
little better to live with. Some are published on Firefox Add-ons; the rest
you can build and load yourself.

| Add-on | What it does | Get it |
| --- | --- | --- |
| [Redirectional](redirectional/) | Redirects or blocks pages by address, before they load | [Firefox Add-ons][redirectional] |

[redirectional]: https://addons.mozilla.org/firefox/addon/redirectional/

## Develop

Needs macOS or Linux, and Node 20 or newer with its npm (`brew install node`).
The add-ons share one set of dev tools, installed once at the top:

```sh
npm ci           # install the versions in package-lock.json
npm test         # build and test every add-on
npm run lint     # Mozilla's add-on validator, for every add-on
```

Each add-on's README says how to build and try it; the commands run in its
folder. Firefox only keeps an add-on installed for good once Mozilla has
signed it, which is in [RELEASING.md](RELEASING.md). How the repo is laid
out, and how to start a new add-on, is in [AGENTS.md](AGENTS.md).

## License

[GNU GPL v3 or later](LICENSE).

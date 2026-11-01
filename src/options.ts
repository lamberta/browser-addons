import { getSites, onSitesChanged, setSites } from "./storage.ts";
import {
  missingOrigins,
  releaseUnusedOrigins,
  requestPermissions,
} from "./permissions.ts";
import { parseRule } from "./matching.ts";
import { rulesToAdd, SUGGESTIONS } from "./suggestions.ts";
import { exportSites, importSites } from "./backup.ts";
import {
  allRules,
  switchOff,
  switchOn,
  withAdded,
  withoutSite,
} from "./sites.ts";
import { must, wrappableUrl } from "./dom.ts";
import { wireSiteSwitch } from "./toggle.ts";
import type { Suggestion } from "./suggestions.ts";
import type { Rule, RuleDraft, Site, Sites } from "./types.ts";

const form = must<HTMLFormElement>("#add-form");
const matchInput = must<HTMLInputElement>("#match");
const actionSelect = must<HTMLSelectElement>("#action");
const targetInput = must<HTMLInputElement>("#target");
const targetField = must<HTMLElement>("#target-field");
const formError = must<HTMLElement>("#form-error");
const list = must<HTMLUListElement>("#sites");
const emptyNote = must<HTMLElement>("#empty");
const suggestionsSection = must<HTMLElement>("#suggestions");
const suggestionList = must<HTMLUListElement>("#suggestion-list");
const suggestionError = must<HTMLElement>("#suggestion-error");
const accessNotice = must<HTMLElement>("#access");
const accessHosts = must<HTMLElement>("#access-hosts");
const exportButton = must<HTMLButtonElement>("#export");
const importInput = must<HTMLInputElement>("#import-file");
const backupMessage = must<HTMLElement>("#backup-message");

/** Matches the "block it" option's data-target in options.html. */
const BLOCK_PAGE = "/pages/blocked.html";

const template = <T extends Element>(id: string, selector: string): T =>
  must<T>(selector, must<HTMLTemplateElement>(id).content);
const siteTemplate = template<HTMLLIElement>("#site-template", ".site");
const ruleTemplate = template<HTMLLIElement>("#rule-template", ".rule");
const suggestionTemplate = template<HTMLLIElement>(
  "#suggestion-template",
  ".suggestion",
);

// Read once at start, then reassigned only by the storage listener, which fires
// for local writes too — so there is exactly one path by which this changes.
let sites: Sites = {};

function show(box: HTMLElement, message: string | null): void {
  box.textContent = message ?? "";
  box.hidden = message === null;
}

const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const count = (n: number): string => `${n} ${n === 1 ? "rule" : "rules"}`;

/**
 * Asks for access to the new rules' sites, then saves them, switching those
 * sites on. The permission request is the first await, so call this — never
 * await anything before it — straight from a click or submit: Firefox only
 * shows the prompt while the user gesture is still live.
 */
async function addRules(
  added: readonly Rule[],
  box: HTMLElement,
): Promise<boolean> {
  let granted: boolean;
  try {
    granted = await requestPermissions(...added);
  } catch (error) {
    show(box, `Firefox rejected that URL: ${describe(error)}`);
    return false;
  }
  if (!granted) {
    show(box, "Without access to that site, the rule can't run.");
    return false;
  }

  show(box, null);
  await setSites(withAdded(sites, added));
  return true;
}

/* -------------------------------------------------------------- suggestions */

function renderSuggestion(suggestion: Suggestion): HTMLLIElement {
  const node = suggestionTemplate.cloneNode(true) as HTMLLIElement;
  must<HTMLElement>(".suggestion-title", node).textContent = suggestion.title;
  must<HTMLElement>(".suggestion-description", node).textContent =
    suggestion.description;

  must<HTMLButtonElement>(".suggestion-add", node).addEventListener(
    "click",
    () => {
      // Worked out at click time, against the rules as they are now.
      void addRules(rulesToAdd(suggestion, allRules(sites)), suggestionError);
    },
  );
  return node;
}

/** Shows only suggestions with something left to add. */
function renderSuggestions(): void {
  const rules = allRules(sites);
  const pending = SUGGESTIONS.filter(
    (suggestion) => rulesToAdd(suggestion, rules).length > 0,
  );
  suggestionList.replaceChildren(...pending.map(renderSuggestion));
  suggestionsSection.hidden = pending.length === 0;
}

/* ------------------------------------------------------------- custom rules */

/** Presets, "block it" included, carry their destination on the <option>. */
const preset = (): string | undefined =>
  actionSelect.selectedOptions[0]?.dataset["target"];

function readDraft(): RuleDraft {
  return { match: matchInput.value, target: preset() ?? targetInput.value };
}

actionSelect.addEventListener("change", () => {
  targetField.hidden = preset() !== undefined;
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const parsed = parseRule(readDraft());
  if (!parsed.ok) return show(formError, parsed.error);
  void addRules([parsed.value], formError).then((added) => {
    if (!added) return;
    form.reset();
    targetField.hidden = false;
  });
});

/* -------------------------------------------------------------- site access */

/** `*://*.youtube.com/*` → `*.youtube.com` */
const hostOf = (origin: string): string =>
  origin.replace(/^[^:]+:\/\/|\/\*$/g, "");

// Firefox lets you revoke site access at any time, which silently stops rules
// firing. Say so, and offer it back.
async function refreshAccess(): Promise<void> {
  const missing = await missingOrigins(allRules(sites));
  accessHosts.textContent = missing.map(hostOf).join(", ");
  accessNotice.hidden = missing.length === 0;
}

must<HTMLButtonElement>("#grant").addEventListener("click", () => {
  // Called, not awaited, for the same user-gesture reason as addRules.
  void requestPermissions(...allRules(sites));
});

// Also catches grants and revocations made in Firefox's add-ons manager.
browser.permissions.onAdded.addListener(() => void refreshAccess());
browser.permissions.onRemoved.addListener(() => void refreshAccess());

/* -------------------------------------------------------------------- sites */

// Sites expanded to show their rules. Kept here so a re-render after any
// change doesn't fold them all back up.
const openSites = new Set<string>();

const withoutScheme = (url: string): string => url.replace(/^https?:\/\//, "");

const timeOf = (ms: number): string =>
  new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** "4 rules", or "4 rules · back on at 3:45 PM" while paused. */
function statusOf(site: Site): string {
  const rules = count(site.rules.length);
  return site.resumeAt === undefined
    ? rules
    : `${rules} · back on at ${timeOf(site.resumeAt)}`;
}

async function deleteSite(name: string): Promise<void> {
  const remaining = withoutSite(sites, name);
  await setSites(remaining);
  await releaseUnusedOrigins(allRules(remaining));
}

function renderRule(rule: Rule): HTMLLIElement {
  const node = ruleTemplate.cloneNode(true) as HTMLLIElement;
  must<HTMLElement>(".rule-match", node).replaceChildren(
    ...wrappableUrl(rule.match),
  );

  const destination = must<HTMLElement>(".rule-dest", node);
  if (rule.target === BLOCK_PAGE) {
    destination.textContent = "blocked";
    destination.classList.add("is-block");
  } else {
    destination.replaceChildren(
      "→ ",
      ...wrappableUrl(withoutScheme(rule.target)),
    );
  }
  return node;
}

function renderSite([name, site]: [string, Site]): HTMLLIElement {
  const node = siteTemplate.cloneNode(true) as HTMLLIElement;
  must<HTMLElement>(".site-name", node).textContent = name;
  must<HTMLElement>(".site-status", node).textContent = statusOf(site);
  must<HTMLElement>(".site-rules", node).replaceChildren(
    ...site.rules.map(renderRule),
  );

  const details = must<HTMLDetailsElement>("details", node);
  details.open = openSites.has(name);
  details.addEventListener("toggle", () => {
    if (details.open) openSites.add(name);
    else openSites.delete(name);
  });

  wireSiteSwitch(node, name, site.enabled, {
    on: () => void setSites(switchOn(sites, name)),
    off: (resumeAt) => void setSites(switchOff(sites, name, resumeAt)),
  });
  must<HTMLElement>(".site-enabled", node).setAttribute(
    "aria-label",
    `${name} on`,
  );

  const remove = must<HTMLButtonElement>(".delete", node);
  remove.setAttribute("aria-label", `Delete ${name}`);
  remove.addEventListener("click", () => void deleteSite(name));

  return node;
}

function render(): void {
  const entries = Object.entries(sites);
  list.replaceChildren(...entries.map(renderSite));
  emptyNote.hidden = entries.length > 0;
  renderSuggestions();
  void refreshAccess();
}

/* ------------------------------------------------------------------- backup */

function report(message: string, isError = false): void {
  backupMessage.classList.toggle("error", isError);
  show(backupMessage, message);
}

exportButton.addEventListener("click", () => {
  // A plain download, so no `downloads` permission is needed.
  const link = document.createElement("a");
  const json = encodeURIComponent(exportSites(sites));
  link.href = `data:application/json;charset=utf-8,${json}`;
  link.download = "redirectional.json";
  document.body.append(link);
  link.click();
  link.remove();
});

must<HTMLButtonElement>("#import").addEventListener("click", () =>
  importInput.click(),
);

importInput.addEventListener("change", () => {
  const file = importInput.files?.[0];
  // Cleared so that choosing the same file again still fires "change".
  importInput.value = "";
  if (file === undefined) return;
  importFile(file).catch((error: unknown) => report(describe(error), true));
});

/**
 * Replaces every rule with the file's. Doesn't ask for site access: reading the
 * file is async, so by the time the sites are known Firefox no longer counts
 * the click as a user gesture. The access banner offers Grant instead.
 */
async function importFile(file: File): Promise<void> {
  const result = importSites(await file.text());
  if (!result.ok) return report(result.error, true);

  const rules = allRules(result.value);
  await setSites(result.value);
  await releaseUnusedOrigins(rules);

  const parts = [`Replaced your rules with the file's ${count(rules.length)}.`];
  if ((await missingOrigins(rules)).length > 0) {
    parts.push("Some sites need access: choose Grant access at the top.");
  }
  report(parts.join(" "));
}

/* -------------------------------------------------------------------- start */

onSitesChanged((next) => {
  sites = next;
  render();
});

sites = await getSites();
render();

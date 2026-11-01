import { PAUSE_MINUTES } from "./sites.ts";
import { must } from "./dom.ts";

const MINUTE = 60_000;

/** What a site's switch does once the choice is made. */
export interface SwitchActions {
  readonly on: () => void;
  /** Off until `resumeAt` (ms since the epoch), or for good when undefined. */
  readonly off: (resumeAt: number | undefined) => void;
}

function button(label: string): HTMLButtonElement {
  const node = document.createElement("button");
  node.type = "button";
  node.textContent = label;
  return node;
}

/** "Turn youtube.com off?", with "turn it back on after 20 minutes" ticked. */
function askToTurnOff(name: string, actions: SwitchActions): HTMLElement {
  const panel = document.createElement("div");
  panel.className = "turn-off";

  const question = document.createElement("p");
  question.textContent = `Turn ${name} off?`;

  const later = document.createElement("input");
  later.type = "checkbox";
  later.checked = true;
  const laterLabel = document.createElement("label");
  laterLabel.append(later, `Turn it back on after ${PAUSE_MINUTES} minutes`);

  const off = button("Turn off");
  off.addEventListener("click", () => {
    const resumeAt = Date.now() + PAUSE_MINUTES * MINUTE;
    actions.off(later.checked ? resumeAt : undefined);
  });
  const keep = button("Keep it on");
  keep.addEventListener("click", () => panel.remove());

  const buttons = document.createElement("div");
  buttons.className = "actions";
  buttons.append(off, keep);

  panel.append(question, laterLabel, buttons);
  return panel;
}

/**
 * Wires a site row's on/off switch. Turning a site on is immediate. Turning it
 * off asks first — a little friction — and by default only pauses it. The
 * actions store the change; the storage listener re-renders the row.
 *
 * The row needs a `.site-enabled` checkbox. The question opens on its own line
 * under the whole row, so the row's switch and delete button stay beside the
 * site's name.
 */
export function wireSiteSwitch(
  row: HTMLElement,
  name: string,
  enabled: boolean,
  actions: SwitchActions,
): void {
  const toggle = must<HTMLInputElement>(".site-enabled", row);
  toggle.checked = enabled;
  row.classList.toggle("is-off", !enabled);

  toggle.addEventListener("change", () => {
    if (toggle.checked) return actions.on();

    // Stays on until "Turn off" is chosen.
    toggle.checked = true;
    if (row.querySelector(".turn-off") === null)
      row.append(askToTurnOff(name, actions));
  });
}

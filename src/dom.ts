/**
 * A URL as text with line-break opportunities after each path slash and before
 * the query, so narrow screens wrap `…/feed/` + `subscriptions` rather than
 * splitting a word.
 */
export function wrappableUrl(url: string): (string | HTMLElement)[] {
  return url
    .split(/(?<=[^/]\/)(?!\/)|(?=\?)/)
    .flatMap((part, index) =>
      index === 0 ? [part] : [document.createElement("wbr"), part],
    );
}

/** A question with two answers, asked by `ask`. */
export interface Question {
  readonly text: string;
  /** Goes between the question and its buttons, such as a checkbox. */
  readonly extra?: readonly Node[];
  readonly yes: string;
  readonly no: string;
  readonly onYes: () => void;
  /** Leave out when `no` should only close the question. */
  readonly onNo?: () => void;
}

/**
 * Asks `question` in a card at the end of `parent`, in place of any question
 * already open there. Either answer closes it. Under a site's row, the card
 * takes a line of its own, so the row's switch and ✕ stay by the site's name.
 */
export function ask(parent: HTMLElement, question: Question): void {
  const card = document.createElement("div");
  card.className = "ask";

  const text = document.createElement("p");
  text.textContent = question.text;

  const answer = (label: string, then?: () => void): HTMLButtonElement => {
    const node = document.createElement("button");
    node.type = "button";
    node.textContent = label;
    node.addEventListener("click", () => {
      card.remove();
      then?.();
    });
    return node;
  };
  const buttons = document.createElement("div");
  buttons.className = "actions";
  buttons.append(
    answer(question.yes, question.onYes),
    answer(question.no, question.onNo),
  );

  card.append(text, ...(question.extra ?? []), buttons);
  parent.querySelector(".ask")?.remove();
  parent.append(card);
}

/** querySelector, but it throws at load time instead of handing back null. */
export function must<T extends Element>(
  selector: string,
  root: ParentNode = document,
): T {
  const element = root.querySelector<T>(selector);
  if (element === null) throw new Error(`Missing element: ${selector}`);
  return element;
}

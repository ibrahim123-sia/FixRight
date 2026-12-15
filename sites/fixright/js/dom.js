// Tiny DOM helpers. Text is always set as text, never as HTML.

/**
 * Make an element.
 *
 * :param tag: The tag name.
 * :param attrs: Attributes, such as {class: "x", type: "button"}. A "on" key may hold
 *   an object of event handlers.
 * :param children: Strings or nodes.
 * :return: The element.
 */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (key === "on") {
      for (const [name, handler] of Object.entries(value)) {
        node.addEventListener(name, handler);
      }
    } else if (value === true) {
      node.setAttribute(key, "");
    } else if (value !== false && value != null) {
      node.setAttribute(key, String(value));
    }
  }
  for (const child of children.flat()) {
    if (child != null && child !== false) {
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
  }
  return node;
}

/**
 * Open a modal dialog and wait for the visitor's choice.
 *
 * :param build: Receives a function done(value) and returns the dialog's content nodes.
 * :param label: The dialog's accessible name.
 * :return: A promise of the value passed to done(). Escape gives "cancel".
 */
export function modal(build, label) {
  return new Promise((resolve) => {
    const dialog = el("dialog", {class: "fx", "aria-label": label});
    let value = "cancel";
    const done = (result) => {
      value = result;
      dialog.close();
    };
    dialog.append(...build(done));
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(value);
    });
    document.body.append(dialog);
    dialog.showModal();
    // Start on the heading, which Enter cannot activate, so a stray Enter confirms nothing.
    const heading = dialog.querySelector("h2");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    }
  });
}

/**
 * Format a price range.
 *
 * :param min: The lowest price.
 * :param max: The highest price.
 * :param currency: The currency code.
 * :return: Such as "$110 to $290 USD".
 */
export function priceText(min, max, currency = "USD") {
  return `$${min} to $${max} ${currency}`;
}

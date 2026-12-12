// Small helpers for the controls in a sim's side panel: sliders, dropdowns,
// buttons and checkboxes. Plain DOM, no framework.

function row(parent: HTMLElement, className = "row"): HTMLDivElement {
  const div = document.createElement("div");
  div.className = className;
  parent.appendChild(div);
  return div;
}

export interface SliderOptions {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  /** Turns the value into the text shown next to the label. */
  format?: (v: number) => string;
  onInput: (v: number) => void;
}

/** A labelled range slider. Returns a setter to change the value from code. */
export function slider(parent: HTMLElement, o: SliderOptions): (v: number) => void {
  const div = row(parent);
  const label = document.createElement("label");
  const text = document.createElement("span");
  const value = document.createElement("span");
  value.className = "value";
  text.textContent = o.label;
  label.append(text, value);
  const input = document.createElement("input");
  Object.assign(input, { type: "range", min: String(o.min), max: String(o.max), step: String(o.step), value: String(o.value) });
  const fmt = o.format ?? ((v: number) => String(v));
  const show = () => (value.textContent = fmt(Number(input.value)));
  input.addEventListener("input", () => {
    show();
    o.onInput(Number(input.value));
  });
  show();
  label.appendChild(input);
  div.appendChild(label);
  return (v) => {
    input.value = String(v);
    show();
  };
}

/** A labelled dropdown. */
export function select<T extends string>(
  parent: HTMLElement,
  label: string,
  options: { value: T; text: string }[],
  value: T,
  onChange: (v: T) => void,
): (v: T) => void {
  const div = row(parent);
  const l = document.createElement("label");
  l.textContent = label;
  const s = document.createElement("select");
  for (const o of options) s.add(new Option(o.text, o.value, false, o.value === value));
  s.addEventListener("change", () => onChange(s.value as T));
  l.appendChild(s);
  div.appendChild(l);
  return (v) => (s.value = v);
}

/** A row of buttons. */
export function buttons(parent: HTMLElement, items: { text: string; onClick: (b: HTMLButtonElement) => void }[]): HTMLButtonElement[] {
  const div = row(parent, "row buttons");
  return items.map((it) => {
    const b = document.createElement("button");
    b.textContent = it.text;
    b.addEventListener("click", () => it.onClick(b));
    div.appendChild(b);
    return b;
  });
}

/** A checkbox with a label. */
export function checkbox(parent: HTMLElement, label: string, value: boolean, onChange: (v: boolean) => void): void {
  const div = row(parent);
  const l = document.createElement("label");
  l.className = "check";
  const c = document.createElement("input");
  c.type = "checkbox";
  c.checked = value;
  c.addEventListener("change", () => onChange(c.checked));
  l.append(c, document.createTextNode(" " + label));
  div.appendChild(l);
}

import { btn, el, input, select, choices, section } from "./ui.js";
import { contract, exposeText, setSlot } from "./slots.js";

export function slotPanel({ files, ix, o, save }) {
  const panel = section("Text properties");
  const error = el("p", null, "inline-error");
  function edit(fn) {
    try {
      save(fn());
    } catch (e) {
      error.textContent = e.message;
    }
  }
  try {
    const { fields, candidates } = contract(ix, o);
    for (const { name, custom, initial, override } of fields.values()) {
      if (custom) {
        panel.append(el("p", name + " · Custom content in HTML", "hint"));
        continue;
      }
      panel.append(
        input("Shared " + name, initial, (v) =>
          edit(() => setSlot(files, o.id, name, "default", v, ix.page)),
        ),
      );
      const field = input("Override " + name, override, (v) =>
        edit(() => setSlot(files, o.id, name, "override", v, ix.page)),
      );
      field.lastElementChild.placeholder = initial;
      panel.append(field);
      if (override !== undefined)
        panel.append(
          btn(
            "Reset " + name,
            () => edit(() => setSlot(files, o.id, name, "reset", "", ix.page)),
            "outline",
          ),
        );
    }
    if (candidates.length) {
      const target = select(
        "Text layer",
        choices(candidates),
        candidates[0],
        () => {},
      );
      const name = input("Public name", "", () => {});
      panel.append(
        target,
        name,
        btn(
          "Expose text",
          () =>
            edit(() =>
              exposeText(
                files,
                o.id,
                target.lastElementChild.value,
                name.lastElementChild.value.trim(),
                ix.page,
              ),
            ),
          "outline",
        ),
      );
    }
    if (!candidates.length && !fields.size) return null;
    panel.append(
      el(
        "p",
        "Shared values update the definition. An override belongs to this instance.",
        "hint",
      ),
    );
  } catch (e) {
    error.textContent = e.message;
  }
  panel.append(error);
  return panel;
}

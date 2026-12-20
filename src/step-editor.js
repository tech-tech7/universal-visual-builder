import { colorField } from "./colors.js";
import { btn, el, input, row, select } from "./ui.js";
import {
  functionSource,
  stepHasValue,
  stepLabels,
} from "./action-functions.js";

export function valueField(label, initial, update, type = "text") {
  const field = input(
    label,
    initial,
    () => {},
    type === "paint" ? "text" : type,
  );
  const control = field.querySelector("input");
  control.oninput = () =>
    update(type === "number" ? control.valueAsNumber : control.value);
  if (type === "paint")
    return colorField(
      field,
      "color",
      null,
      (v) => {
        control.value = v;
        update(v);
      },
      "Pick " + label,
    );
  return field;
}
export function makeStep(action) {
  const step = { object: "target", action };
  if (stepHasValue(action)) step.value = action === "text" ? "Done" : "#6551c9";
  return step;
}

export function functionEditor(panel, definition, callers) {
  const { steps, original } = definition;
  const code = el("pre", null, "function-source");
  function updateCode() {
    try {
      code.textContent = functionSource(definition.name, steps);
    } catch (error) {
      code.textContent = error.message;
    }
  }
  if (original)
    panel.append(
      el(
        "p",
        "Edits to " +
          original.name +
          " update all its callers. Connected workflows: " +
          callers +
          ".",
        "hint",
      ),
    );
  else
    panel.append(
      valueField("Function name", definition.name, (v) => {
        definition.name = v.trim();
        updateCode();
      }),
    );
  const list = el("div", null, "step-list");
  function draw() {
    list.replaceChildren();
    steps.forEach((step, index) => {
      const block = el("div", null, "action-step");
      function move(delta) {
        steps.splice(index, 1);
        steps.splice(index + delta, 0, step);
        draw();
      }
      const controls = el("div", null, "step-controls");
      for (const [label, caption, fn, disabled] of [
        ["Move up", "↑", () => move(-1), !index],
        ["Move down", "↓", () => move(1), index === steps.length - 1],
        [
          "Remove step",
          "×",
          () => {
            steps.splice(index, 1);
            draw();
          },
          steps.length === 1,
        ],
      ]) {
        const b = btn(caption, fn, "outline");
        b.setAttribute("aria-label", label + " " + (index + 1));
        b.title = label;
        b.disabled = disabled;
        controls.append(b);
      }
      const fields = row(
        select(
          "Apply to",
          [
            ["target", "Target"],
            ["source", "Event source"],
          ],
          step.object,
          (v) => {
            step.object = v;
            updateCode();
          },
        ),
        select("Step action", Object.entries(stepLabels), step.action, (v) => {
          steps[index] = { ...makeStep(v), object: step.object };
          draw();
        }),
      );
      if (stepHasValue(step.action))
        fields.append(
          valueField(
            step.action === "text" ? "Step text" : "Step color",
            step.value,
            (v) => {
              step.value = v;
              updateCode();
            },
            step.action === "text" ? "text" : "paint",
          ),
        );
      block.append(fields, controls);
      list.append(block);
    });
    updateCode();
  }
  const details = el("details", null, "code-disclosure");
  details.append(el("summary", "Generated JavaScript"), code);
  panel.append(
    list,
    btn(
      "Add step",
      () => {
        steps.push(makeStep("background"));
        draw();
      },
      "outline",
    ),
    details,
  );
  draw();
}

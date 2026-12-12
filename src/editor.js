import { EditorView, basicSetup } from "codemirror";
import { EditorState, Transaction } from "@codemirror/state";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { javascript } from "@codemirror/lang-javascript";
// CodeMirror counts a line break as one character. Parsers and range edits
// use the original UTF-16 offsets, including both characters of a CRLF break.
export function sourceOffsets(text) {
  const breaks = [];
  for (
    let at = text.indexOf("\r\n");
    at !== -1;
    at = text.indexOf("\r\n", at + 2)
  )
    breaks.push(at);
  function count(offset, normalized) {
    let low = 0,
      high = breaks.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (breaks[mid] - (normalized ? mid : 0) < offset) low = mid + 1;
      else high = mid;
    }
    return low;
  }
  const toSource = (at) => at + count(at, true);
  return {
    text,
    toSource,
    toEditor: (at) => at - count(at, false),
    apply(changes) {
      const separator = text.match(/\r\n?|\n/)?.[0] || "\n";
      const pieces = [];
      let previous = 0;
      changes.iterChanges((from, to, _start, _end, inserted) => {
        pieces.push(
          text.slice(previous, toSource(from)),
          inserted.sliceString(0, inserted.length, separator),
        );
        previous = toSource(to);
      });
      pieces.push(text.slice(previous));
      return pieces.join("");
    },
  };
}
export function sourceEditor(parent, onEdit, onSelect) {
  let view,
    file,
    offsets,
    external = false;
  function open(path, text) {
    if (view && path === file && offsets.text === text) return;
    offsets = sourceOffsets(text);
    external = true;
    if (file === path && view)
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        annotations: Transaction.addToHistory.of(false),
      });
    else {
      view?.destroy();
      file = path;
      const lang = /\.(html|svg|xml)$/i.test(path)
        ? html()
        : /\.css$/i.test(path)
          ? css()
          : /\.(m?js|json|webmanifest)$/i.test(path)
            ? javascript()
            : [];
      view = new EditorView({
        parent,
        state: EditorState.create({
          doc: text,
          extensions: [
            basicSetup,
            lang,
            EditorView.lineWrapping,
            EditorView.contentAttributes.of({ "aria-label": "Source editor" }),
            EditorView.updateListener.of((u) => {
              if (external) return;
              if (u.docChanged) {
                offsets = sourceOffsets(offsets.apply(u.changes));
                onEdit(file, offsets.text);
              }
              if (u.selectionSet && !u.docChanged)
                onSelect(file, offsets.toSource(u.state.selection.main.head));
            }),
          ],
        }),
      });
    }
    external = false;
  }
  return {
    open,
    reset() {
      view?.destroy();
      view = undefined;
      file = undefined;
      offsets = undefined;
    },
    highlight(from, to) {
      if (!view) return;
      from = offsets.toEditor(from);
      to = offsets.toEditor(to);
      external = true;
      view.dispatch({
        selection: { anchor: from, head: to },
        effects: EditorView.scrollIntoView(from, { y: "center" }),
      });
      external = false;
    },
    focus() {
      view?.focus();
    },
  };
}

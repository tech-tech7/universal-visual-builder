import { EditorView, basicSetup } from "codemirror";
import { EditorState } from "@codemirror/state";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { javascript } from "@codemirror/lang-javascript";
export function sourceEditor(parent, onEdit, onSelect) {
  let view,
    file,
    external = false;
  function open(path, text) {
    if (view && path === file && view.state.doc.toString() === text) return;
    external = true;
    if (file === path && view)
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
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
              if (u.docChanged) onEdit(file, u.state.doc.toString());
              if (u.selectionSet && !u.docChanged)
                onSelect(file, u.state.selection.main.head);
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
    },
    highlight(from, to) {
      if (!view) return;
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

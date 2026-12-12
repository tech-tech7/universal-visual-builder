// Preview only. Without allow-forms, Chromium stops before submit handlers.
// Preserve native field validation and let a submit handler consume the event.
// Never perform navigation, requestSubmit(), submission or a network request.
window.addEventListener("click", (event) => {
  if (event.defaultPrevented) return;
  const submitter = event.target.closest?.("button,input");
  const form = submitter?.form;
  if (
    !form ||
    !["submit", "image"].includes(submitter.type) ||
    submitter.disabled
  )
    return;
  event.preventDefault();
  if (
    !form.noValidate &&
    !submitter.formNoValidate &&
    !HTMLFormElement.prototype.reportValidity.call(form)
  )
    return;
  const submit = new SubmitEvent("submit", {
    bubbles: true,
    cancelable: true,
    submitter,
  });
  if (form.dispatchEvent(submit))
    console.warn(
      "Form navigation is disabled in Preview. Test submission on the exported site.",
    );
});

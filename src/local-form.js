// Embedded Arcade has no allow-forms. Browsers can refuse submission before
// firing "submit", even for a form that never navigates. Handle activation
// locally, keeping Enter, native validation and accessible controls.
export function localForm(form, action) {
  const button = form.querySelector('button[type="submit"]');
  function commit(event) {
    event.preventDefault();
    if (!button.disabled && form.reportValidity()) action();
  }
  button.onclick = commit;
  form.onsubmit = commit;
}

// Codes are temporary aliases. Player invites and read-only watch keys stay separate.
const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function makeRoomCode() {
  let code = "";
  while (code.length < 6) {
    for (const byte of crypto.getRandomValues(new Uint8Array(8))) {
      if (byte >= 256 - 256 % alphabet.length) continue;
      code += alphabet[byte % alphabet.length];
      if (code.length === 6) break;
    }
  }
  return code;
}

export function roomCode(raw) {
  if (typeof raw !== "string" || !/^[a-z0-9]{3}[ -]?[a-z0-9]{3}$/i.test(raw.trim())) return null;
  const code = raw.trim().replace(/[ -]/, "").toUpperCase();
  return [...code].every(c => alphabet.includes(c)) ? code : null;
}

export const joinForm = `<form class="join-code">
  <label for="join-code">Join by code</label>
  <input id="join-code" placeholder="ABC234" maxlength="7" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" required>
  <button class="button soft">Join</button>
  <small role="status"></small>
</form>`;

export function bindJoinForm(form, resolve, join) {
  if (!form) return;
  const field = form.querySelector("input"), button = form.querySelector("button"), note = form.querySelector("small");
  field.oninput = () => { note.textContent = ""; };
  form.onsubmit = async event => {
    event.preventDefault();
    if (button.disabled) return;
    const code = roomCode(field.value);
    if (!code) {
      note.textContent = "Enter six letters or numbers. Leave out I, L, O, 0 and 1.";
      field.focus();
      return;
    }
    field.value = code;
    button.disabled = field.readOnly = true;
    note.textContent = "Finding room…";
    try {
      const room = await resolve(code);
      if (form.isConnected && !form.hidden) join(room);
    } catch (error) {
      note.textContent = error.message;
    } finally {
      button.disabled = field.readOnly = false;
    }
  };
}

const bits = { fire: 1, ads: 2, jump: 4, sprint: 8, crouch: 16, reload: 32, frag: 64, melee: 128 };
export const bindings = Object.freeze({
  forward: "KeyW", back: "KeyS", left: "KeyA", right: "KeyD", sprint: "ShiftLeft", jump: "Space",
  crouch: "ControlLeft", reload: "KeyR", melee: "KeyF", frag: "KeyG", fire: "Mouse0", ads: "Mouse2",
  primary: "Digit1", secondary: "Digit2", knife:"Digit3", grenade:"Digit4", streak1: "Digit6", streak2: "Digit7", streak3: "Digit5",
  inspect: "KeyI", ping: "KeyZ", walk: "AltLeft", ability: "KeyE", utility: "KeyX", swap: "KeyQ", scoreboard: "Tab", pause: "Escape", chat: "KeyT", teamChat: "KeyY", talk: "KeyV", radio:"KeyC", mute:"KeyM", deafen:"KeyN", quick:"KeyB", help:"F1",
});
export function cleanKeys(keys) {
  const result = {};
  for (const action of Object.keys(bindings)) {
    const code = keys?.[action];
    if (typeof code === "string" && /^[a-zA-Z0-9_-]{1,32}$/.test(code)) result[action] = code;
  }
  return result;
}
export const deadzone = (radius, dz = .15) => Math.min(1, Math.max(0, (radius - dz) / (1 - dz)));
export const curve = value => Math.sign(value) * Math.abs(value) ** 1.8;
export function assist(target, dt) {
  if (!target || !(target.distance >= 0 && target.distance < 65)) return 0;
  const cone = Math.min(.09, .025 + .48 / (target.distance + 1));
  return Math.max(0, 1 - Math.hypot(target.yaw, target.pitch) / cone) * (1 - Math.exp(-4 * dt)) || 0;
}
const padActions = ["jump", "crouch", "reload", "swap", "talk", "frag", "ads", "fire", "scoreboard", "pause", "sprint", "melee", "streak1", "quick", "streak2", "streak3"];
const padNames = {
  xbox: ["A","B","X","Y","LB","RB","LT","RT","View","Menu","LS","RS"],
  ps: ["Cross","Circle","Square","Triangle","L1","R1","L2","R2","Share","Options","L3","R3"],
  pad: ["1","2","3","4","L1","R1","L2","R2","Select","Start","L3","R3"],
};
const extra = { ControlLeft: "crouch", ControlRight: "crouch", Enter: "chat", NumpadEnter: "chat", ShiftRight: "sprint" };
const touchNames = { fire: "Fire", ads: "Aim", jump: "Jump", crouch: "Slide", reload: "Load", swap: "Swap", frag: "Throw", melee: "Melee", utility: "Cycle", ability: "Skill", talk: "Mic", ping: "Ping" };
const empty = {};
const padFamily = id => /054c|sony|playstation|dualsense|dualshock/i.test(id) ? "ps" : /xbox|xinput|045e/i.test(id) ? "xbox" : "pad";
export function createInput({ element, settings = {}, onDevice, onAction }) {
  const doc = element.ownerDocument ?? globalThis.document, win = doc.defaultView ?? globalThis.window;
  const off = [], held = new Map(), down = Object.create(null), fingers = new Map();
  const cmd = { moveX: 0, moveZ: 0, look: [0, 0], buttons: 0, slot: -1, streak: -1 };
  let device = win.matchMedia?.("(pointer: coarse)").matches ? "touch" : "kbm", since = -Infinity;
  let toggled = 0, toggleMask = 0, vehicle=0, mode="";
  function context(v,seat) {
    const next=!v?"":seat===0?v.kind:seat>0?"rider":"board";
    if (next===mode) return;
    mode=next; toggled=0;
    if (!root) return;
    root.dataset.ride=mode;
    const driver=mode==="rover" || mode==="heli";
    const labels={melee:!mode?"Melee":mode==="board"?"Board":"Exit",ability:seat>=0?"Seat":"Skill",
      jump:driver?v.air?"Up":"Drift":"Jump",crouch:driver?v.air?"Down":"Boost":"Slide"};
    for (const action in labels) root.querySelector('[data-action='+action+']').textContent=labels[action];
  }
  let keys, reverse, dx = 0, dy = 0, tx = 0, tz = 0, taps = 0, slot = -1, gun = 0, streak = -1;
  let padId, pad, family = "pad", mask = 0, stick, drag, root, ring, nub, blurred = false, disposed = false;
  const locked = () => doc.pointerLockElement === element;
  function listen(node, type, fn) {
    node.addEventListener(type, fn, { passive: false });
    off.push(() => node.removeEventListener(type, fn));
  }
  function active(next, decisive = false) {
    if (device === next) return;
    const now = performance.now();
    if (!decisive && now - since < 250) return;
    since = now; device = next;
    if (root) root.hidden = next !== "touch";
    onDevice?.(next);
  }
  let inspect=false, lastGun=1, wheelAt=-Infinity;
  function spawn(i) { inspect=false; gun=i; lastGun=i===0?1:0; slot=-1; wheelAt=-Infinity; }
  function select(i) { if (i!==gun) lastGun=gun; slot = gun = i; }
  function press(source, action, state) {
    if (state) {
      if (held.has(source)) return;
      const seated=mode && mode!=="board";
      let request=0;
      if (mode && (source==="KeyF" || source===2 || action==="melee" && String(source).startsWith("touch"))) request=1;
      else if (seated && /^Digit[1-4]$/.test(source)) request=+source[5]+2;
      else if (seated && source==="KeyC" && mode==="heli") action="crouch";
      else if (seated && (source==="KeyC" || source==="Tab" || source===8 || action==="ability")) request=2;
      else if (seated && source===13) action="reload";
      if (request) { vehicle=request; action="seat"; }
      if (!action) return;
      if (action==="crouch" && mode==="rover" && String(source).startsWith("touch")) action="sprint";
      held.set(source, action); down[action] = (down[action] || 0) + 1;
      if (down[action] > 1) return;
      if (toggleMask & bits[action]) toggled ^= bits[action];
      else taps |= bits[action] || 0;
      if (action === "primary" || action === "secondary") select(+(action === "secondary"));
      else if (action === "inspect") inspect=true;
      else if (action === "ping") element.dispatchEvent(new Event("squadping"));
      else if (action === "swap") select(lastGun);
      else if (action === "knife") select(2);
      else if (action === "grenade") taps |= bits.frag;
      else if (action.startsWith("streak")) streak = +action[6] - 1;
      else if (["scoreboard", "chat", "teamChat", "pause", "talk", "ability", "utility", "mute", "deafen", "radio", "quick", "help"].includes(action)) onAction?.(action, true);
    } else {
      action = held.get(source);
      if (!action) return;
      held.delete(source);
      if (!--down[action] && (action === "scoreboard" || action === "talk")) onAction?.(action, false);
    }
  }
  function clear() {
    for (const source of held.keys()) press(source, null, false);
    fingers.clear(); stick = drag = undefined;
    if (ring) ring.hidden = true;
    vehicle=0; inspect=false;
    dx = dy = tx = tz = taps = mask = toggled = 0; slot = streak = -1;
  }
  function configure(next) {
    settings = { ...settings, ...next };
    toggleMask = (settings.holdAds === false ? bits.ads : 0) | (settings.holdCrouch === false ? bits.crouch : 0);
    toggled &= toggleMask;
    const custom = cleanKeys(settings.keys);
    keys = { ...bindings, ...custom };
    reverse = Object.create(null);
    reverse.Mouse1 = "ping"; // An explicit mouse rebind still wins.
    for (const code in extra) if (keys[extra[code]] === bindings[extra[code]]) reverse[code] = extra[code];
    for (const action in keys) reverse[keys[action]] = action;
    for (const action in custom) reverse[keys[action]] = action;
    if (root) root.style.setProperty("--bz-unit", (settings.touchScale || 1) + "px");
  }
  function keyboard(e) {
    const isDown = e.type === "keydown", action = reverse[e.code];
    if (!action && !held.has(e.code) && !(mode && e.code==="KeyF")) return;
    if (isDown && (e.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.metaKey || e.altKey)) return;
    e.preventDefault();
    if (e.repeat || blurred) return;
    if (isDown) active("kbm", true);
    press(e.code, action, isDown);
  }
  listen(win, "keydown", keyboard); listen(win, "keyup", keyboard);
  listen(win, "blur", () => { blurred = true; clear(); });
  listen(win, "focus", () => { blurred = false; });
  listen(doc, "visibilitychange", () => { if (doc.hidden) clear(); });
  // The first moves after a lock, and rare driver glitches, carry a huge jump.
  let lockedAt = 0;
  listen(doc, "pointerlockchange", () => {
    if (!locked()) { clear(); return; } lockedAt = performance.now();
    // In full screen, Ctrl+W and its kin stay in the game: crouching must not close the tab.
    if (doc.fullscreenElement) win.navigator.keyboard?.lock?.(["KeyW", "KeyT", "KeyN", "Tab"]).catch(() => {});
  });
  listen(element, "contextmenu", e => e.preventDefault());
  listen(element, "mousedown", e => {
    if (e.sourceCapabilities?.firesTouchEvents) return;
    if (e.button === 1) e.preventDefault();
    active("kbm", true); press("Mouse" + e.button, reverse["Mouse" + e.button], true);
  });
  listen(win, "mouseup", e => press("Mouse" + e.button, null, false));
  listen(doc, "mousemove", e => {
    if (!locked() || performance.now() - lockedAt < 70 || Math.abs(e.movementX) + Math.abs(e.movementY) > 600) return;
    if (Math.abs(e.movementX) + Math.abs(e.movementY) > 1) active("kbm");
    dx -= e.movementX; dy -= e.movementY;
  });
  listen(element, "wheel", e => {
    if (!e.deltaY) return;
    e.preventDefault(); active("kbm", true);
    const now=performance.now(); if (now-wheelAt<75) return; wheelAt=now;
    select((gun+(e.deltaY>0?1:2))%3);
  });
  async function lock() {
    if (disposed || locked() || !element.requestPointerLock) return locked();
    try { await element.requestPointerLock({ unadjustedMovement: true }); }
    catch { try { if (!disposed) await element.requestPointerLock(); } catch { return false; } }
    if (disposed && locked()) doc.exitPointerLock();
    return locked();
  }
  function unlock() { clear(); if (locked()) doc.exitPointerLock(); }

  // Pointer capture keeps each finger assigned even when it crosses another control.
  function touchUI() {
    root = doc.createElement("div"); root.className = "bz-touch"; root.hidden = device !== "touch";
    root.innerHTML = `<style>
.bz-touch{position:absolute;inset:0;pointer-events:none;user-select:none;--u:min(var(--bz-unit,1px),.31vh,.29vw);--r:env(safe-area-inset-right,0px);--b:env(safe-area-inset-bottom,0px)}
.bz-touch button,.bz-touch i,.bz-touch b{position:absolute;box-sizing:border-box;border-radius:50%;border:1px solid #fff8;background:#10192080;color:white}
.bz-touch button[data-action]{display:grid;place-items:center;text-align:center;pointer-events:auto;touch-action:none;width:calc(54*var(--u));aspect-ratio:1;font:calc(16*var(--u))/1 "Block Zero",Impact,sans-serif;letter-spacing:.05em;padding:.12em 0 0;border:1.5px solid #ffffff66;background:radial-gradient(circle at 50% 35%,#2a383fb8,#0c1418b8);text-shadow:0 1px 2px #000}
.bz-touch button[data-action=ping]{width:calc(46*var(--u));color:#6fffd4;border-color:currentColor;clip-path:polygon(0 14%,14% 0,100% 0,100% 86%,86% 100%,0 100%);border-radius:0}
.bz-touch button[data-action=fire]{width:calc(72*var(--u));font-size:calc(20*var(--u));border-color:#ffb84acc;background:radial-gradient(circle at 50% 35%,#a5601fc0,#4a2207c0)}
.bz-touch button[data-action]:active,.bz-touch b{background:#ed9942aa}
[data-live=paused] .bz-touch,.bz-touch:has(~.hud :is(.results,.death,.final-kill):not([hidden])),.hud:has(:is(.results,.death,.final-kill):not([hidden]))~.bz-touch{display:none}
.bz-touch:is([data-ride=rover],[data-ride=heli]) button:is([data-action=fire],[data-action=ads],[data-action=frag],[data-action=utility],[data-action=swap],[data-action=reload]){display:none}
.bz-touch[data-ride]:not([data-ride=""]) button[data-action=melee]{color:#4fe9da;border-color:currentColor}
.bz-touch i{width:calc(100*var(--u));height:calc(100*var(--u));translate:-50% -50%}
.bz-touch b{inset:29%}
</style><i hidden><b></b></i>`;
    ring = root.querySelector("i"); nub = root.querySelector("b");
    const layout = [[84,84],[158,19],[16,139],[16,76],[89,16],[16,13],[158,153],[89,184],[166,85],[16,202],[220,151],[231,89]];
    let i = 0;
    for (const action in touchNames) {
      const b = doc.createElement("button"), [x,y] = layout[i++];
      b.type = "button"; b.dataset.action = action; b.textContent = touchNames[action];
      b.style.cssText = `right:calc(var(--r) + ${x}*var(--u));bottom:calc(var(--b) + ${y}*var(--u))`;
      root.append(b);
    }
    element.parentElement.append(root);
    listen(root, "pointerdown", touchStart);
  }
  function touchStart(e) {
    if (e.pointerType !== "touch") return;
    e.preventDefault(); active("touch", true);
    const id = e.pointerId, x = e.clientX, y = e.clientY, action = e.target.dataset?.action;
    e.target.setPointerCapture?.(id);
    fingers.set(id, { x, y, t: e.timeStamp });
    if (action) {
      press("touch" + id, action, true);
      if (action === "fire" && drag == null) drag = id;
    }
    else {
      const rect = element.getBoundingClientRect();
      if (x < rect.left + rect.width / 2 && stick == null) {
        stick = id; ring.hidden = false;
        const box = root.getBoundingClientRect();
        ring.style.left = x - box.left + "px"; ring.style.top = y - box.top + "px"; nub.style.transform = "";
      } else if (drag == null) drag = id;
    }
  }
  if (element.parentElement && doc.createElement) {
    touchUI();
    const old = element.style.touchAction; element.style.touchAction = "none";
    off.push(() => { element.style.touchAction = old; root.remove(); });
    listen(element, "pointerdown", touchStart);
    listen(win, "pointermove", e => {
      const f = fingers.get(e.pointerId); if (!f) return;
      const x = e.clientX - f.x, y = e.clientY - f.y, length = Math.hypot(x, y);
      if (e.pointerId === stick) {
        const radius = 50 * (settings.touchScale || 1), d = Math.max(radius, length);
        tx = x / d; tz = -y / d; nub.style.transform = `translate(${tx * radius * .74}px,${-tz * radius * .74}px)`;
      } else if (e.pointerId === drag) {
        const gain = 1.45 + Math.min(1.6, length / Math.max(1, e.timeStamp - f.t));
        dx -= x * gain; dy -= y * gain;
        f.x = e.clientX; f.y = e.clientY; f.t = e.timeStamp;
      }
    });
    function release(e) {
      if (!fingers.delete(e.pointerId)) return;
      if (stick === e.pointerId) { stick = undefined; tx = tz = 0; ring.hidden = true; }
      if (drag === e.pointerId) drag = undefined;
      press("touch" + e.pointerId, null, false);
    }
    for (const type of ["pointerup","pointercancel","lostpointercapture"]) listen(win, type, release);
  }
  configure(settings);
  function sample(dt, view = empty) {
    context(view.vehicle,view.seat);
    if (slot<0 && view.slot>=0 && view.slot<=2 && view.slot!==gun) {
      lastGun=gun; gun=view.slot;
    }
    let pads;
    try { if (!blurred && !doc.hidden) pads = win.navigator?.getGamepads?.(); } catch {}
    let next;
    for (let i = 0; i < pads?.length; i++) {
      const candidate = pads[i];
      if (!candidate || candidate.connected === false) continue;
      next ??= candidate;
      if (candidate.index === pad?.index) { next = candidate; break; }
    }
    if (next?.id !== padId) { padId = next?.id; family = padFamily(padId); }
    pad = next;
    let current = 0;
    for (let i = 0; i < padActions.length; i++) {
      const b = pad?.buttons[i], bit = 1 << i;
      if (b?.pressed || b?.value > .45) current |= bit;
      if ((mask ^ current) & bit) {
        if (current & bit) active("gamepad", true);
        press(i, padActions[i], !!(current & bit));
      }
    }
    mask = current;
    const a = pad?.axes, lx = a?.[0] || 0, ly = a?.[1] || 0, rx = a?.[2] || 0, ry = a?.[3] || 0;
    const l = Math.hypot(lx, ly), r = Math.hypot(rx, ry), move = deadzone(l, settings.deadzone), look = curve(deadzone(r, settings.deadzone));
    if (move > .09 || look > .025) active("gamepad");
    const x = (down.right || 0) - (down.left || 0) + tx + lx * move / (l || 1);
    const z = (down.forward || 0) - (down.back || 0) + tz - ly * move / (l || 1);
    const len = Math.max(1, Math.hypot(x,z));
    const scale = (down.walk ? .42 : 1) / len; cmd.moveX = x * scale; cmd.moveZ = z * scale;
    const aim = (view.scoped ? .47 : 1) * (1 - (view.ads || 0) * (1 - (settings.adsMouse ?? .72)));
    const mouse = (device === "touch" ? .0022 : .0013) * (device === "touch" ? settings.touchSens??1 : settings.mouse ?? 1);
    const speed = dt * 4 * (settings.padSens ?? 1) * look / (r || 1);
    cmd.look[0] = (dx * mouse - rx * speed) * aim;
    cmd.look[1] = (dy * mouse - ry * speed * .78) * aim * (settings.invertY ? -1 : 1);
    if (device === "gamepad" && settings.assist !== false && (move || look)) {
      const weight = assist(view.target, dt);
      if (weight) { cmd.look[0] += weight * view.target.yaw; cmd.look[1] += weight * view.target.pitch; }
    }
    cmd.buttons = taps | toggled;
    for (const action in bits) if (down[action] && !(toggleMask & bits[action])) cmd.buttons |= bits[action];
    if (mode==="heli") cmd.buttons=(cmd.buttons&~bits.crouch)|(down.crouch?bits.crouch:0);
    if (view.seat!==0 && (settings.autoSprint ?? (device === "touch")) && cmd.moveZ > .65) cmd.buttons |= bits.sprint;
    if (!blurred && !doc.hidden && device === "touch" && settings.autoFire && view.target && Math.hypot(view.target.yaw, view.target.pitch) < .025) cmd.buttons |= bits.fire;
    cmd.vehicle=vehicle; vehicle=0;
    // A local, one-frame request. Gameplay always takes priority.
    cmd.inspect = inspect; inspect=false;
    cmd.slot = slot; cmd.streak = streak;
    dx = dy = taps = 0; slot = streak = -1;
    return cmd;
  }
  function label(action) {
    if (device === "touch") return { kind: "touch", text: touchNames[action] ?? action };
    if (device === "gamepad") {
      const i = padActions.indexOf(action === "primary" || action === "secondary" ? "swap" : action), text = padNames[family][i] ?? (i >= 12 ? ["Up","Down","Left","Right"][i-12] : action);
      return { kind: "pad", text, icon: family + "-" + (i >= 12 ? "dpad-" : "") + text.toLowerCase() };
    }
    const key = keys[action] ?? action;
    return { kind: "key", text: ({ Mouse0: "LMB", Mouse1: "MMB", Mouse2: "RMB" })[key] ?? key.replace(/^(Key|Digit)/,"").replace(/^(Shift|Control|Alt)(Left|Right)$/, "$1") };
  }
  function rumble(strong, weak, ms) {
    try { pad?.vibrationActuator?.playEffect("dual-rumble", { strongMagnitude: strong, weakMagnitude: weak, duration: ms })?.catch(() => {}); } catch {}
  }
  return { get device() { return device; }, get locked() { return locked(); }, sample, spawn, lock, unlock, use(i) { streak = i; }, label, rumble, configure, clear,
    dispose() { disposed = true; unlock(); for (const fn of off.splice(0)) fn(); } };
}

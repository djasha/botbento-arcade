const bits = { fire: 1, ads: 2, jump: 4, sprint: 8, crouch: 16, reload: 32, frag: 64, melee: 128 };
export const bindings = Object.freeze({
  forward: "KeyW", back: "KeyS", left: "KeyA", right: "KeyD", sprint: "ShiftLeft", jump: "Space",
  crouch: "ControlLeft", reload: "KeyR", melee: "KeyF", frag: "KeyG", fire: "Mouse0", ads: "Mouse2",
  primary: "Digit1", secondary: "Digit2", knife:"Digit3", grenade:"Digit4", streak1: "Digit5", streak2: "Digit6", streak3: "Digit7",
  inspect: "KeyI", ping: "KeyZ", walk: "AltLeft", ability: "KeyE", utility: "KeyX", swap: "KeyQ", scoreboard: "Tab", pause: "Escape", chat: "KeyT", teamChat: "KeyY", talk: "KeyV", radio:"KeyC", mute:"KeyM", deafen:"KeyN", quick:"KeyB", help:"F1",
});
export function cleanKeys(keys,legacy=false) {
  const result = {};
  for (const action of Object.keys(bindings)) {
    const code = keys?.[action];
    if (typeof code === "string" && /^[a-zA-Z0-9_-]{1,32}$/.test(code)) result[action] = code;
  }
  // Preserve the implicit defaults of existing custom keyboard layouts.
  if (legacy && Object.keys(result).length)
    return {streak1:"Digit6",streak2:"Digit7",streak3:"Digit5",...result};
  return result;
}
// Shared by the settings editor, profile and worker. [default, min, max, step].
export const padRanges = {
  padSens:[5,1,20,1], padSensY:[.8,.3,1.5,.05], padAds:[.72,.2,1.5,.01],
  padTurnBoost:[.45,0,1,.05], deadzone:[.12,.02,.45,.01], deadzoneRight:[.1,.02,.45,.01],
};
export const padChoices = {
  padLayout:["default","tactical","bumperJumper","stickAndMove"],
  padCurve:["dynamic","standard","linear"], assistMode:["dynamic","precision","off"],
  padGlyphs:["auto","xbox","ps","switch"],
};
export function controllerSettings(s={}) {
  const result = { vibration:typeof s.vibration==="boolean" ? s.vibration : true };
  for (const [k,[base,min,max]] of Object.entries(padRanges))
    result[k]=Number.isFinite(s[k]) ? Math.max(min,Math.min(max,s[k])) : base;
  for (const [k,values] of Object.entries(padChoices)) result[k]=values.includes(s[k])?s[k]:values[0];
  if (s.assist===false && !padChoices.assistMode.includes(s.assistMode)) result.assistMode="off";
  result.assist=result.assistMode!=="off";
  return result;
}
export const deadzone = (radius, dz = .12) => Math.min(1, Math.max(0, (radius - dz) / (1 - dz)));
const smooth = t => t*t*(3-2*t);
export function curve(value, type="dynamic") {
  const x=Math.abs(value);
  // Blend two eased shoulders into a nearly straight mid section.
  const y=type==="linear"?x:type==="standard"?x**1.8:
    .76*x - .075*Math.sin(2*Math.PI*x) + .24*x**5;
  return Math.sign(value)*y;
}
function bubble(target) {
  if (!target || !(target.distance >= 0 && target.distance < 65)) return 0;
  const cone=Math.min(.09,.025+.48/(target.distance+1));
  return smooth(Math.max(0,1-Math.hypot(target.yaw,target.pitch)/cone)) || 0;
}
export const assist = (target,dt) => bubble(target)*(1-Math.exp(-4*dt));
const baseLayout=["jump","crouch","reload","swap","ping","frag","ads","fire","scoreboard","pause","sprint","melee","ping","quick","utility","streak"];
function swapButtons(a,b) {
  const layout=baseLayout.slice();
  [layout[a],layout[b]]=[layout[b],layout[a]];
  return layout;
}
const layouts={default:baseLayout,tactical:swapButtons(1,11),bumperJumper:swapButtons(0,4),stickAndMove:swapButtons(0,11)};
const spectatorButtons={3:"camera",6:"watchPrev",7:"watchNext"};
const padNames={
  xbox:["A","B","X","Y","LB","RB","LT","RT","View","≡","LS","RS"],
  ps:["✕","○","□","△","L1","R1","L2","R2","Share","OPTIONS","L3","R3"],
  switch:["B","A","Y","X","L","R","ZL","ZR","−","+","LS","RS"],
  pad:["1","2","3","4","L1","R1","L2","R2","Select","Start","L3","R3"],
};
export function padFamily(id) {
  if (/054c|sony|playstation|dualsense|dualshock/i.test(id)) return "ps";
  if (/switch|nintendo|057e|joy-con/i.test(id)) return "switch";
  if (/xbox|xinput|045e/i.test(id)) return "xbox";
  if (/pro controller/i.test(id)) return "switch";
  return /wireless controller/i.test(id) ? "ps" : "pad";
}
const padIndex={select:0,back:1,interact:2,supply:2,cut:0,seat:5,drift:0,turbo:10,accelerate:7,reverse:6,ascend:7,descend:6,
  ping:12,inspect:14,streak1:15,streak2:15,streak3:15,primary:3,secondary:3,grenade:5,bumper:4,rightStick:11};
export function padLabel(action, settings, detected="pad") {
  const family=Object.hasOwn(padNames,settings.padGlyphs)?settings.padGlyphs:detected;
  // The directional pad as a whole, for legends. No layout moves it.
  if (action==="dpad") return {kind:"pad",text:"✚",icon:family+"-dpad",face:null,family};
  const names=padNames[family], layout=layouts[settings.padLayout]??baseLayout;
  const i=action==="tactical"?layout.indexOf("ping"):padIndex[action]??layout.indexOf(action);
  const text=action==="ability"?names[4]+"+"+names[5]:action==="talk"?names[8]+"+"+names[4]:
    names[i]??["↑","↓","←","→"][i-12]??action;
  const icon=family==="ps"&&i<4&&i>=0?["cross","circle","square","triangle"][i]:text.toLowerCase();
  return {kind:"pad",text,icon:family+"-"+icon,face:i>=0&&i<4?i:null,family};
}
// The same small badge is used in the HUD, layout guide and menu legend.
export function badge(node,label) {
  node.textContent=label.text;
  node.dataset.glyph=label.family??label.kind;
  if (label.face!=null) node.dataset.face=label.face;
  else delete node.dataset.face;
}
const extra = { ControlLeft: "crouch", ControlRight: "crouch", Enter: "chat", NumpadEnter: "chat", ShiftRight: "sprint" };
const touchNames = { fire: "Fire", ads: "Aim", jump: "Jump", crouch: "Slide", reload: "Load", swap: "Swap", frag: "Throw", melee: "Melee", utility: "Cycle", ability: "Skill", talk: "Mic", ping: "Ping" };
const empty = {};
/** Takes the shiver out of a resting or slowly led stick. Quick moves and strong deflections pass untouched. */
export function steadyStick() {
  let x=0, y=0, live=false;
  return {
    reset() { x=y=0; live=false; },
    step(rx,ry,dt,rest) {
      const d=Math.hypot(rx-x,ry-y), r=Math.hypot(rx,ry);
      // At rest there is nothing to smooth: the first push out of the dead zone counts at once.
      if (!live || r>.5 || d>.07) { x=rx; y=ry; live=r>rest*.8; }
      else {
        const k=1-Math.exp(-dt*(6+600*d));
        x+=(rx-x)*k; y+=(ry-y)*k;
        if (r<rest*.8 && d<.02) live=false;
      }
      this.x=x; this.y=y;
    },
    x:0, y:0,
  };
}
// How long the aim leans towards a close target after the sights come up, and how much of the way it goes.
export const SNAP={seconds:.14, share:.55, cone:.085};
const pressed=(p,i)=>p?.buttons?.[i]?.pressed || p?.buttons?.[i]?.value>.45;
export function readPad(nav,previous) {
  try {
    const pads=nav?.getGamepads?.();
    let next;
    for (let i=0;i<pads?.length;i++) {
      const p=pads[i];
      if (!p || p.connected===false) continue;
      if (p.buttons?.some(b=>b?.pressed||b?.value>.45) || p.axes?.some(a=>Math.abs(a)>.25)) return p;
      if (!next || p.index===previous?.index) next=p;
    }
    return next;
  } catch { /* Embedded pages can disable gamepad access. */ }
}
export function createInput({ element, settings = {}, initialDevice, initialFamily, onDevice, onAction }) {
  const doc = element.ownerDocument ?? globalThis.document, win = doc.defaultView ?? globalThis.window;
  const off = [], held = new Map(), down = Object.create(null), fingers = new Map();
  const cmd = { moveX: 0, moveZ: 0, look: [0, 0], buttons: 0, slot: -1, streak: -1 };
  const fallback=win.matchMedia?.("(pointer: coarse)").matches?"touch":"kbm";
  let device=initialDevice??fallback, since=-Infinity;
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
  let padId, pad, family = initialFamily??"pad", mask = 0, stick, drag, root, ring, nub, blurred = false, disposed = false;
  const locked = () => doc.pointerLockElement === element;
  let captureDenied = false, practicedDrag = false;
  const dragAim = () => captureDenied || !element.requestPointerLock;
  function listen(node, type, fn) {
    node.addEventListener(type, fn, { passive: false });
    off.push(() => node.removeEventListener(type, fn));
  }
  function active(next, decisive=false, detected=family) {
    if (device===next && family===detected) return;
    family=detected;
    const now = performance.now();
    if (!decisive && now - since < 250) return;
    since = now; device = next;
    if (root) root.hidden = next !== "touch";
    onDevice?.(next);
  }
  let inspect=false, lastGun=1, wheelAt=-Infinity;
  /** A new life. Nothing pressed, latched or queued in the last one may act in this one. */
  function spawn(i) { inspect=false; toggled=taps=vehicle=0; streak=-1; gun=i; lastGun=i===0?1:0; slot=-1; wheelAt=-Infinity; }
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
    fingers.clear(); stick = drag = aimDrag = undefined;
    if (ring) ring.hidden = true;
    vehicle=0; inspect=false; resetPad(); blocked=0;
    dx = dy = tx = tz = taps = mask = toggled = 0; slot = streak = -1;
  }
  function configure(next) {
    const merged={...settings,...next};
    if (merged.padCurve==null) merged.keys=cleanKeys(merged.keys,true);
    if (next.assistMode==null && typeof next.assist==="boolean") merged.assistMode=next.assist?"dynamic":"off";
    settings={...merged,...controllerSettings(merged)};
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
  let lockedAt = 0, aimDrag;
  listen(doc, "pointerlockchange", () => {
    if (!locked()) { clear(); return; } lockedAt = performance.now();
    // In full screen, Ctrl+W and its kin stay in the game: crouching must not close the tab.
    if (doc.fullscreenElement) win.navigator.keyboard?.lock?.(["KeyW", "KeyT", "KeyN", "Tab"]).catch(() => {});
  });
  listen(element, "contextmenu", e => e.preventDefault());
  listen(element, "mousedown", e => {
    if (e.sourceCapabilities?.firesTouchEvents) return;
    if (e.button === 1) e.preventDefault();
    active("kbm", true);
    // The click that puts the chat drawer away must not also fire a weapon.
    if (e.button === 0 && doc.activeElement?.closest?.(".talk")) return;
    // The click that gives the canvas mouse aim must not also fire a weapon.
    if (e.button === 0 && !locked() && !dragAim()) return;
    if (e.button === 2 && dragAim() && !locked() && !blurred) aimDrag = { x: e.clientX, y: e.clientY };
    press("Mouse" + e.button, reverse["Mouse" + e.button], true);
  });
  listen(win, "mouseup", e => {
    if (e.button === 2) aimDrag = undefined;
    press("Mouse" + e.button, null, false);
  });
  // With capture unavailable, only an ordinary right-button drag over the canvas moves the view.
  listen(element, "mousemove", e => {
    if (!aimDrag || locked() || blurred) return;
    if (!(e.buttons & 2)) { aimDrag = undefined; return; }
    // Embedded Chromium can report zero movement even while the cursor travels.
    const x = e.clientX - aimDrag.x, y = e.clientY - aimDrag.y;
    aimDrag.x = e.clientX; aimDrag.y = e.clientY;
    const distance = Math.abs(x) + Math.abs(y);
    if (!(distance > 0 && distance <= 600)) return;
    practicedDrag = true;
    dx -= x; dy -= y;
  });
  listen(doc, "mousemove", e => {
    if (!locked() || performance.now() - lockedAt < 70 || Math.abs(e.movementX) + Math.abs(e.movementY) > 600) return;
    if (Math.abs(e.movementX) + Math.abs(e.movementY) > 1) active("kbm",true);
    dx -= e.movementX; dy -= e.movementY;
  });
  listen(element, "wheel", e => {
    if (!e.deltaY) return;
    e.preventDefault(); active("kbm", true);
    const now=performance.now(); if (now-wheelAt<75) return; wheelAt=now;
    select((gun+(e.deltaY>0?1:2))%3);
  });
  let rawMouse = true;
  async function lock() {
    if (disposed || locked() || dragAim()) return locked();
    // Loading a map can outlast the browser's activation from Play. Wait for a canvas click.
    if (!lockedAt && win.navigator?.userActivation?.isActive === false) return false;
    try {
      if (rawMouse) {
        try { await element.requestPointerLock({ unadjustedMovement: true }); }
        catch (error) {
          if (disposed || error?.name === "NotAllowedError" || error?.name === "SecurityError") throw error;
          rawMouse = false;
          await element.requestPointerLock();
        }
      } else await element.requestPointerLock();
    } catch {
      captureDenied = true;
      return false;
    }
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
  const steady=steadyStick();
  let snap=0, aiming=false, glideX=0, glideZ=0, gliding=false, reopen=0;
  let rim=0, pending=-1, pendingAge=0, chordHeld=false, leftAge=0, nextStreak=0, blocked=0;
  function resetPad() {
    rim=pendingAge=leftAge=0; pending=-1; chordHeld=false;
    steady.reset(); snap=reopen=0; aiming=gliding=false;
  }
  function buttons(dt,view) {
    let current=0;
    for (let i=0;i<16;i++) if (pressed(pad,i)) current|=1<<i;
    // While the chat drawer has the focus the buttons are its own: nothing fires, and
    // the button that closes it acts in the match only after it is let go.
    if (doc.activeElement?.closest?.(".talk")) blocked|=current;
    blocked&=current; current&=~blocked;
    const before=mask, edges=current&~before;
    mask=current;
    if (edges) active("gamepad",true);
    const layout=layouts[settings.padLayout], seated=mode && mode!=="board";
    // Give either bumper a short chord window. A tap released inside the
    // window still fires immediately, and a chord consumes both singles.
    const modifier=current&256, bumpers=current&48;
    if (!bumpers) chordHeld=false;
    if (view.watching) pending=-1;
    else if (!seated && !modifier && !chordHeld && bumpers===48 && ((edges&48)===48 || pending>=0)) {
      pending=-1; chordHeld=true;
      onAction?.("ability",true);
    } else if (pending>=0) {
      pendingAge+=dt;
      if (!(current&(1<<pending)) || pendingAge>=.065) {
        press(pending,layout[pending],true);
        pending=-1;
      }
    }
    for (let i=0;i<16;i++) {
      const bit=1<<i;
      if (!((current^before)&bit)) continue;
      if (!(current&bit)) {
        if (i===14 && leftAge>=0 && !view.watching) onAction?.("utility",true);
        press(i,null,false); continue;
      }
      let action=layout[i];
      if (view.watching) {
        if (spectatorButtons[i]) onAction?.(spectatorButtons[i],true);
        if (!["quick","pause","scoreboard","jump","crouch","sprint"].includes(action)) continue;
        press(i,action,true);
        if (!mask) return;
        continue;
      }
      if (i===4 || i===5) {
        if (chordHeld) continue;
        if (modifier && i===4) action="talk";
        else if (seated && i===5) action="ability";
        else if (!seated && !modifier) { pending=i; pendingAge=0; continue; }
      }
      if (i===14) { leftAge=0; continue; }
      if (i===15) {
        for (let j=0;j<3;j++) {
          const index=(nextStreak+j)%3;
          if (view.banked?.[index]) { streak=index; nextStreak=(index+1)%3; break; }
        }
        continue;
      }
      // View keeps the original voice and direct first-streak shortcuts.
      if (modifier && i===12) action="streak1";
      if (i===2 && !mode && view.canOpen) { onAction?.("supply",true); continue; }
      // The button that cut the chute opens it again, whatever else the layout has on it.
      if (i===0 && (view.chute || reopen>0 || mode==="rover")) { if (view.chute) reopen=2.5; action="jump"; }
      if (view.seat===0 && (i===6 || i===7)) continue;
      press(i,action,true);
      if (!mask) return; // Opening a menu cleared gameplay during this edge.
    }
    if (!view.watching && (current&16384) && leftAge>=0 && (leftAge+=dt)>=.45-1e-9) { inspect=true; leftAge=-1; }
  }
  // Suppress a menu's closing press until released. Do not discard a
  // different button pressed on the first frame back in the match.
  function suppressHeld() {
    clear();
    const p=readPad(win.navigator,pad);
    for (let i=0;i<16;i++) if (pressed(p,i)) blocked|=1<<i;
  }
  configure(settings);
  function sample(dt, view = empty) {
    context(view.vehicle,view.seat);
    if (slot<0 && view.slot>=0 && view.slot<=2 && view.slot!==gun) {
      lastGun=gun; gun=view.slot;
    }
    const next=!blurred && !doc.hidden ? readPad(win.navigator,pad) : null;
    if (next?.id!==padId) {
      if (pad) {
        for (let i=0;i<16;i++) press(i,null,false);
        mask=0; toggled=0; resetPad();
      }
      padId=next?.id; family=padFamily(padId);
      if (device==="gamepad") {
        if (!next) active(fallback,true);
        else onDevice?.(device);
      }
    }
    pad=next;
    const a=pad?.axes; let lx=a?.[0]||0, ly=a?.[1]||0;
    steady.step(a?.[2]||0,a?.[3]||0,dt,settings.deadzoneRight);
    const rx=steady.x, ry=steady.y;
    reopen=Math.max(0,reopen-dt);
    // Under the canopy the body leans into a turn instead of jerking with the thumb.
    if (view.chute && pad) {
      const k=gliding?1-Math.exp(-9*dt):1;
      glideX+=(lx-glideX)*k; glideZ+=(ly-glideZ)*k; gliding=true;
      lx=glideX; ly=glideZ;
    } else gliding=false;
    const l=Math.hypot(lx,ly), r=Math.hypot(rx,ry);
    const move=deadzone(l,settings.deadzone), look=curve(deadzone(r,settings.deadzoneRight),settings.padCurve);
    if (move>.05 || r>settings.deadzoneRight+.025) active("gamepad",move>.25 || r>.35);
    buttons(dt,view);
    const x=(down.right||0)-(down.left||0)+tx+lx*move/(l||1);
    const z=(down.forward||0)-(down.back||0)+tz-ly*move/(l||1);
    const scale=(down.walk ? .42 : 1)/Math.max(1,Math.hypot(x,z));
    cmd.moveX=x*scale; cmd.moveZ=z*scale;
    const scope=view.scoped ? .47 : 1, ads=view.ads||0;
    const mouse=(device==="touch" ? .0022*(settings.touchSens??1) : .0013*(settings.mouse??1))*scope*(1-ads*(1-(settings.adsMouse??.72)));
    // Integrate time, not frames. Ease out of the rim spatially to avoid
    // snapping between speeds when a worn stick hovers around the threshold.
    rim=r>.88?Math.min(1,rim+dt/.18):0;
    const boost=1+settings.padTurnBoost*smooth(rim)*smooth(deadzone(r,.88));
    const target=device==="gamepad" && (move||look) && settings.assistMode!=="off"?view.target:null;
    const strength=bubble(target);
    const friction=1-strength*(settings.assistMode==="precision" ? .45 : .38);
    const speed=dt*(.8*settings.padSens)*look*boost*friction*scope*(1-ads*(1-settings.padAds))/(r||1);
    cmd.look[0]=dx*mouse-rx*speed;
    cmd.look[1]=(dy*mouse-ry*speed*settings.padSensY)*(settings.invertY?-1:1);
    if (strength) {
      // Follow a fraction of relative lateral motion. Cap assistance on
      // close passes, and let the player break away with a full deflection.
      const gain=strength*Math.min(1,4*Math.max(move,look))*(1-smooth(deadzone(r,.7)));
      const weight=gain*(1-Math.exp(-4*dt));
      cmd.look[0]+=weight*target.yaw+gain*dt*Math.max(-.32,Math.min(.32,(target.rate||0)*.24));
      cmd.look[1]+=weight*target.pitch;
    }
    // Raising the sights next to somebody eases them the rest of the way, once, for 140 ms. Pushing the
    // stick away ends it, so everything after that is the player's own tracking.
    const sights=device==="gamepad" && !!(down.ads || toggled&bits.ads) && view.seat!==0;
    if (sights && !aiming) snap=SNAP.seconds;
    aiming=sights;
    if (snap>0) {
      const t=view.target, off=t?Math.hypot(t.yaw,t.pitch):Infinity;
      if (!sights || settings.assistMode==="off" || r>.8) snap=0;
      else if (off<SNAP.cone && t.distance>=0 && t.distance<60) {
        const now=smooth(snap/SNAP.seconds), share=SNAP.share*(settings.assistMode==="precision"?.6:1);
        const k=1-Math.exp(-dt/SNAP.seconds*2.6*share*now);
        cmd.look[0]+=t.yaw*k; cmd.look[1]+=t.pitch*k;
      }
      snap=Math.max(0,snap-dt);
    }
    cmd.buttons = taps | toggled;
    for (const action in bits) if (down[action] && !(toggleMask & bits[action])) cmd.buttons |= bits[action];
    if (mode==="heli") cmd.buttons=(cmd.buttons&~bits.crouch)|(down.crouch?bits.crouch:0);
    if (device==="gamepad" && view.seat===0) {
      const gas=(pad?.buttons?.[7]?.value||Number(!!pressed(pad,7)))-(pad?.buttons?.[6]?.value||Number(!!pressed(pad,6)));
      cmd.buttons&=~(bits.ads|bits.fire);
      if (mode==="rover") cmd.moveZ=Math.abs(gas)>.04?gas:0;
      if (mode==="heli") cmd.buttons|=gas>.1?bits.jump:gas<-.1?bits.crouch:0;
    }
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
    if (device === "touch") return { kind: "touch", text: touchNames[action] ?? ({supply:"TAP",interact:"Board",cut:"Jump",quick:"Tap"})[action] ?? action };
    if (device==="gamepad") return padLabel(action,settings,family);
    const mapped={interact:"KeyF",supply:"KeyE",cut:keys.jump,seat:"Tab",drift:keys.jump,turbo:keys.sprint,
      ascend:keys.jump,descend:keys.crouch,accelerate:keys.forward,reverse:keys.back};
    const key = mapped[action] ?? keys[action] ?? action;
    return { kind: "key", text: ({ Mouse0: "LMB", Mouse1: "MMB", Mouse2: "RMB" })[key] ?? key.replace(/^(Key|Digit)/,"").replace(/^(Shift|Control|Alt)(Left|Right)$/, "$1") };
  }
  function rumble(strong, weak, ms) {
    if (!settings.vibration || device!=="gamepad") return;
    try { pad?.vibrationActuator?.playEffect("dual-rumble", { strongMagnitude: strong, weakMagnitude: weak, duration: ms })?.catch(() => {}); } catch {}
  }
  return { get device() { return device; }, get family() { return family; }, suppressHeld, active, get locked() { return locked(); }, get dragAim() { return dragAim(); }, get showAimHint() { return !practicedDrag && !locked(); }, sample, spawn, lock, unlock, use(i) { streak = i; }, label, rumble, configure, clear,
    dispose() { disposed = true; unlock(); for (const fn of off.splice(0)) fn(); } };
}

// Each open surface owns its repeat clock. Prime with the current buttons
// so a press that opened a dialog never also confirms it.
export function menuPad(onKey,onDevice,onStick) {
  let held=null, repeat=0, last=0, pad;
  function poll(t=performance.now(), nav=globalThis.navigator) {
    const dt=Math.min(.08,(t-last)/1000); last=t;
    const previous=pad;
    pad=!globalThis.document?.hidden && readPad(nav,previous);
    if (!pad) {
      if (previous) onDevice?.(null);
      held=""; return;
    }
    const a=pad.axes??empty, down=i=>pressed(pad,i);
    const key=down(1)?"Escape":down(0)?"Enter":down(2)?"Quick":down(3)?"Rules":
      down(4)?"Prev":down(5)?"Next":down(6)?"InnerPrev":down(7)?"InnerNext":down(9)?"Start":
      down(12)||a[1]<-.55?"ArrowUp":down(13)||a[1]>.55?"ArrowDown":
      down(14)||a[0]<-.55?"ArrowLeft":down(15)||a[0]>.55?"ArrowRight":"";
    const x=a[2]||0,y=a[3]||0,r=Math.hypot(x,y);
    if (key || r>.18) onDevice?.(padFamily(pad.id),pad);
    if (onStick && r>.18) {
      const scale=deadzone(r,.18)*dt/r;
      onStick(x*scale,y*scale);
    }
    const trigger=held!==null && key && (held!==key || key.startsWith("Arrow") && t>=repeat);
    if (held!==key || trigger) repeat=held===null?Infinity:t+(key===held?100:350);
    held=key;
    if (trigger) onKey(key);
  }
  poll.reset=()=>{held=null;last=0;};
  return poll;
}

export function navigate(root,key,back,active=root.activeElement??globalThis.document.activeElement) {
  const pop=active?.closest?.(".bz-options");
  if (key==="Escape") {
    if (pop) { pop.hidePopover(); pop.previousElementSibling.focus(); }
    else back();
    return;
  }
  const scope=pop??root;
  const list=[...scope.querySelectorAll("button,input,select,summary,a")].filter(n=>
    !n.disabled && !n.closest("[hidden],[inert]") && (!n.getClientRects || n.getClientRects().length));
  if (!list.length) return;
  if (!list.includes(active)) return list[0].focus();
  const horizontal=key==="ArrowLeft" || key==="ArrowRight";
  const dir=key==="ArrowLeft" || key==="ArrowUp"?-1:1;
  if ((horizontal || key==="Enter") && active.tagName==="SELECT") {
    const choices=[...active.options].filter(n=>!n.disabled && !n.hidden);
    if (!choices.length) return;
    active.value=choices[(choices.indexOf(active.selectedOptions[0])+dir+choices.length)%choices.length].value;
    active.dispatchEvent(new Event("change",{bubbles:true})); return;
  }
  if (key==="Enter") return active.click();
  if (!key.startsWith("Arrow")) return;
  if (horizontal && (active.type==="range" || active.type==="number")) {
    if (dir<0) active.stepDown(); else active.stepUp();
    active.dispatchEvent(new Event("input",{bubbles:true}));
    active.dispatchEvent(new Event("change",{bubbles:true})); return;
  }
  // Prefer a neighbour in the same row/column, even when another
  // panel has a smaller control whose centre is closer.
  const here=active.getBoundingClientRect();
  let best=Infinity,target;
  for (const o of list) {
    const r=o.getBoundingClientRect();
    const dx=r.left-here.left+(r.width-here.width)/2, dy=r.top-here.top+(r.height-here.height)/2;
    const along=(horizontal?dx:dy)*dir, across=Math.abs(horizontal?dy:dx);
    const band=horizontal?(r.height+here.height)/2:(r.width+here.width)/2;
    const score=along+across*.7+(across>=band?500+across:0);
    if (along>3 && score<best) { target=o; best=score; }
  }
  (target||list[(list.indexOf(active)+dir+list.length)%list.length]).focus();
}

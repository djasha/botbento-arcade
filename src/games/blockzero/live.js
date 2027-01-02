import { accountAction } from "../../account.js";
import { serverIntent } from "../../invite.js";
import * as wire from "../../../worker/fps-protocol.js";
import { soundOcclusion } from "./sfx-bank.js";
import { presenceMessage } from "./privacy.js";
// The live shooter: lobby, matches against bots or people, respawns, pause and
// results. The Arcade shell gives it the stage and calls frame() while it runs.
import { matchTools } from "./match-tools.js";
import { BREAK_SECONDS, nextMatch, inSpawn, isBattle } from "./rules.js";
import { TICK, MODES, createMatch, eyeOf, wrap } from "./sim.js";
import { toRemote, fromRemote } from "./profile.js";
import { createMedals } from "./medals.js";
import { ACHIEVEMENT_XP, ACHIEVEMENTS, createTally, earned } from "./awards.js";
import { rankOf, cleanLoadout } from "./weapons.js";
import { slotTag } from "./loadouts.js";
import { createInput, bindings, menuPad } from "./input.js";
import { createLobby } from "./lobby.js";
import { createParty } from "./party.js";
import { createHud } from "./hud.js";
import { createFeed, hitAngle, recap } from "./feed.js";
import { createPreview, portraitCache } from "./preview.js";
import { LOOKS } from "./operators.js";
import { createCoach } from "./coach.js";
import { maps, hasMap } from "./maps/registry.js";
import { fileUrl, canStream, gunModel, assets } from "./assets.js";
import { scheduleStagedWork } from "./transitions.js";
import { arcadeService } from "../../online.js";

const clamp = (v, a, b) => v < a ? a : v > b ? b : v, REST = { moveX: 0, moveZ: 0, buttons: 0 };

// Rooms issued by the directory. Everything else is a code between friends.
const managedCode = /^bz_[a-z]+_[a-f0-9]{32}$/;

/** #fps=CODE&map=testsite&mode=tdm opens the lobby with that room filled in. */
export function inviteOf(hash) {
  const q = new URLSearchParams(String(hash).replace(/^#/, "")), room = q.get("fps"); if (!/^[a-zA-Z0-9_-]{1,64}$/.test(room ?? "")) return null;
  return { queue: "online", invited: true, room, map: hasMap(q.get("map")) ? q.get("map") : "testsite", mode: wire.FPS_MODES.includes(q.get("mode")) ? q.get("mode") : "tdm" };
}

// The match uses zero-based team indices, except for BR's one-based squads.
// Ask for the host's actual seat even if the requested side was full.
export function launchOrder(session, {map, mode, team, rules}) {
  const assigned = session.match.byId(session.id)?.team;
  const plan = {map, mode, ...rules};
  if (isBattle(mode)) return {...plan, squad:assigned, squadSize:session.match.squadSize ?? rules?.squadSize};
  if (mode !== "ffa") plan.team = assigned === 0 || assigned === 1 ? assigned + 1 : team || 1;
  return plan;
}

/** The break between two matches. A room says how much of it is left, so everybody in it
 * counts down together, also after a dropped line or a hidden tab. Between two frames,
 * and while the line is down, the time runs on here. Small corrections are eased in, so
 * the bar never jumps. Matches without a room, and rooms that do not say, use `settled`. */
export function breakClock(end, left, settled, dt) {
  let rest = BREAK_SECONDS - settled;
  if (Number.isFinite(left)) {
    const told = clamp(left, 0, BREAK_SECONDS), here = end.left == null ? told : end.left - dt, off = told - here;
    rest = end.left = left === end.told || end.left == null ? here : Math.abs(off) > .25 ? told : Math.min(end.left, here + off * .2);
    end.told = left;
  }
  rest = clamp(rest, 0, BREAK_SECONDS);
  end.next = Math.ceil(rest); end.progress = rest / BREAK_SECONDS;
}

// BR squad numbers can exceed the HELLO packet's two legal sides. Carry
// seating hints on the upgrade, leaving tickets and resume packets intact.
export function dropSocket({squad, partySize}, Socket = globalThis.WebSocket) {
  return class extends Socket {
    constructor(address, protocols) {
      const url = new URL(address);
      if (squad) url.searchParams.set("squad", squad);
      else url.searchParams.set("partySize", partySize);
      super(url.href, protocols);
    }
  };
}

/**
 * host: { root, canvas, stage, profile, sound, theatre(), useMap(id), ranked(), leave() }
 * Returns { open, close, frame, pause, active, playing, setNetClient, ... }.
 */
export function createLive(host) {
  const { root, canvas, profile, sound, stage } = host, data = profile.data;
  const portraits = portraitCache();
  let medals, tools, browser, currentPreview, directoryJoin, applying = false, utility = 0;
  let state = "off", match = null, net = null, input = null, hud = null, feed = null, lobby = null, preview = null, tally = null, end = null, theatre = null, demo = null;
  // What the line said about its last attempt, while it is trying.
  let reconnectInfo = null;
  let acc = 0, held = REST, latch = 0, vehicle=0, leaving=0, slot = -1, streak = -1, fade = 0, beat = 0, settled = 0, tilt = 0;
  const look = { yaw: 0, pitch: 0 }, command = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, slot: -1, streak: -1 }, commands = {}, target = { yaw: 0, pitch: 0, distance: 0 }, hint = { ads: 0, scoped: false, target: null, slot: 0 }, extra = {}, outbox = []; let listening = false, invited = false, last = {}, coach = null;
  // Every cut between lobby, match and respawn opens out of the dark. Only a flashbang may turn the picture white.
  const veil = document.createElement("div"); veil.className = "bz-veil"; veil.hidden = true; veil.setAttribute("aria-hidden","true"); root.append(veil);
  function lift(from, ms) {
    for (const a of veil.getAnimations?.() ?? []) a.cancel();
    veil.hidden = !veil.animate || settings().motion === false || Boolean(host.reducedMotion);
    if (!veil.hidden) veil.animate([{ opacity: from }, { opacity: 0 }], { duration: ms, easing: "ease-out" }).onfinish = () => { veil.hidden = true; };
  }
  // Keep the display estimate separate from transient GPU/CPU stalls.
  const recent = new Float32Array(320);
  let refresh = 1 / 60, samples = 0, elapsed = 0;
  const me = () => match?.byId(theatre.viewer), settings = () => data.settings, coarse = () => matchMedia("(pointer: coarse)").matches;

  // Labels follow the active device; before a match they come from the bindings.
  const pretty = code => ({ Mouse0: "LMB", Mouse1: "MMB", Mouse2: "RMB" })[code] ?? code.replace(/^(Key|Digit)/, "").replace(/^(Shift|Control|Alt)(Left|Right)$/, "$1");
  const label = action => input ? input.label(action) : { kind: "key", text: pretty(settings().keys[action] ?? bindings[action] ?? action) };

  let presenceRoom, syncState, syncUser, syncedAt, sentAchievements = "";
  const validAchievements = new Set(ACHIEVEMENTS.map(a => a.id));
  function publishAchievements(force = false) {
    const user = host.account;
    if (!user?.embedded || !user?.isSignedIn?.() || net?.observer || (net?.spectate && !match?.br)) return;
    const handle = user.current?.()?.handle || "";
    const ids = [...new Set([...earned(data.stats), ...(data.achievements ?? [])])].filter(id => validAchievements.has(id)).slice(0, 48);
    const key = handle + ":" + ids.join(",");
    if (!force && key === sentAchievements) return;
    sentAchievements = key;
    user.sendHostMessage?.({ type: "botbento.arcade.achievements.v1", gameId: "blockzero", ids });
  }
  function presence(next,room) {
    const account=host.account;
    if (!account?.embedded || !syncUser || account.current()?.handle!==syncUser || syncState!=="Synced") return;
    const message=presenceMessage(next,settings(),room);
    if (message) account.publishPresence?.(message);
  }
  function cloudState(sync,user) {
    if (syncUser!==user?.handle) { syncedAt=null; presenceRoom=null; sentAchievements=""; }
    syncState=sync; syncUser=user?.handle;
    if (user && sync==="Synced") syncedAt=Date.now();
    lobby?.update({user,sync,syncedAt});
    if (user) publishAchievements();
    if (state==="lobby") presence("lobby");
    else if (state==="match") presence("playing",presenceRoom);
  }
  // The match a dropped line may go back to. Anything else the player starts forgets it.
  let lastMatch = null;
  const LOST = "The connection to the match was lost.";
  // What the room has to hear again. The pass of the directory is asked for anew on every join.
  const REJOIN = ["managed", "team", "squad", "rules", "maxPlayers", "ticket", "voiceMode", "presenceRoom", "url", "spectate", "playerName"];
  function forget() { lastMatch = null; lobby?.update({ reconnect: false }); }
  const browse = options => servers(options).catch(error => { console.warn(error); rallying = false; if (state === "lobby") lobby?.update({ status: "Couldn’t open multiplayer. Try Servers again." }); });
  async function account(action, signal) {
    const user=host.account;
    if (action==="connect" && !user?.embedded) {
      let unavailable=false;
      await accountAction(user,action,()=>{unavailable=true;},undefined,signal);
      return !unavailable;
    }
    if (action==="chat" || action==="connect") return accountAction(user,action,status=>lobby.update({status}));
    if (action==="disconnect") { presence("idle"); user?.signOut(); lobby.update({user:null,syncedAt:null}); }
    if (action==="sync") {
      await servers({background:true}).catch(() => {});
      if (!browser) return lobby.update({status:"Cloud sync unavailable in this build."});
      await browser.sync.now();
      lobby.update({status:syncState==="Synced"?"Cloud synced":syncState});
    }
  }
  // Squad -----------------------------------------------------------------
  // Friends with the same room code meet in the lobby. The host's Play takes them along.
  // browsing: the lobby makes room for the server browser. missed: what the player should read once back.
  let rallying = false, pendingDrop = null, browsing = false, missed = "";
  const party = createParty({
    url: () => arcadeService(location.origin, import.meta.env?.VITE_ARCADE_SERVICE),
    self: () => ({ name: data.name, look: Number(data.look) || 0, gun: data.loadout.primary, build: data.loadout.builds[data.loadout.primary], camo: data.loadout.camos[data.loadout.primary] || "factory" }),
    onChange: squad => { lobby?.update({ party: squad }); browser?.squad?.(squad); },
    onState: squadLink => { lobby?.update({ squadLink }); browser?.squad?.(party.squad, squadLink); },
    onLaunch: order => follow(order),
  });
  /** The host has opened the match. Whoever is ready, or just waits on the home screen, goes too. */
  function follow({ room, map, mode, difficulty, squadSize, squad, team = 0 }) {
    if (state !== "lobby" || !lobby) return;
    const host = party.squad?.members.find(m => m.host)?.name ?? "Your squad";
    // The lobby is closed behind the server browser, which cannot show its messages.
    const away = !lobby.screen;
    if (!party.ready && lobby.screen !== "home") {
      pendingDrop = squad ? { room, map, mode, squad } : null;
      const note = host + " started the match. Go to Play to join.";
      lobby.update({ status: note, invited: true, room, map, mode, team });
      if (away) { missed = note; browser?.tell(host + " started the match. Go back to the lobby to join."); }
      return;
    }
    if (away) browser?.hide();
    lobby.update({ status: "Joining " + host + "…" });
    enterRoom({ mode, map, room, team, squad, rules: { difficulty, ...(isBattle(mode) && { squadSize }) } });
  }
  /** Joins by code. The directory has to admit people to its own rooms. */
  function enterRoom(opts, rally = false) {
    forget();
    if (pendingDrop && pendingDrop.room === opts.room && pendingDrop.map === opts.map && pendingDrop.mode === opts.mode)
      opts.squad ??= pendingDrop.squad;
    pendingDrop = null;
    if (!managedCode.test(opts.room)) return connect({ ...opts, rally });
    return browse({ room: opts.room, team: opts.team, squad: opts.squad, rally });
  }
  /** Keeps a directory room as the squad's meeting point for the next lobby, unless strangers can walk in. */
  function regroup(room, map, mode, invited = false) { lobby?.update({ queue: "online", room, map, mode, invited }); }

  // Lobby -----------------------------------------------------------------
  const list = maps().map(({preview: file, ...m}) => ({...m, file, preview: null}));
  function mountLobby() {
    if (lobby) return;
    let pendingHero;
    function reveal() {
      if (!pendingHero || state!=="lobby") return;
      // Solo browsing can use the cover. Never defer a loadout, operator or squad.
      if (pendingHero.cover && settings().graphics==="auto" && (!currentPreview || (currentPreview.hero && !currentPreview.squad?.length))) return;
      const initial=pendingHero;
      pendingHero=null;
      initial.showHero().then(ready=>{
        if (!ready || state!=="lobby" || initial!==host.theatre()) return;
        backdrop();
        preview.show(currentPreview);
        painted().then(()=>{if (state==="lobby") host.preload?.();});
      });
    }
    lobby = createLobby(root, { profile: data, portable: !canStream(), maps: list, looks: LOOKS, label, on: {
      play: start, resume, voice, account, reconnect() { if (lastMatch && state === "lobby") void connect(lastMatch); }, dismiss: forget, retry: () => party.retry(), stick:(x,y)=>preview?.stick(x,y),
      device:(next,family)=>input?.active(next,true,family), frame:value=>preview?.frame(value), fullscreen:host.fullscreen, async ranked() {
        if (state !== "lobby") return;
        forget();
        state = "loading"; lobby.load({map:"testsite",mode:"tdm"});
        try { await host.useMap("testsite"); }
        catch { failed("Could not load Test Site. Try again."); return; }
        if (state === "loading") { close(); host.ranked(); }
      }, quit() { finishMatch(); open("home"); },
      online: opts => { if (opts.room) return enterRoom(opts, party.leads(opts.room)); forget(); return browse(opts); }, servers: opts => { forget(); return browse(opts); },
      party: next => { if (next || !rallying && !browsing) party.sync(next); }, ready: value => party.setReady(value),
      share(action) {
        if (action==="invite") return browser?.invite(status=>lobby.update({status}));
        browser?.[action]();
        if (action === "watch") lobby.update({ status: "Spectator link copied" });
      }, preview: p => { currentPreview = p; preview?.show(p); reveal(); },
      change(_,equipment) {
        profile.change({name:data.name,loadout:data.loadout,settings:data.settings,look:data.look,presets:data.presets,slot:data.slot});
        applySettings(); party.update();
        reveal();
        if (!equipment || !match || net?.spectate) return;
        const look=Number(data.look)||0,p=me();
        if (net) net.loadout(data.loadout,look);
        else if (p && match.equip(p,data.loadout)) {theatre.outfit(p,look);theatre.refresh();}
        else if (p) p.nextLook=look;
      },
    } });
    lobby.update({user:host.account?.current?.(),embedded:!!host.account?.embedded});
    if (canStream()) painted().then(() => {
      if (!lobby) return;
      if (state === "lobby" && theatre.lobby) {
        pendingHero=theatre;
        reveal();
      }
      for (const m of list) {
        if (!m.file) continue;
        fetch(fileUrl("maps/" + m.id + "/" + m.file)).then(r => r.ok ? r.blob() : null).then(blob => {
          if (!blob || !lobby) return;
          m.preview = URL.createObjectURL(blob);
          lobby.previewReady(m);
        }, () => {});
      }
    });
  }
  let preset;
  function applySettings() {
    const s = settings();
    net?.voice?.setOpenMic(s.openMic); net?.voice?.setChannel(s.voiceChannel==="all"?1:0);
    sound?.configure(s); input?.configure(s); theatre?.configure(s);
    const framed=root.dataset.screenSize!==s.screenSize, changed=framed || preset!==s.graphics;
    if (framed) root.dataset.screenSize=s.screenSize;
    preset=s.graphics;
    // limit() may have resized the new layout already. Once is enough: every pass is allocated again.
    if (!stage.limit?.(s.scale,s.graphics) && changed) stage.resize();
  }
  /** The scenery behind the menus is a real bot match seen from fixed cameras. */
  function backdrop() {
    theatre = host.theatre();
    if (theatre.lobby && !theatre.post) return;
    preview?.dispose(); preview = createPreview({ theatre, portraits, pack: assets(), canvas, motion: settings().motion });
    if (theatre.lobby) { demo = null; return; }
    demo = createMatch({ world: theatre.world, mode: "tdm", seed: 1 + Math.floor(Math.random() * 1e6), size: 12, player: { bot: true } }); theatre.attach(demo, -1);
  }
  function open(screen = "home") {
    if (state !== "lobby" && state !== "paused") lift(1,420);
    host.playing?.(false); mountLobby(); if (state !== "paused") { match = null; backdrop(); }
    state = "lobby"; acc = 0; root.dataset.live = "lobby"; hud?.show(false); applySettings(); lobby.open(screen); if (demo) sound?.ambience(true);
    if (screen==="home") { presenceRoom=null; presence("lobby"); }
    if (screen==="home" && canStream() && host.account && !browser) void servers({background:true}).catch(()=>{});
    if (screen === "home" && !invited) {
      const q = new URLSearchParams(location.hash.slice(1)), room = q.get("watch") || q.get("fps");
      const asked = inviteOf(location.hash);
      if (managedCode.test(room)) { invited = true; if (asked && !q.get("watch")) regroup(room, asked.map, asked.mode, true); void browse({ room, watch: !!q.get("watch") }); }
      else if (asked) { invited = true; lobby.update(asked); }
      else {
        const intent = serverIntent(location.hash);
        if (intent) {
          invited = true;
          void browse(intent);
        }
      }
    }
  }
  function close() { rallying = false; lastMatch = reconnectInfo = null; party.sync(null); hud?.clearBanners(); presence("idle"); host.playing?.(false);browser?.hide(); lobby?.close(); preview?.dispose(); preview = null; dropInput(); hud?.show(false); net?.close?.(); net = null; match = demo = null; state = "off"; delete root.dataset.live; sound?.ambience(false); if (theatre?.world) sound?.setEnvironment?.(theatre.world.id); }
  function dropInput() {
    sound?.engine?.(); boosting=false; vehicle=0; tools?.dispose(); tools=null;
    if (input) {
      lobby.useDevice(input.device,input.family);
      input.dispose(); input=null;
    }
  }

  // Match -------------------------------------------------------------------
  const painted = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  /** Back to a whole lobby, also after a rematch or a room that did not open: its stage, preview and music, and no half-open session. */
  function failed(status) { net?.close?.(); net = null; dropInput(); state = "off"; open("home"); lobby.update({ status }); }
  const looks = players => { const out = {}; for (const p of players) out[p.id] = p.id === 0 ? Number(data.look) || 0 : wire.botLook(p.id); return out; };
  async function start({ mode = "tdm", map = "testsite", difficulty = "standard", rules, swapSides=false } = {}) {
    if (state === "loading") return; forget(); last = { mode, map, difficulty, rules, swapSides }; state = "loading"; lobby.load({ map, mode }); hud?.clear(); sound?.resume(); await painted();
    try {
      if (hasMap(map)) await host.useMap(map);
      await Promise.all([data.loadout.primary, data.loadout.secondary].map(id => canStream() ? gunModel(id).catch(() => {}) : null));
    } catch (error) { console.warn(error); failed("This map could not be loaded. Try again."); return; }
    if (state !== "loading") return;
    theatre = host.theatre(); const loadout = cleanLoadout(data.loadout);
    const next = createMatch({ world: theatre.world, mode, seed: Math.floor(Math.random() * 2 ** 31), difficulty, rules, swapSides, player: { name: data.name, loadout } }); await warm(next, 0); if (state === "loading") begin(next, 0);
  }
  /** Shaders and textures of a match are prepared behind the loading screen in frame-budgeted slices so the first frame never hitches. */
  async function warm(next, id, prepared = false) {
    const p = next.byId(id), first = () => { theatre.attach(next, id, []); theatre.render(1 / 60, { alpha: 1, look: { yaw: p?.yaw ?? 0, pitch: 0 }, mode: "play" }); };
    demo = null;
    if (prepared) {
      first(); stage.draw();
      if (state === "loading") await painted();
      return;
    }
    await scheduleStagedWork([
      { label: "attach", run: first },
      { label: "shaders", run: () => theatre.warm() },
      { label: "draw", run: () => { if (state === "loading") { first(); stage.draw(); } } },
    ], { budgetMs: 6 });
    if (state === "loading") await painted();
  }
  function pace(dt) {
    // At the fastest rate there is to hold, nothing is left to find out.
    if (state !== "match" || dt < .003 || dt >= .1 || refresh <= 1 / 120) return;
    recent[samples++] = dt;
    elapsed += dt;
    if (elapsed < 2.5 && samples < recent.length) return;
    // The stage already eases render scale twice per window. Feed it the
    // fastest sustained rate, never a lone outlier or a loading frame.
    // A typed array without a comparator sorts in place.
    recent.fill(Infinity, samples);
    recent.sort();
    const fastest = Math.max(1 / 120, recent[Math.floor(samples * .1)]);
    if (fastest < refresh) { refresh = fastest; stage.pace?.(refresh); }
    elapsed = samples = 0;
  }
  function begin(next, id, quiet = false) {
    elapsed = samples = 0; stage.pace?.(refresh);
    hud?.show(false); match = next; demo = null; end = null; coach = data.stats.matches ? null : createCoach(); extra.killer = null; settled = 0; preview?.dispose(); preview = null; theatre.attach(match, id, net ? [] : looks(match.list)); const p = me(); look.yaw = p?.yaw ?? 0; look.pitch = 0; acc = 0; latch = 0; slot = streak = -1; tally = net?.spectate ? null : createTally(id,data,achievement=>hud.event({type:"unlock",achievement}));
    medals=tally && createMedals((name,points)=>hud.event({type:"medal",name,points}));
    hud ??= createHud(root, { label, touch: coarse(), on: { cue:kind=>sound?.ui(kind), again, pick, leave: leaveResults, pause: () => pause(), quick:()=>action("quick",true), say, typing: value => { if (value) input?.clear(); net?.link?.setTyping?.(value); }, streak: i => input?.use(i) } }); feed?.dispose(); feed = createFeed({ theatre, hud, settings: settings(), manifest: theatre.world.manifest });
    hud.round();
    dropInput();
    // Editing a key binding on a phone should not hide the touch buttons
    // on deployment. A controller launch still carries its layout straight in.
    const initialDevice=lobby.device==="kbm" ? undefined : lobby.device;
    input=createInput({element:canvas, settings:settings(), initialDevice, initialFamily:lobby.family,
      onDevice:k=>{hud.device(k); host.device?.(k);}, onAction:action});
    input.suppressHeld();
    if (p) input.spawn(p.knife?2:p.gun);
    tools=matchTools({hud,match,input,me,net,data,account:()=>({user:host.account?.current?.(),sync:syncState}),looks:LOOKS,active:()=>state==="match" && !end,
      reset(){held=REST;latch=0;slot=streak=-1;},
      save(patch){profile.change(patch);applySettings();},
      apply(loadout,look=Number(data.look)||0) {
        const p=me(); if (!p || net?.spectate) return;
        profile.change({loadout,look,presets:data.presets,slot:data.slot});
        if (canStream()) for (const id of [loadout.primary,loadout.secondary]) gunModel(id).catch(()=>{});
        const immediate=p.alive && (inSpawn(p,match.time-p.spawned) || match.fieldTime(p));
        if (net) net.loadout(loadout,look);
        else if (match.equip(p,loadout)) {theatre.outfit?.(p,look);theatre.refresh();}
        else p.nextLook=look;
        hud.said({name:data.presets[data.slot].name,text:immediate?"Loadout ready":"Equipped on next spawn"});
      },
      gear(i){utility=i;hud.said({name:"Gear",text:["Fragmentation","Flashbang","Smoke"][i]});},
      send(text){if(net) say(text,match.rules.teams);else hud.said({name:"Radio",text});},
      call:()=>browser?.call()});
    lobby.close(); hud.show(true); hud.device(input.device); root.dataset.live = "match"; state = "match"; fade = 0; lift(1,460); applySettings(); sound?.setPaused?.(false); sound?.ambience(false); sound?.resume(); host.playing?.(!net?.spectate); if (input.device === "kbm" && !quiet) input.lock();
  }
  function action(name, down) {
    if (state !== "match" && name !== "pause" && !(name === "talk" && !down)) return;
    if (state==="match" && !end && tools?.action(name,down)) return;
    if (name==="supply" && down) {
      root.dispatchEvent(new Event("opensupply"));
    } else if (name === "utility" && down) {
      utility = (utility + 1) % 3;
      hud.said({ name: "Gear", text: ["Fragmentation", "Flashbang", "Smoke"][utility] + " · " + label("frag").text });
    } else if (name === "ability" && down) {
      if (!net?.link?.useAbility?.()) hud.said({ name: "Operator", text: "Abilities are available in server browser matches." });
    } else if (name === "scoreboard") hud.event({ type: "scoreboard", down });
    else if (name === "chat" || name === "teamChat") {
      if (down && net && state === "match") hud.type(true, name === "teamChat");
    }
    else if (name === "talk") { if (!net?.voice || !net.voice.enabled) { if (down && net) hud.said({ name: "Voice", text: net.voice ? "Turn on voice chat in the pause menu first." : "Voice chat is not available here.", side: "#ffb84a" }); } else net.voice.setPushToTalk(down); }
    else if (name === "pause" && down) { if (state === "paused") resume(); else pause(); }
  }
  function pause(auto = false) {
    if (state !== "match") return; if (end) { if (!auto) leaveResults(); return; }
    lobby.useDevice(input.device,input.family);
    host.playing?.(false); sound?.setPaused?.(true); state = "paused"; root.dataset.live = "paused"; input.unlock(); hud.show(false); theatre.hands.scene.visible = false; preview?.dispose(); preview = createPreview({ theatre, portraits, pack: assets(), canvas, motion: settings().motion }); lobby.update({ voice: voiceState(), share: !!net?.managed, calls: window.parent !== window }); lobby.open("pause");
  }
  // Chat and voice ------------------------------------------------------------
  const colour = e => e === me() ? "#ffb84a" : match.rules.teams && e?.team === me()?.team ? "#4fe9da" : "#ff6f5c";
  function say(words, team) { net?.link?.sendChat(words, team ? 1 : 0); }
  function heard(m) { if(m.channel===1 && /^(Enemy Spotted|Need Backup|Push|Fall Back|Hold|Roger)$/.test(m.text)) tools?.ping(match?.byId(m.senderId)); hud?.said({ name: m.senderName, text: m.text, team: m.channel === 1, side: colour(match?.byId(m.senderId)) }); }
  const voiceState = () => { const v = net?.voice?.state; return v ? v.pending ? "Starting…" : v.error || (v.enabled ? "On · hold " + label("talk").text + " to talk" : "Off") : null; };
  /** Asks for the microphone only when the player turns voice on. */
  function voice() { const v = net?.voice; if (!v) return; v.enableVoice(!v.enabled).finally(() => { if (lobby && state === "paused") lobby.update({ voice: voiceState() }); }); }
  function voiceLine() { const v = net?.voice; if (!v?.enabled) return null; const who = [...v.speakers.keys()].map(i => match.byId(i)?.name).filter(Boolean); return v.state.speaking ? "You are talking" : who.length ? who.join(", ") + (who.length > 1 ? " are" : " is") + " talking" : "Hold " + label("talk").text + " to talk"; }
  function resume() {
    if (state !== "paused" && state !== "respawn") return; lobby.close(); preview?.dispose(); preview = null; const p = me(); if (p) p.waiting = false;
    host.playing?.(!net?.spectate && !end && net?.status!=="reconnecting"); sound?.setPaused?.(false); state = "match"; root.dataset.live = "match"; hud.show(true); hud.device(input.device); input.suppressHeld(); acc = 0; if (input.device === "kbm") input.lock();
  }
  function respawnScreen() {
    const p = me(); if (!p || p.alive || match.br || state !== "match") return; p.waiting = !net; state = "respawn"; root.dataset.live = "paused"; input.unlock(); hud.show(false); preview?.dispose(); preview = createPreview({ theatre, portraits, pack: assets(), canvas, motion: settings().motion }); lobby.open("respawn");
  }
  // Unlocks are announced over the lobby. What the match itself still had to say is not.
  function finishMatch() { hud?.clearBanners(); if (match && tally && !end && !net) award(false); dropInput(); net?.close(); net = null; state = "off"; host.playing?.(false); }
  function award(win) {
    const before=rankOf(data.xp).rank, base=Math.round((me()?.score??0)+(win?500:150));
    const unlocked=profile.award({stats:tally.stats,xp:base,win,bonus:ACHIEVEMENT_XP});
    const rank=rankOf(data.xp).rank, xp=base+unlocked.length*ACHIEVEMENT_XP; tally = null; profile.save?.(); profile.sync?.();
    publishAchievements(unlocked.length > 0);
    for (const achievement of unlocked) hud.event({type:"unlock",achievement});
    if (rank>before) hud.event({type:"rankup",rank,xp});
    return { xp, unlocked };
  }
  function pick(next) {
    if (!end?.editable) return;
    end.plan=next;
    net?.link.nextMatch(next,false);
  }
  function again() {
    if (!end?.editable || state!=="match") return;
    const {map,mode,difficulty,swap,squadSize}=end.plan;
    if (net) return net.link.nextMatch(end.plan,true);
    hud.show(false); dropInput();
    const rules={...last.rules,difficulty};
    if (squadSize) rules.squadSize=squadSize;
    else {
      delete rules.squadSize;
      if (rules.botCount>23) rules.botCount="auto";
    }
    void start({mode,map,difficulty,rules,swapSides:!!last.swapSides!==!!swap});
  }
  async function nextRound() {
    const waiting=state==="paused", session=net, next=session.match;
    if (!["match","paused","respawn","loading"].includes(state)) return;
    state="loading"; dropInput(); hud.show(false);
    const map=next.world.id, mode=next.directoryMode??next.mode;
    lobby.load({map,mode,online:true});
    try {
      await host.useMap(map);
      if (net!==session || session.match!==next) return;
      theatre=host.theatre();
      // A room that moved on is rejoined where it is now.
      if (lastMatch) { Object.assign(lastMatch,{map,mode}); if (lastMatch.presenceRoom) lastMatch.presenceRoom={...lastMatch.presenceRoom,map,mode}; }
      if (session.managed) {
        browser?.rotated(map,mode);
        if (presenceRoom) { presenceRoom={...presenceRoom,map,mode}; presence("playing",presenceRoom); }
      }
      begin(next,session.id,waiting);
      if (waiting) pause();
    } catch { if (net===session) dropped(); }
  }
  function dropped() { if (!net) return; net.close(); net = null; hud?.clearBanners(); dropInput(); host.playing?.(false); state = "off"; const offer = lastMatch; open("home"); lastMatch = offer; lobby.update({ status: LOST, reconnect: Boolean(offer) }); }
  function leaveResults() { if (settled < 1.2) return; dropInput(); net?.close?.(); net = null; host.playing?.(false); state = "off"; open("home"); }

  // Events -------------------------------------------------------------------
  let boosting=false;
  const resultsPad=menuPad(key=>{ if (settled>=1.2) hud.resultsKey(key); },
    family=>input?.active(family?"gamepad":coarse()?"touch":"kbm",true,family??input.family));
  const context = {}, tickEvents=[], air={rain:false,shelter:0};
  /** What the ear stands in. Rain is heard exactly where the theatre draws it: wet cities, above low, with motion on.
      A bridge or an awning outside any room takes the edge off it too. */
  function breathe(dt) {
    const {ear,world}=theatre;
    air.rain=!!theatre.weather;
    const roofed=air.rain && !ear.indoor && world.collision.ceiling(ear.x,ear.y,ear.z,.3)<14;
    const cover=ear.indoor?1:roofed?.5:0;
    air.shelter+=(cover-air.shelter)*Math.min(1,dt*6);
    if (air.shelter<.01) air.shelter=0;
    return air;
  }
  const occlusion = soundOcclusion();
  function hear(e, id) {
    if (!sound || data.settings.master === 0 || data.settings.sfx === 0) return;
    const p = e.id != null ? match.byId(e.id) : null; let n = e;
    if (e.x === undefined && e.ox === undefined && p) n = { ...e, x: p.x, y: p.y + .9, z: p.z };
    context.localId = id; context.player = p; context.list = match.list; context.indoor = theatre.ear.indoor > .3;
    context.occlusion = e.id === id ? 0 : occlusion(n, theatre.ear, theatre.world.collision);
    sound?.event(n, context);
  }
  function process(events) {
    if (net) for (const e of events) match.credit?.(e);
    const id = theatre.viewer, more = theatre.react(events); if (listening) for (const e of events) if (e.id === id && outbox.length < 256) outbox.push(e);
    for (const e of events) {
      hear(e, theatre.pov); tally?.event(e);
      if (e.type==="resurgenceDisabled") e.survived=!!me()?.alive;
      if (medals && (e.type==="kill" || e.type==="squadWipe" || e.type==="resurgenceDisabled"))
        medals(e,id,me()?.team,match.time);
      if (e.type === "ability" && e.id === id) hud.said({ name: "Operator", text: e.name });
      if (e.type === "flash") {
        const ear = theatre.ear, d = Math.hypot(e.x-ear.x, e.y-ear.y, e.z-ear.z);
        if (d < 18 && theatre.world.collision.clear(ear.x, ear.y, ear.z, e.x,e.y,e.z)) fade = Math.max(fade, 3.7 - d*.17);
      }
      if (e.type==="supplyClaimed" && e.id===id) input?.rumble(.5,.95,175);
      if (e.type==="hit" && e.id===id && e.zone==="head" && !e.dead) input?.rumble(.23,.94,85);
      if (e.type === "hit") { if (e.target === id && e.id !== id && e.how !== "fall") hud.event({ type: "damage", id: e.id, x: e.fx, z: e.fz, angle: hitAngle(e, theatre.ear), damage: e.damage }); if (e.target === id) input?.rumble(.6, .4, 90); hud.event(e); }
      else if (["friendly"].includes(e.type)) { if (e.id === id) hud.event(e); }
      else if (e.type === "kill") { if (e.target === id) extra.killer = recap(e,match.byId(e.id),me()); hud.event(e); if (e.id === id && !e.self) e.head?input?.rumble(.45,1,145):input?.rumble(.3,.7,120); }
      else if (e.type === "spawn" && e.id === id) { const p = me(); input?.spawn(p.knife?2:p.gun); latch=vehicle=0; slot=streak=-1; leaving=0; if(p.nextLook!=null){theatre.outfit(p,p.nextLook); p.nextLook=null;} look.yaw = p.yaw; look.pitch = 0; fade = 0; if (veil.hidden) lift(.8,280); extra.killer = null; if (state === "respawn") resume(); }
      else if (e.type === "end") { resultsPad.reset(); host.playing?.(false); tools?.dispose();tools=null; settled = 0; const win = match.rules.teams ? e.winner === me()?.team : e.winner === id; end = { plan:nextMatch(match.world.id,match.directoryMode??match.mode,last.rules?.difficulty??last.difficulty??"standard",match.squadSize),
          editable:!net,managed:!!net?.managed,short:!!net && !net.maxPlayers,small:net?.maxPlayers<40,large:net?.maxPlayers>24,maxPlayers:net?.maxPlayers,
          winner: match.rules.teams ? e.winner : win ? me()?.team : e.winner, next:BREAK_SECONDS, progress:1, unlocked: [] }; if (tally) Object.assign(end, award(win)); hud.event(e); input?.unlock(); }
      // An empty parked car is scrap, not a takedown: its owner is not named, so the radio stays quiet.
      else hud.event(e.type==="explode" && e.crewed===false ? {...e,owner:null} : e);
      if (e.type === "fire" && e.id === id) input?.rumble(.12, e.rays.length > 1 ? .8 : .3, 50);
      if (["explode", "orbital"].includes(e.type) && Math.hypot(e.x - theatre.ear.x, e.z - theatre.ear.z) < 12) input?.rumble(1, .6, 220);
    }
    for (const e of more) sound?.event(e, { localId: id });
  }
  /** The enemy closest to the crosshair that is really in view, for aim assist. */
  function assistTarget(p) {
    let best = null, low = .16; const ex = theatre.ear;
    for (const e of match.list) {
      if (!e.alive || !match.enemies(p, e)) continue; const dx = e.x - ex.x, dz = e.z - ex.z, d = Math.hypot(dx, dz); if (d > 60 || d < .5) continue;
      const yaw = wrap(Math.atan2(-dx, -dz) - look.yaw - p.ky), pitch = Math.atan2(e.y + e.height * .68 - ex.y, d) - look.pitch - p.kp, off = Math.hypot(yaw, pitch); if (off > low || !theatre.world.collision.clear(ex.x, ex.y, ex.z, e.x, e.y + e.height * .7, e.z)) continue;
      low = off; best = target; target.yaw = yaw; target.pitch = pitch; target.distance = d;
      target.rate=(dz*(e.vx-p.vx)-dx*(e.vz-p.vz))/(d*d);
    }
    return best;
  }

  // Frame -------------------------------------------------------------------
  function sample(dt, p) {
    hint.vehicle=p.ride??match.fleet.nearby(p); hint.seat=p.ride?p.seat:-1;
    hint.canOpen=match.br && !!match.nearDrop(p);
    hint.chute=p.chute; hint.banked=p.banked;
    const turbo=p.ride?.boost && !p.seat;
    if (turbo && !boosting) input.rumble(.72,.28,160);
    boosting=turbo;
    const g = p.guns[p.gun].stats; hint.ads = p.ads; hint.scoped = g.scoped && p.ads > .6; hint.slot = slot>=0?slot:p.knife?2:p.gun; hint.target = input.device === "kbm" ? null : assistTarget(p);
    held = input.sample(dt, hint);
    vehicle=held.vehicle||vehicle;
    // Leaving is refused only above open water. Say so, instead of letting the key look broken.
    if (!p.ride) leaving=0;
    else if (held.vehicle===1) leaving=.6;
    else if (leaving>0 && (leaving-=dt)<=0) hud.event({type:"noExit"});
    if (p.ride && !p.seat) { look.yaw=p.ride.yaw; look.pitch=0; }
    look.yaw = wrap(look.yaw + held.look[0]); look.pitch = clamp(look.pitch + held.look[1], -1.5, 1.5); latch |= held.buttons; if (held.slot >= 0) slot = held.slot; if (held.streak >= 0) streak = held.streak;
  }
  function issue() {
    command.vehicle=vehicle; vehicle=0;
    command.utility = ["frag", "flash", "smoke"][utility]; command.moveX = held.moveX; command.moveZ = held.moveZ; command.yaw = look.yaw; command.pitch = look.pitch; command.buttons = held.buttons | latch; command.slot = slot; command.streak = streak; latch = 0; slot = streak = -1; return command;
  }
  /** One tick of whichever match runs. Returns its events. */
  function advance(drive) {
    if (net) {
      net.step(drive && !net.spectate ? issue() : null);

      return match.drain(tickEvents);
    }
    if (drive) commands[theatre.viewer] = issue(); else delete commands[theatre.viewer]; match.step(commands); return match.drain(tickEvents);
  }
  const aimHint = { key: "Click", text: "to aim" };
  const dragHint = { key: "Right button", text: "Drag to aim" };
  // One live frame after another fills the same object.
  const shot = { alpha: 1, look: null, mode: "play", place: null, watched: null };
  function frame(dt) {
    if (state === "off") return; theatre = host.theatre(); pace(dt); dt = Math.min(dt, .1);
    if (state === "lobby" || state === "loading") {
      if (!demo) { preview?.update(dt); return; } const still = settings().motion === false || host.reducedMotion;
      if (!still) { acc += dt; let n = 0; while (acc >= TICK && n++ < 8) { acc -= TICK; theatre.capture(); demo.step(); theatre.react(demo.drain(tickEvents)); if (demo.finished) { backdrop(); break; } } if (n > 8) acc = 0; }
      theatre.map.population(12); preview?.update(dt); theatre.render(dt, { alpha: still ? 1 : clamp(acc / TICK, 0, 1), mode: "menu", still }); return;
    }
    if (state === "paused") {
      if (net) { acc = Math.min(.2, acc + dt); while (acc >= TICK) { acc -= TICK; theatre.capture(); held = REST; process(advance(true)); } }
      preview?.update(dt); theatre.render(net ? dt : 0, { alpha: 1, look, mode: "play", active:false }); return;
    }
    const p = me(), playing = state === "match";
    if (playing && !end && input && p?.alive && !net?.spectate && !tools?.busy) {
      sample(dt,p);
      if (state!=="match") return;
      if (tools?.busy) { held=REST; latch=vehicle=0; slot=streak=-1; }
    }
    else { held=REST; latch=vehicle=0; slot=streak=-1; }
    theatre.hands.inspect(playing && !end && !net?.spectate && p,held);
    // The last moment plays out in slow motion, then the board stays up.
    if (end) {
      settled+=dt;
      const rotation=net?.link?.rotation;
      if (rotation) {
        end.editable=rotation.leader===net.id && !net.observer;
        if (!end.editable || !end.received) end.plan=rotation;
        end.received=true;
      }
      breakClock(end,net?match.left:null,settled,dt);
      if (end.editable && !net && !end.next) { again(); return; }
      resultsPad();
      if (state!=="match") return;
      latch=0;
    }
    if (!end) {
      acc += dt; let n = 0;
      while (acc >= TICK && n++ < 13) {
        acc -= TICK; theatre.capture();
        process(advance(playing)); if (end) break;
      }
      if (n > 13) acc = 0;
    }
    sound?.engine?.(playing && !end && p?.alive && p.ride);
    if (p?.alive && p.hp < 36 && playing) { if ((beat -= dt) <= 0) { beat = .55 + p.hp / 70; sound?.event({ type: "heartbeat" }); } } else beat = 0;
    let alive=0; for (const player of match.list) if (player.alive) alive++;
    theatre.map.population(alive); fade = Math.max(0, fade - dt * 2.4); if (theatre.post) theatre.post.uniforms.uFlash.value = Math.min(1, fade * fade * .55); preview?.update(dt);
    const spectating=playing && !end ? tools?.update(dt) : null;
    if (spectating?.watched) theatre.focus?.(spectating.watched);
    shot.watched = spectating?.watched ?? null; shot.place = spectating?.place ?? null;
    shot.alpha = end ? 1 : clamp(acc / TICK, 0, 1); shot.look = !shot.watched && p?.alive ? look : null;
    theatre.render(end ? dt * Math.max(.12, 1 - settled * .8) : dt, shot);
    const ear = theatre.ear; sound?.listener(ear.x, ear.y, ear.z, ear.yaw, ear.pitch, theatre.world.id, stage.camera, breathe(dt));
    if (state === "match") { extra.radio=tools?.radio; extra.camera = stage.camera; extra.device = input.device; extra.end = end; extra.ping = net?.ping ?? null; extra.online = Boolean(net); extra.lost = net?.status === "reconnecting"; extra.telemetry = net?.telemetry ?? null; extra.reconnect = reconnectInfo; extra.voice = voiceLine(); extra.coach = null;
      if (!end && !tools?.busy && input.device === "kbm" && input.showAimHint) extra.coach = input.dragAim ? dragHint : aimHint;
      else if (coach && !net?.spectate && me()?.alive) { const c = coach(me(), dt); if (c) extra.coach = { key: c.action === "forward" ? input.device === "kbm" ? ["forward", "left", "back", "right"].map(a => label(a).text).join(" ") : "Left " + (input.device === "touch" ? "thumb" : "stick") : label(c.action).text, text: c.text }; }
      feed.update(dt, extra); }
  }
  // Losing the pointer means the player wants out, unless a pad or touch drives.
  const onLock = () => { if (state === "match" && !end && !tools?.busy && input?.device === "kbm" && !input.locked && document.pointerLockElement !== canvas) { clearTimeout(tilt); tilt = setTimeout(() => { if (state === "match" && !end && !tools?.busy && input?.device === "kbm" && !input.locked) pause(); }, 60); } };
  const onClick = () => { if (state === "match" && !end && !tools?.busy && input?.device === "kbm" && !input.locked) input.lock(); };
  let everLocked = false; const track = () => { if (document.pointerLockElement === canvas) everLocked = true; else if (everLocked) onLock(); };
  // A stray shortcut or a closed tab asks first while a match runs.
  const guard = e => { if (match && !end && ["match", "paused", "respawn"].includes(state)) e.preventDefault(); }; addEventListener("beforeunload", guard);
  document.addEventListener("pointerlockchange", track); canvas.addEventListener("click", onClick);

  // Online ------------------------------------------------------------------
  // Managed rooms are issued by the directory. Short codes connect directly.
  async function servers(options) {
    if (!options?.background) directoryJoin = options;
    const url = arcadeService(location.origin, import.meta.env?.VITE_ARCADE_SERVICE);
    const load = Object.values(import.meta.glob("./cloud-lobby.js"))[0];
    if (!load || !url) { if (!options?.background) lobby.update({ status: "Server browser unavailable in this build." }); return; }
    if (!browser) {
      const { createFpsLobby } = await load();
      if (browser) return servers(options);
      if (state === "off") return;
      browser = createFpsLobby({ root, account: host.account, storage: host.storage, url, onDevice:lobby.useDevice,
        onReady: value => party.setReady(value), onLeave: () => party.sync(null),
        onSync:cloudState, initial: toRemote(data), localProfile:()=>toRemote(data), autoJoin: false, hidden:true, onBack: () => {
          rallying = false; if (state !== "lobby") return;
          lobby.open("home"); if (missed) lobby.update({ status: missed }); missed = "";
          lobby.el.querySelector('[data-do="servers"]')?.focus({ preventScroll: true });
        },
        onProfile(remote) {
          const restored=fromRemote(remote,data);
          if (JSON.stringify(restored)===JSON.stringify(data)) return;
          applying = true;
          try { profile.change(restored,true); applySettings(); lobby?.update({profile:data}); party.update(); publishAchievements(); }
          finally { applying = false; }
        },
        onJoin: opts => {
          const join = directoryJoin?.room && directoryJoin.room !== opts.room ? null : directoryJoin;
          browser.hide();
          return connect({ ...opts, managed: true, team: join?.team, squad: join?.squad, rally: !!(opts.rally || join?.rally) && !opts.spectate });
        },
      });
      browser.squad?.(party.squad, party.state);
      // subscribe immediately publishes local defaults. Wait for an actual
      // edit before sending a patch, or those defaults overwrite the cloud.
      let initial = true;
      profile.subscribe((d,switched) => {
        if (initial) { initial = false; return; }
        if (switched) {applySettings();lobby?.update({profile:data});return;}
        if (applying) return;
        const patch = toRemote(d);
        patch.builds.push(...browser.sync.profile.builds.slice(1).filter(b=>!slotTag(b.name)).slice(0,12-patch.builds.length));
        browser.sync.save(patch);
      });
    }
    if (options?.background) return;
    if (state === "lobby" && lobby.screen) lobby.update({ status: "Opening multiplayer…" });
    await browser.sync.ready;
    // Somebody may have started a match, or left, while the profile was loading.
    if (state !== "lobby") return;
    rallying = !!options?.rally; missed = "";
    // The squad stays together while one of them looks for a server.
    browsing = true; try { lobby.close(); } finally { browsing = false; }
    browser.show(options?.setup,options?.setupMode,options?.privateSetup,options?.setupMap);
    if (options?.room) return browser.join(options.room, options.watch);
    if (options?.map) return browser.quick({ mode: options.mode, map: options.map, rules:options.rules });
  }
  async function connect(request) {
    let { mode, map, room, team, rally = false, waitForParty, ...options } = request;
    if (state === "loading") return; const was = state; let make;
    // A rejoin that does not get through may be tried again.
    const again = request === lastMatch ? request : null;
    const offerAgain = () => { if (again) { lastMatch = again; lobby.update({ reconnect: true }); } };
    reconnectInfo = null; forget();
    try { make = options.managed ? (await Object.values(import.meta.glob("./directory-match.js"))[0]()).createDirectorySession : host.netplay ?? await netplay(); }
    catch (error) { rallying = false; console.warn(error); if (state === was) { failed("Could not load multiplayer. Check your connection and try again."); offerAgain(); } return; }
    if (!make) { lobby.update({ status: "Online play is not available in this build. Play against bots instead." }); return; }
    // A second click, or leaving, while the code of a session was still loading.
    if (state !== was) return;
    // The host stays with the squad until the room is open under the chosen rules. Friends who came first would set their own.
    rallying = rally;
    state = "loading"; lobby.load({ map, mode, online: true }); sound?.resume(); await painted();
    try {
      await host.useMap(map); theatre = host.theatre(); await Promise.all([data.loadout.primary, data.loadout.secondary].map(id => canStream() ? gunModel(id).catch(() => {}) : null));
      // Don't open the match socket or start its clock while a friend is
      // downloading the world. Prepare a local frame before reporting ready.
      let readyTheatre;
      if (waitForParty) {
        if (state !== "loading") return;
        const scene = createMatch({ world: theatre.world, mode, seed: 1, difficulty: "standard",
          player: { name: data.name, loadout: cleanLoadout(data.loadout) } });
        await warm(scene, 0);
        if (state !== "loading") return;
        readyTheatre = theatre;
        const launch = await waitForParty();
        if (!launch || state !== "loading") return;
        room = launch.room;
      }
      if (!host.netplay || options.managed) {
        if (!browser) await servers({background:true});
        if (browser) options.access=await browser.access(room || "quick");
      }
      const partySize = rally && party.squad?.count;
      if (isBattle(mode) && (options.squad || partySize > 1))
        options.WebSocketImpl = dropSocket({squad:options.squad, partySize});
      const session = await make({ ...options, mode, map, room: room || "quick", team, profile: data, world: theatre.world }); if (state !== "loading") { session.close(); return; }
      if (session.match.world.id!==theatre.world.id) {
        readyTheatre = undefined;
        await host.useMap(session.match.world.id);
        if (state!=="loading") {session.close();return;}
        theatre=host.theatre();
      }
      // Always draw the live match before handing off control. Reuse the party's
      // shader preparation only for the same theatre and map.
      await warm(session.match, session.id, readyTheatre === theatre);
      if (state !== "loading") { session.close(); return; }
      net = session; reconnectInfo = null; session.maxPlayers=options.maxPlayers; session.onround = nextRound; session.onlost = dropped;
      lastMatch = { mode, map, room: room || "quick" };
      for (const key of REJOIN) if (request[key] !== undefined) lastMatch[key] = request[key];
      session.onconnection = info => {
        if (net !== session) return;
        reconnectInfo = info.state === "reconnecting" ? { state: info.state, attempt: info.attempt, maxAttempts: info.maxAttempts, nextRetryMs: info.nextRetryMs } : null;
      };
      if (rallying) { rallying = false; party.launch(launchOrder(session, {map, mode, team, rules:options.rules})); }
      if (options.managed && !options.spectate && ["private","open"].includes(options.presenceRoom?.visibility)) regroup(room, map, mode);
      hud?.clear(); begin(net.match, net.id); presenceRoom=options.presenceRoom; presence("playing",presenceRoom); session.link?.subscribeComms({ onChat: heard, onStatus({state:status}) {
        if (net===session && !end) host.playing?.(status==="connected" && state==="match" && !session.spectate);
      } });
    } catch (error) { if (waitForParty && state === "off") return; rallying = false; console.warn(error); failed(error?.message && /match/.test(error.message) ? error.message + ". Try again." : "Could not reach the match server. Try again."); offerAgain(); }
  }
  async function netplay() {
    const url = arcadeService(location.origin, import.meta.env?.VITE_ARCADE_SERVICE);
    if (!url) return null;
    const [{ createNetSession }, comms] = await Promise.all([import("./netmatch.js"), Object.values(import.meta.glob("./comms.js"))[0]?.()]);
    return async options => {
      if (options.mode === "domination") {
        const {createDirectorySession} = await Object.values(import.meta.glob("./directory-match.js"))[0]();
        return createDirectorySession({ url, ...options, playerName:options.profile.name, voiceMode:"team", hash:"" });
      }
      return createNetSession({ wire, url, comms, ...options });
    };
  }

  return {
    open, close, frame, pause, resume, start, look,
    get session() { return net; }, get state() { return state; }, get active() { return state !== "off"; }, get playing() { return state === "match" || state === "respawn"; }, get match() { return match ?? demo; }, get input() { return input; }, get lobby() { return lobby; }, get hud() { return hud; }, get theatre() { return theatre; },
    /** Lane B hooks: see README, "Multiplayer". */
    setNetClient(factory) { host.netplay = factory; }, getMapManifest: () => host.theatre().world.manifest, consumeLocalEvents() { listening = true; return outbox.splice(0); }, applyServerSnapshot: snapshot => net?.applyServerSnapshot(snapshot), connect,
    rebuilt() { if (state === "lobby") backdrop(); },
    dispose() { close(); party.close(); portraits.dispose(); browser?.destroy(); lobby?.dispose(); hud?.dispose(); feed?.dispose(); lobby = hud = null; veil.remove(); removeEventListener("beforeunload", guard); document.removeEventListener("pointerlockchange", track); canvas.removeEventListener("click", onClick); clearTimeout(tilt); for (const m of list) if (m.preview) URL.revokeObjectURL(m.preview); profile.dispose(); sound?.dispose(); },
  };
}
export { MODES, eyeOf };

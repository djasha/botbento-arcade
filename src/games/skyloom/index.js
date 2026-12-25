import * as T from "three";
import { altitude, clamp, FINISH, flight, lerp, smooth, trackX } from "./flight.js";
import { disposeTree } from "./mesh.js";
import { createAsset } from "./ray.js";
import { gardens } from "./gardens.js";
import { route } from "./route.js";
import { sky } from "./sky.js";
import { meta } from "./meta.js";
import { detailPalette, filmFinish } from "../../world-craft.js";
import { finishFlight } from "./finish.js";

export { createAsset };

export function createGame({ scene, camera, renderer, setDraw, seed = 0, options = {}, quality = "high", reducedMotion = false, finish, sound }) {
  const high = quality === "high";
  const accent = options.accent || meta.accent;
  const oldFog = scene.fog;
  const original = {near:camera.near,far:camera.far,fov:camera.fov};
  const root = new T.Group();
  root.name = "Skyloom";
  scene.add(root);
  const event = { x:0, time:-1, hit:false, perfect:false };
  const simulation = flight({
    seed, difficulty:options.difficulty, finish, sound,
    onGate(index,hit,perfect) {
      event.hit = hit;
      event.perfect = perfect;
      event.x = simulation.gates[index].x;
      event.time = simulation.state.t;
    },
  });
  const s = simulation.state;
  const key = new T.DirectionalLight(0xffe1b9, 2.24);
  key.position.set(-5,8,4);
  const fill = new T.HemisphereLight(0xeaf1ff, 0xad80cb, 1.86);
  const rim = new T.DirectionalLight(0xffb5b3,1.5);
  rim.position.set(2,3,-6);
  root.add(key,fill,rim);
  const model = createAsset(accent);
  root.add(model);
  const port = model.getObjectByName("Port wing");
  const starboard = model.getObjectByName("Starboard wing");
  const tails = model.getObjectByName("Starlight tails");
  const scarf = model.getObjectByName("Coral pennant");
  const drawSky = sky(root,scene,high);
  const drawGardens = gardens(root,scene,high,seed);
  const drawRoute = route(root,simulation,high,reducedMotion,model,accent,seed);
  const detail = detailPalette(high);
  const launchDeck = finishFlight(root, model, key, rim.position.clone().normalize(), detail, high);
  const restore = filmFinish(renderer, scene, camera, setDraw, high,
    { exposure: .94, threshold: 1.78, strength: .105, radius: .38, scale: .42 });
  let time = 0;
  const motion = reducedMotion ? .16 : 1;
  const day = new T.Color(0xffe1b9);
  const night = new T.Color(0xbfd0ff);

  function reset() {
    simulation.reset();
    event.time = -1;
    event.hit = false;
    time = 0;
  }

  function render(dt, mode) {
    if (mode === "paused" || mode === "ended") dt = 0;
    const ready = mode === "ready";
    if (!(reducedMotion && ready)) time += dt;
    const anim = reducedMotion ? time * .36 : time;
    const launch = ready ? 1 : 1-smooth(clamp(s.t/1.26,0,1));
    const p = s.d / FINISH;
    const dusk = smooth(clamp((p-.21)*2.55,0,1)) * (1-smooth(clamp((p-.82)*5.55,0,1)));
    const y = altitude(s.d);
    const slope = (altitude(s.d+3)-altitude(s.d-3))/6;
    const beat = Math.sin(anim * 3.77);
    const air = s.rush * motion;
    model.position.set(s.x,y+.084*beat*motion,-s.d);
    model.rotation.set(
      .048 + slope*.56*(1-launch) + .024*beat*motion,
      -.235*s.lean - .125*launch,
      -s.lean*(reducedMotion ? .29 : .595) - .103*launch + .021*motion*Math.sin(anim*2),
      "YXZ",
    );
    const flap = .066 + (.085-.053*air) * Math.sin(3.77*anim-.94) * motion;
    port.rotation.z = -flap;
    starboard.rotation.z = flap;
    tails.rotation.set(-.08+.092*Math.cos(anim*4.6)*motion, -.32*s.lean+.138*Math.sin(anim*4)*motion,0);
    scarf.rotation.set(-.08+.118*Math.sin(anim*6)*motion, -.43*s.lean+.22*Math.sin(anim*3.8)*motion, .22*Math.cos(anim*4.7));

    // Keep the silhouette readable on narrow phones and avoid excessive
    // pullback on ultrawides. The camera only looks partway into a turn.
    const aspect = Math.max(.24,camera.aspect);
    const wide = smooth(clamp((aspect-.46)/1.26,0,1));
    const fov = lerp(67,53,wide) + air*4.5 - (s.focusing && !reducedMotion ? 1.25 : 0);
    const half = Math.tan(T.MathUtils.degToRad(fov*.5));
    const back = clamp(6.52/(2*half*aspect*lerp(.664,.375,wide)),8.32,27.8);
    const orbit = launch * lerp(.89,3.08,wide) * (1+.11*Math.sin(anim*.56)*motion);
    const dx = -orbit + s.lean*.28*motion;
    const aim = trackX(simulation.gates,s.d+26)-s.x;
    const ahead = clamp(aim/(back+26)*.34,-.052-.074*wide,.052+.074*wide);
    camera.position.set(s.x+dx,y+back*.345+.13,-s.d+back);
    camera.rotation.set(-.149+.016*wide, Math.atan2(dx*.68,back)-ahead, s.lean*.019*motion, "YXZ");
    camera.near = .09;
    camera.far = 510;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    key.color.copy(day).lerp(night,dusk);
    fill.intensity=1.86-.26*dusk;
    rim.intensity=1.5+.65*dusk;
    launchDeck(s);
    drawSky(camera,anim,dusk);
    drawGardens(s.d,anim,aspect);
    drawRoute(anim,dt,ready,event);
  }

  function dispose() {
    if (!root.parent) return;
    restore();
    detail.dispose();
    key.shadow.dispose();
    rim.shadow.dispose();
    root.removeFromParent();
    disposeTree(root);
    scene.fog = oldFog;
    Object.assign(camera,original);
    camera.updateProjectionMatrix();
  }

  reset();
  render(0,"ready");
  return { reset, update:simulation.update, render, status:simulation.status, inspect:simulation.inspect, dispose };
}

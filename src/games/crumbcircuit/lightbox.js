import * as T from "three";

// A tiny HDR version of the room for the reflections on lacquer, chrome and
// glazed ceramics. Bright window panes and black flags shape rounded edges.
export function lightbox(renderer, id, high = 1) {
  const box = new T.Scene();
  const night = id === "moon",
    dusk = id === "sofa",
    bath = id === "bath";
  box.background = new T.Color(night ? "#222649" : dusk ? "#52372c" : bath ? "#6f9299" : "#37404b");
  const plane = new T.PlaneGeometry(1, 1);
  function card(x, y, z, w, h, colour, power, rotation = 0) {
    const m = new T.MeshBasicMaterial({
      color: new T.Color(colour).multiplyScalar(power),
      side: T.DoubleSide,
    });
    const pane = new T.Mesh(plane, m);
    pane.scale.set(w, h, 1);
    pane.position.set(x, y, z);
    pane.rotation.y = rotation;
    box.add(pane);
    return pane;
  }
  card(0, -6, 0, 45, 44, night ? "#564093" : bath ? "#7fdcdf" : "#e7b072", night ? 0.33 : 0.38).rotation.x = -Math.PI / 2;
  card(0, 9, 0, 27, 24, night ? "#6374ce" : "#bdd8f5", night ? 0.35 : 0.52).rotation.x = Math.PI / 2;
  const sun = night ? "#9ed0ff" : dusk ? "#ffbb6c" : "#fff7dd";
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 2; j++)
      card(-5.3 + i * 3, 1.34 + j * 3.4, -12, 2.77, 3.18, sun, night ? 3.5 : i === 3 ? 11 : 5.7);
  for (const [s, c] of [
    [-1, "#86c9ff"],
    [1, night ? "#fd6cbb" : "#fff1c9"],
  ]) {
    card(9 * s, 1.7, -1.7, 2.17, 6.6, c, 4, Math.PI / 2);
    card(9 * s, 2.4, 4.35, 4.5, 0.87, c, 5, Math.PI / 2);
    card(7.7 * s, 1, 1.1, 1.7, 7, "#100c18", 0.25, Math.PI / 2);
    card(6 * s, 2, 10, 3.2, 5.25, night ? "#ffaf84" : "#d4ebff", 1.94);
  }
  const pmrem = new T.PMREMGenerator(renderer);
  const target = pmrem.fromScene(box, 0.008, 0.1, 60, { size: high > 1 ? 256 : 128 });
  target.soft = softLight(box);
  plane.dispose();
  for (const pane of box.children) pane.material.dispose();
  pmrem.dispose();
  return target;
}

// The same room as one average colour and three slopes: enough to light fur
// from every side without a texture read per layer.
function softLight(box) {
  const soft = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], rays = 320;
  const probe = new T.Raycaster(), from = new T.Vector3(), to = new T.Vector3();
  box.updateMatrixWorld(true);
  for (let i = 0; i < rays; i++) {
    const y = 1 - (2 * i + 1) / rays, r = Math.sqrt(1 - y * y), a = i * 2.399963;
    probe.set(from, to.set(r * Math.cos(a), y, r * Math.sin(a)));
    const seen = (probe.intersectObjects(box.children, false)[0]?.object.material.color ?? box.background).toArray();
    seen.forEach((c, k) => {
      soft[0][k] += c / rays;
      for (let axis = 0; axis < 3; axis++) soft[axis + 1][k] += (2 * c * to.getComponent(axis)) / rays;
    });
  }
  return soft;
}

// Broad patterns from the window and leaves outside. Project onto world
// coordinates so a car, a hill and the tabletop share the same pool of light.
export function surfaceLight(mat, id, finish = "paint", high = 1) {
  if (!mat.isMeshStandardMaterial || mat.userData.houseFinish) return;
  mat.userData.houseFinish = finish;
  const skin = finish === "peel" || finish === "sugar" || finish === "berry";
  const velvet = finish === "felt" || skin;
  const polished = finish === "road" || finish === "floor";
  const night = id === "moon";
  // Share the program wherever the generated GLSL is identical. Colour,
  // roughness and metalness are still separate material uniforms.
  const variant = skin
    ? "skin"
    : polished
      ? "polished"
      : velvet || finish === "syrup" || finish === "leaf"
        ? finish
        : "plain";
  const leaf = finish === "leaf";
  mat.customProgramCacheKey = () => "crumb-3-" + variant + "-" + id + (leaf && !high ? "-low" : "");
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 setPoint;\n" +
      (leaf ? "attribute vec3 vein;\nvarying vec3 vVein;\n" : "") +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `
      #include <project_vertex>
      setPoint=(modelMatrix*vec4(transformed,1.)).xyz;
      ${leaf ? "vVein=vein;" : ""}
    `,
      );
    shader.fragmentShader =
      `
      varying vec3 setPoint;
      ${leaf ? "varying vec3 vVein;" : ""}
      float fleck(vec3 v) {
        v=fract(v*vec3(.1031,.1029,.0973));
        v+=dot(v,v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
    ` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
      #include <color_fragment>
      vec3 p=setPoint;
      float closeUp=1.-smoothstep(8.,30.,length(vViewPosition));
      ${
        leaf
          ? `
        // Veins: one rib with swept branches, or five rays on ivy.
        vec2 fine=fwidth(vVein.xy);
        float side=abs(vVein.y), rib=0., branch=0., swell=0.;
        if(vVein.z>1.5){
          vec2 q=vec2(abs(vVein.x),vVein.y);
          float l=length(q), w=.02*(1.15-l), soft=max(fine.x,fine.y)*1.4+.004, d=q.y>0.?q.x:9.;
          d=min(d,dot(q,vec2(.83,.557))>0.?abs(dot(q,vec2(.557,-.83))):9.);
          d=min(d,dot(q,vec2(.917,-.398))>0.?abs(dot(q,vec2(.398,.917))):9.);
          rib=1.-smoothstep(w,w+soft,d);
          swell=smoothstep(.0,.16,d)*2.-1.;
        } else if(vVein.z>0.){
          float run=vVein.x*8.5-side*1.7, blur=fine.x*8.5+fine.y*1.7;
          float d=abs(fract(run)-.5), keep=1.-smoothstep(.18,.6,blur);
          branch=(1.-smoothstep(.03,.08+blur*1.3,d))*(1.-side*.75)*keep;
          rib=1.-smoothstep(.035,.05+fine.y*1.5,side);
          swell=-cos(run*6.2831853+3.14159)*keep;
        }
        diffuseColor.rgb*=1.+.11*swell;
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.55,1.42,1.15)+vec3(.02,.03,.005),max(rib*.8,branch*.5));
      `
          : `
      float tooth=fleck(floor(p*${velvet ? "58." : "93."}))-.5;
      diffuseColor.rgb*=1.+tooth*closeUp*${velvet ? ".26" : finish === "syrup" ? ".05" : ".11"};`
      }
    `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
      #include <normal_fragment_maps>
      ${
        leaf
          ? !high
            ? ""
            : `
        // Each panel between two veins is softly quilted.
        vec3 gx=dFdx(vViewPosition), gy=dFdy(vViewPosition), rx=cross(gy,normal), ry=cross(normal,gx);
        float area=dot(gx,rx), lift=swell*.045*closeUp;
        normal=normalize(abs(area)*normal-sign(area)*(dFdx(lift)*rx+dFdy(lift)*ry));
      `
          : skin
          ? `
        float skin = fleck(floor(p*26.));
        normal=normalize(normal+vec3(skin-.5,tooth,.0)*.155*closeUp);
      `
          : ""
      }
    `,
        )
        .replace(
          "#include <lights_fragment_end>",
          `
      #include <lights_fragment_end>
      vec2 uvDay=p.xz+vec2(-.72,1.345)*p.y;
      vec2 sunUV=mat2(.895,-.446,.446,.895)*uvDay;
      float bar=abs(fract(sunUV.x*.073+.352)-.5);
      float panes=smoothstep(.011,.078,bar);
      float leaves=sin(uvDay.x*.55+sin(uvDay.y*.6))*sin(uvDay.y*.4+1.6)+.37*sin(uvDay.y*1.04+uvDay.x*.94);
      float mottling=smoothstep(-.86,.28,leaves);
      float shaft=sin(sunUV.x*.146+1.03)+.24*cos(sunUV.y*.27);
      float energy=mix(.42,1.03,smoothstep(-.77,.5,shaft))*mix(.56,1.,mottling)*mix(.64,1.,panes);
      ${
        night
          ? `energy=.58+.24*cos(uvDay.x*.24)+.19*sin(uvDay.y*.31);
         float pool=pow(max(0.,cos(p.x*.22+p.z*.13)),10.);
         reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.18,.036,.16)*pool;`
          : ""
      }
      reflectedLight.directDiffuse*=energy;
      reflectedLight.directSpecular*=energy;
      ${
        finish === "leaf"
          ? `
        // Sun behind a leaf comes through it, warmer and brighter between the veins.
        float through=1.-.55*max(rib,branch*.6);
        #if NUM_DIR_LIGHTS > 0
          reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(.95,1.05,.3)*directionalLights[0].color*max(0.,-dot(normal,directionalLights[0].direction))*.16*through*energy;
        #endif
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.55,.85,.3)*(.38+.3*mottling)*through;
      `
          : ""
      }
      ${
        polished
          ? `
        float lightPanes=smoothstep(.03,.34,bar);
        // Keep the low-angle clear coat translucent at grazing angles.
        reflectedLight.indirectSpecular*=mix(.12,.49,smoothstep(.0,.45,abs(normal.z)));
        reflectedLight.directSpecular*=.42;
        // Long, brushed highlights across the clear coat run with the grain.
        vec3 eye=normalize(cameraPosition-p);
        vec3 refl=reflect(-eye,normalize(normal*mat3(viewMatrix)));
        float glint=pow(max(0.,dot(refl,normalize(vec3(.58,.42,-1.)))),12.);
        float rough=sin(p.x*131.54+p.z*2.9+cos(p.x*14.+p.z))*.16+tooth*.74;
        reflectedLight.indirectSpecular+=
          vec3(${night ? ".28,.42,.98" : "1.,.75,.48"})*glint*(.61+rough)*lightPanes*energy*${id === "sofa" ? ".15" : ".38"};
      `
          : ""
      }
    `,
        );
  };
}
export function dressSet(scene, id, high) {
  scene.traverse((o) => {
    if (!o.isMesh || !o.material?.isMeshStandardMaterial) return;
    const finish =
      o.name === "Floorboards" ? "floor" : o.name.startsWith("The house / ") ? o.name.slice(12) : null;
    if (finish) surfaceLight(o.material, id, finish, high);
  });
}

// One draw for all four rings, including mechanical floors and navigation
// lights. Each setback shares its tower's coordinates and facade variant.
import * as THREE from "three";

export function addSkyline(group, [colour, normal, surface], sunDir, clock = {value:0}) {
  let seed=781;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const matrices=[], attributes=[];
  for (const [ring,count,radius] of [[0,17,45],[1,31,81],[2,53,137],[3,61,195]]) {
    for (let i=0;i<count;i++) {
      const angle=2*Math.PI*(i+ring*.31+rand()*.19)/count;
      const r=radius+rand()*8, x=Math.cos(angle)*r, z=Math.sin(angle)*r;
      const yaw=Math.round(angle*4/Math.PI)*Math.PI/4 + (i%3===1 ? .18 : 0);
      const c=Math.cos(yaw),s=Math.sin(yaw), variant=Math.floor(rand()*5);
      const width=8+rand()*5+ring*2, depth=width*(.65+rand()*.34);
      const top=-9+rand()*(ring*9+21)+(i%6===1?9+ring*4:0);
      const tint=rand(), offset=rand(), pitch=10+rand()*7;
      function box(dx,dz,y,w,d,h,kind=variant) {
        const scale=new THREE.Vector3(w,h,d);
        matrices.push(new THREE.Matrix4().makeRotationY(yaw).scale(scale)
          .setPosition(x+dx*c+dz*s,y+h*.5,z-dx*s+dz*c));
        attributes.push(kind,tint,offset,pitch);
      }
      let w=width, d=depth;
      box(0,0,-52,w,d,top+52);
      let roof=top;
      const setbacks=Math.floor(rand()*4);
      for (let j=0;j<setbacks;j++) {
        const h=2+rand()*4;
        box(0,0,roof,w+.22,d+.22,.37,5);
        w*=.78; d*=.83;
        box(0,0,roof,w,d,h);
        roof+=h;
      }
      box(0,0,roof,w+.32,d+.32,.29,5);
      box(0,0,roof+.29,w*.56,d*.46,1.37,6);
      if (ring<3 && top>7) {
        // Shadow reveal under a projecting cornice, with a recessed plant floor.
        box(0,0,top-.93,width+.24,depth+.24,.72,6);
        box(0,0,top-1.08,width+.48,depth+.48,.15,5);
      }
      if (ring<2) {
        for (const side of [-1,1]) {
          box(side*w*.32,0,roof+.28,w*.15,d*.63,.83,5);
          for(let j=0;j<3;j++) box(side*w*.32,(j-1)*d*.2,roof+1.1,.73,.73,.09,6);
        }
        if (i%3===1) for (const k of [-1,1]) {
          for (const j of [-1,1]) box(k*width*.49,j*depth*.49,-44,.38,.43,top+44,5);
        }
      }
      if (i%3===0 || i%7===1) {
        const h=3+rand()*7;
        box(0,0,roof+1.6,.22,.22,h,5);
        box(0,0,roof+h+1.6,.31,.31,.44,7);
      }
    }
  }
  const g=new THREE.BoxGeometry();
  g.setAttribute("tower",new THREE.InstancedBufferAttribute(new Float32Array(attributes),4));
  const m=new THREE.ShaderMaterial({
    uniforms:{colour:{value:colour},relief:{value:normal},surface:{value:surface},sun:{value:sunDir},clock},
    vertexShader:`
      attribute vec4 tower;
      varying vec4 info; varying vec3 p, n, tangent; varying vec2 metres;
      void main(){
        mat4 model=modelMatrix*instanceMatrix;
        vec3 right=normalize(model[0].xyz),forward=normalize(model[2].xyz);
        n=normalize(mat3(model)*normal);
        tangent=abs(normal.x)>.5?-normal.x*forward:normal.z*right;
        info=tower;
        p=(model*vec4(position,1.)).xyz;
        metres=vec2(dot(tangent,p-model[3].xyz),p.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform sampler2D colour,relief,surface;
      uniform vec3 sun; uniform float clock;
      varying vec4 info; varying vec3 p,n,tangent; varying vec2 metres;
      void main(){
        vec3 ray=p-cameraPosition, v=normalize(ray);
        float distanceToEye=length(ray);
        vec3 col=mix(vec3(.039,.06,.087),vec3(.19,.17,.14),info.y)*(.59+max(0.,dot(n,sun)));
        if (info.x<4.5 && abs(n.y)<.5) {
          vec2 tile=metres/info.w+vec2(info.z,info.y);
          // Differentiate before wrapping, keeping the footprint inside the
          // selected plate at distance and at glancing angles.
          vec2 dx=dFdx(tile)*vec2(.2,1.),dy=dFdy(tile)*vec2(.2,1.);
          vec2 uv=vec2((info.x+.012+.976*fract(tile.x))*.2,fract(tile.y));
          vec3 albedo=textureGrad(colour,uv,dx,dy).rgb;
          vec3 mask=textureGrad(surface,uv,dx,dy).rgb;
          vec2 slope=textureGrad(relief,uv,dx,dy).rg*2.-1.;
          vec3 N=normalize(n+.44*(slope.x*tangent+vec3(0.,slope.y,0.)));
          vec3 ref=reflect(v,N);
          float rough=clamp(mask.r*.85+.17*info.z,.07,1.);
          float sunFace=max(dot(N,sun),0.);
          vec3 glass=mix(vec3(.018,.052,.098),vec3(.38,.48,.66),smoothstep(-.25,.45,ref.y));
          glass+=vec3(1.75,.73,.3)*pow(max(dot(sun,ref),0.),mix(96.,9.,rough));
          vec3 tint=mix(vec3(.5,.81,1.16),vec3(1.04,.76,.57),info.y);
          col=albedo*tint*(.64+sunFace*1.45);
          col=mix(col,glass*tint,(.17+mask.g*.38)*(1.-rough*.7));
          vec2 room=metres*vec2(.49,.31)+info.zy;
          vec2 cell=fract(room), aa=min(vec2(.24),fwidth(room)*.46);
          vec2 reveal=smoothstep(vec2(.053,.097)-aa,vec2(.054,.098)+aa,min(cell,1.-cell));
          float pane=reveal.x*reveal.y;
          float lit=fract(dot(floor(room),vec2(.749,.423))+info.z);
          float facing=1.-smoothstep(.08,.39,max(aa.x,aa.y));
          col*=1.-.35*(1.-pane)*facing;
          vec3 glow=mix(vec3(1.42,.61,.21),vec3(.59,.83,1.15),step(.78,info.z));
          col+=glow*(mask.b+pane*step(.86,lit)*mask.g*.32*facing);
        } else if (info.x>6.5) {
          float pulse=smoothstep(.76,.99,sin(clock*3.3+info.z*6.28));
          col=vec3(1.8,.062,.021)*(.4+2.9*pulse);
        }
        else if (info.x>5.5) col*=.52+.26*sin(metres.y*15.);
        float warm=pow(max(dot(v,sun),0.),3.);
        vec3 air=mix(vec3(.30,.34,.53),vec3(.92,.47,.29),warm);
        float haze=.026+.61*smoothstep(24.,240.,distanceToEye)+.24*(1.-smoothstep(-32.,11.,p.y));
        gl_FragColor=vec4(mix(col,air,haze),1.);
      }`
  });
  const city=new THREE.InstancedMesh(g,m,matrices.length);
  city.name="City"; city.renderOrder=7;
  matrices.forEach((mat,i)=>city.setMatrixAt(i,mat));
  group.add(city);
  return ()=>{ city.dispose(); g.dispose(); m.dispose(); };
}

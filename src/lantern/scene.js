import * as T from 'three';
import { resizeBuffer, watchDensity } from '../display.js';
import { sea } from './sea.js';
import { garden } from './garden.js';
import { island } from './island.js';

function release(scene){
 const items=new Set();
 scene.traverse(obj=>{
   if(obj.isInstancedMesh)items.add(obj);
   if(obj.geometry)items.add(obj.geometry);
   for(const mat of [obj.material].flat()) if(mat){
     items.add(mat);
     for(const key of Object.keys(mat))if(mat[key]?.isTexture)items.add(mat[key]);
   }
 });
 items.forEach(item=>item.dispose());
 scene.clear();
}

// The click targets are a native keyboard-accessible grid. Its CSS transform
// comes from the same projection as the board, including off-centre layouts.
export function mount(canvas,frame,grid){
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const high=(navigator.hardwareConcurrency||4)>=6&&innerWidth>720;
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
 renderer.outputColorSpace=T.SRGBColorSpace;
 const camera=new T.OrthographicCamera(-4,4,4,-4,.1,90);
 camera.position.set(1.5,16,8);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const daylight=new T.HemisphereLight(0xfff6ec,0xaddcef,1.83);
 const sun=new T.DirectionalLight(0xffe2b5,2.5);
 sun.position.set(-4,10,3);
 const fill=new T.DirectionalLight(0xe5faff,1.13);fill.position.set(1,2,-6);
 const scene=new T.Scene();
 scene.add(daylight,sun,fill);
 if(high){
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFShadowMap;
    sun.castShadow=true;
    Object.assign(sun.shadow.camera,{top:5,bottom:-5,left:-5,right:5,near:.1,far:30});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(1024,1024);
    sun.shadow.normalBias=.012;sun.shadow.bias=-.0005;
 }
 const root=new T.Group();
 scene.add(root);
 let board,water,surround,n=4,ratio=0,last=0,elapsed=0,renderId;
 function fit(){
   const bounds=frame.getBoundingClientRect();
   const w=canvas.clientWidth,h=canvas.clientHeight;
   if(w<1||h<1||!bounds.width||!bounds.height)return;
   const cx=bounds.left+bounds.width*.5,cy=bounds.top+bounds.height*.5;
   const width=Math.max(.1,Math.min(bounds.width*.95,bounds.height*1.04));
   const units=width/(n*1.17+.38);
   const dpr=Math.min(devicePixelRatio||1,high?2.25:1.9,Math.sqrt(2700000/(w*h)));
   resizeBuffer(renderer,w,h,dpr);
   Object.assign(camera,{left:-cx/units,right:(w-cx)/units,top:cy/units,bottom:(cy-h)/units});
   camera.updateProjectionMatrix();
   const project=(x,z)=>{
     const point=new T.Vector3(x,.2,z).project(camera);
     return [(point.x+1)*.5*w,(1-point.y)*.5*h];
   };
   const base=project(-n/2,-n/2),a=project(n/2,-n/2),b=project(-n/2,n/2);
   const side=Math.round(units*n);
   const matrix=[(a[0]-base[0])/side,(a[1]-base[1])/side,(b[0]-base[0])/side,(b[1]-base[1])/side,...base];
   Object.assign(grid.style,{width:side+'px',height:side+'px',transform:'matrix('+matrix.join(',')+')'});
 }
 function draw(now){
   renderId=requestAnimationFrame(draw);
   if(!board||document.hidden||now-last<(reduced?110:high?15:28))return;
   const delta=Math.min((now-last)*.001,.08);last=now;elapsed+=delta;
   density.check(now);
   board.tick(delta);water(elapsed,ratio);surround(elapsed,ratio);
   renderer.render(scene,camera);
 }
 const observer=new ResizeObserver(fit);observer.observe(frame);observer.observe(canvas);
 const density=watchDensity(fit);
 addEventListener('resize',fit);
 canvas.addEventListener('webglcontextrestored',fit);
 renderId=requestAnimationFrame(draw);
 return {
   visible(show){
     if(!show){cancelAnimationFrame(renderId);renderId=0;}
     else if(!renderId){fit();renderId=requestAnimationFrame(draw);}
   },
   load(layout){
     n=layout.size;
     release(root);
     const config={size:n,world:layout.world,reduced,high};
     water=sea(root,config);
     surround=garden(root,config);
     board=island(root,layout,high);
     daylight.intensity=[1.44,1.84,1.68][layout.world];
     sun.color.set([0xffe8c8,0xffebce,0xffc588][layout.world]);
     sun.intensity=[1.8,2.6,2.27][layout.world];
     fit();
   },
   update(positions,lit,animate){
     ratio=lit.size/positions.length;
     board.update(positions,lit,animate&&!reduced);
   },
   destroy(){
     cancelAnimationFrame(renderId);observer.disconnect();density.dispose();removeEventListener('resize',fit);
     canvas.removeEventListener('webglcontextrestored',fit);
     release(scene);sun.shadow.dispose();renderer.dispose();
   }
 };
}

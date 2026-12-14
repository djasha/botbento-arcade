// Build one self-contained runtime for the website and the playable HTML export.
// Treat the bundled Sculta optic as an asset, never an external fetch.
import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';
import {build} from 'vite';
const notices=(await readFile("LICENSE","utf8"))+"\n"+(await readFile("THIRD_PARTY.md","utf8"));
const glb=await readFile('public/models/iris-six.glb');
assert.equal(glb.toString('ascii',0,4),'glTF');
const end=20+glb.readUInt32LE(12);
const gltf=JSON.parse(glb.toString('utf8',20,end));
assert.equal(glb.toString('ascii',end+4,end+8),'BIN\0');
assert.deepEqual(gltf.bufferViews.map(v=>[v.byteOffset,v.byteLength]),[[0,12288],[12288,12288],[24576,6288]]);
assert.deepEqual(gltf.accessors.map(a=>[a.type,a.componentType,a.count]),[['VEC3',5126,1024],['VEC3',5126,1024],['SCALAR',5123,3144]]);
const data=glb.subarray(end+8);
assert.equal(data.length,30864);
await build({
 configFile:false,publicDir:false,envDir:false,
 define:{__LANTERN_LICENSE__:JSON.stringify(notices),__LANTERN_LENS__:JSON.stringify(data.toString('base64'))},
 build:{
  target:'es2022',outDir:'.studio-dist',emptyOutDir:true,
  lib:{entry:'src/lantern/play.js',formats:['iife'],name:'LanternAtlas',fileName:()=>'lantern.js'},
  minify:true,
 }
});
const bundled=await readFile('.studio-dist/lantern.js','utf8');
assert(bundled.length<1050000,'Keep the offline runtime below one MiB');
assert(!/<\/script[\s>]/i.test(bundled),'Unsafe inline script boundary');

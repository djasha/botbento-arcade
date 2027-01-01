import test from "node:test";
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { coopModels, artGames, siteOrigin, serveSite } from "../worker/site.js";
import { collection } from "../src/catalog.js";
import { arcadeService } from "../src/online.js";

const games = new Set(collection.map(x=>x.id));
const address = "https://djasha.github.io/botbento-arcade/";
const load = async () => new Response("body");
const get = (path, init, source=load) =>
  serveSite(new Request(siteOrigin+path,init),games,source);

test("short game links open the canonical page without contacting the asset host",async()=>{
  let calls = 0;
  const noSource = () => { calls++; throw new Error("unexpected asset request"); };
  for (const id of games) {
    for (const [end,method] of [["","GET"],["/","HEAD"]]) {
      const result = await get("/"+id+end+"?level=expert&paint=11aabb", {method,headers:end?{"Sec-Fetch-Mode":"navigate"}:{}}, noSource);
      assert.equal(result.status,307,id);
      assert.equal(result.headers.get("Location"),"/"+id+".html?level=expert&paint=11aabb");
      assert.equal(result.headers.get("Cache-Control"),"no-store");
      assert.equal(result.headers.get("Referrer-Policy"),"no-referrer");
      assert.equal(await result.text(),"");
    }
  }
  assert.equal((await get("/blockzero#private-match",{},noSource)).headers.get("Location"),"/blockzero.html");
  assert.equal((await get("/blockzero",{method:"POST"},noSource)).status,405);
  for (const path of ["/missing", "/blockzero/", "/blockzero//", "/blockzero/extra", "/blockzero%2F", "/v1/", "/assets/"])
    assert.equal((await get(path,{},noSource)).status,404,path);
  assert.equal(calls,0);
});

test("a public game edition keeps its settings in the browser and shares a clean canonical link", async()=>{
  assert.equal(arcadeService(siteOrigin),siteOrigin);
  for(const id of games) {
    const path = id+".html";
    const result = await get("/"+path+"?level=expert&beat=1274#race=demo",{
      headers:{"Cookie":"local=true","Referer":"https://example.com/"},
    },async(url,init)=>{
      assert.equal(url, address+path);
      assert.equal(init.headers,undefined);
      assert.equal(init.redirect,"manual");
      return new Response('<link rel="canonical" href="'+address+path+'"><img src="'+address+'covers/'+id+'.webp">',{
        headers:{"Set-Cookie":"ignore=true"},
      });
    });
    assert.match(result.headers.get("Content-Type"),/^text\/html/);
    assert.equal(result.headers.get("Set-Cookie"),null);
    assert.equal(result.headers.get("X-Robots-Tag"),"noindex, follow");
    assert.equal(await result.text(),'<link rel="canonical" href="'+siteOrigin+"/"+path+'"><img src="'+siteOrigin+'/covers/'+id+'.webp">');
  }
  const root=await get("/",undefined,async u=>{
    assert.equal(u,address+"index.html");
    return new Response("index");
  });
  assert.equal(root.status,200);
  assert.equal(root.headers.has("X-Robots-Tag"),false);
  assert.match(await (await get("/robots.txt")).text(),/Sitemap: https:\/\/arcade\.botbento\.com\/sitemap\.xml/);
  assert.match(await (await get("/robots.txt")).text(),/https:\/\/arcade\.botbento\.com\/llms\.txt/);
  const xml=await get("/sitemap.xml",undefined,async()=>new Response(address+"skyloom.html"));
  assert.equal(await xml.text(),siteOrigin+"/skyloom.html");
  const llms=await get("/llms.txt",undefined,async()=>new Response("Arcade: "+address+"ionwake.html"));
  assert.equal(await llms.text(),"Arcade: "+siteOrigin+"/ionwake.html");
  assert.equal(llms.headers.get("Access-Control-Allow-Origin"),"*");
});

test("project previews get HTML policy, canonical URLs and HEAD support", async () => {
  const path = "/showcase-fursan.html";
  const res = await get(path, undefined, async () => new Response(address+"releases/fursan-cover.webp"));
  assert.equal(res.status, 200);
  assert.match(res.headers.get("Content-Type"), /^text\/html/);
  assert.match(res.headers.get("Content-Security-Policy"), /frame-ancestors/);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
  assert.equal(await res.text(), siteOrigin+"/releases/fursan-cover.webp");
  assert.equal((await get(path, {method:"HEAD"})).body, null);
});

test("the site publishes typed downloads and versioned game bundles",async()=>{
  for(const [path,expected] of [
    ["/llms.txt","text/plain"],["/models/iris-six.sculta","text/plain"],
    ["/models/iris.stl","model/stl"],["/artifacts/breakwater.glb","model/gltf-binary"],
    ["/artifacts/manifest.json","application/json"],["/covers/coastline-model.webp","image/webp"],
    ["/releases/catalog.json","application/json"],["/releases/fursan-cover.webp","image/webp"],
    ["/assets/three.module-sRd9P9T4.js","text/javascript"],["/assets/player-D9jW2CqQ.css","text/css"],
    ["/assets/manrope-latin-B7xQ2_kd.woff2","font/woff2"],["/covers/card/coastline.webp","image/webp"],
    ["/covers/blockzero-art.webp","image/webp"],
  ]){
    const result=await get(path);
    assert.equal(result.status,200,path);
    assert.equal(result.headers.get("Content-Type").split(";")[0],expected);
    assert.equal(result.headers.get("Cache-Control").includes("immutable"),path.startsWith("/assets/"));
    if(!path.startsWith("/assets/"))assert.equal(result.headers.get("Access-Control-Allow-Origin"),"*");
    assert.equal(await result.text(),"body");
    assert.equal((await get(path,{method:"HEAD"})).body,null);
  }
  assert.equal((await get("/brand.svg")).headers.get("Content-Type"),"image/svg+xml");
  assert.equal((await get("/social.jpg")).headers.get("Content-Type"),"image/jpeg");
  for(const path of ["/covers/card/unknown.webp","/covers/card/coastline.jpg","/assets/manrope-latin.woff2"])
    assert.equal((await get(path)).status,404,path);
  assert.equal((await get("/sources/arcade.zip")).status,404);
  assert.equal((await get("/artifacts/crumbcircuit.zip")).headers.get("Content-Type"),"application/zip");
  assert.equal((await get("/artifacts/coastline.zip")).status,404);
});

test("every texture, sky, prop, rig and motion clip a game ships is served with its type", async () => {
  const types={jpg:"image/jpeg",webp:"image/webp",hdr:"application/octet-stream",glb:"model/gltf-binary",json:"application/json",opus:"audio/ogg",mp3:"audio/mpeg",wav:"audio/wav",woff2:"font/woff2",md:"text/plain"};
  assert.deepEqual(artGames,["ironveil","ironroad","wreckforge","apexgt","blockzero","bentokitchen","turbokart","pawsfury","mosslight","starlight"]);
  // A new game with a folder in public/ has to be added to the Worker too.
  const shared=new Set(["artifacts","covers","fursan-play","library","models","offline","releases","shots","sources"]);
  const folders=(await readdir(new URL("../public/",import.meta.url),{withFileTypes:true})).filter(x=>x.isDirectory()&&!shared.has(x.name)).map(x=>x.name);
  assert.deepEqual(folders.sort(),[...artGames].sort());
  for(const id of artGames){
    const list=await readdir(new URL("../public/"+id+"/",import.meta.url),{recursive:true,withFileTypes:true});
    const names=list.filter(x=>x.isFile()).map(x=>(x.parentPath.replaceAll("\\","/").split("/public/"+id)[1].replace(/^\//,"").replace(/([^/])$/,"$1/"))+x.name);
    if(id==="blockzero")assert(names.includes("maps/testsite/world.glb")&&names.includes("weapons/lite.glb"),id);
    else if(coopModels[id])assert(names.includes(coopModels[id])&&names.some(n=>n.endsWith(".webp")),id);
    else assert(names.includes("props.glb")&&names.some(n=>n.startsWith("tex/")),id);
    for(const name of names){
      const path=id+"/"+name;
      const result=await get("/"+path,undefined,async url=>{assert.equal(url,address+path);return new Response("body")});
      assert.equal(result.status,200,path);
      assert.equal(result.headers.get("Content-Type").split(";")[0],types[name.split(".").pop()],path);
      assert.equal(result.headers.get("X-Content-Type-Options"),"nosniff");
      assert.equal(result.headers.get("Cache-Control"),"public, max-age=3600");
      assert.equal((await get("/"+path,{method:"HEAD"})).body,null);
    }
    // A host error page must never arrive as a texture.
    assert.equal((await get("/"+id+"/props.glb",{},async()=>new Response("x",{headers:{"Content-Type":"text/html"}}))).status,502);
    assert.equal((await get("/"+id+"/props.glb",{},async()=>new Response("x",{status:404}))).status,404);
    // Reads stay inside the folder and its flat file names.
    for(const bad of ["","tex/","notes.txt","index.js","tex/deep/a.jpg","tex/a.svg","A.glb",".env","tex/%2e%2e%2f%2e%2e%2fsecret.json","%2e%2e/src/secret.json","../package.json","..%2fpackage.json","tex%5c..%5ca.jpg","props.glb/","props.glb%00.jpg","maps/","maps/testsite/","maps/world.glb/x","maps/a/b/c.glb","maps/%2e%2e%2f%2e%2e%2fsecret.json","maps/TestSite/world.glb","maps/testsite/notes.txt","weapons/deep/a.glb","weapons/%2e%2e%2fsecret.json","weapons//a.glb","src/a.json","tex/maps/a.webp"])
      assert.equal((await get("/"+id+"/"+bad,{},()=>{throw Error("read "+bad)})).status,404,id+"/"+bad);
  }
  for (const path of ["/bentokitchen/other.wav", "/bentokitchen/tex/door.wav", "/mosslight/door.wav"])
    assert.equal((await get(path, {}, () => { throw Error("read " + path); })).status, 404, path);
  assert.equal((await get("/coastline/props.glb",{},()=>{throw Error("read")})).status,404);
  const page=await get("/ironveil.html",undefined,async()=>new Response("<html>",{headers:{"Content-Type":"text/html"}}));
  const connect=/connect-src ([^;]+)/.exec(page.headers.get("Content-Security-Policy"))[1].split(" ");
  assert(connect.includes("'self'")&&connect.includes("blob:")&&!connect.includes("*"),"Textures inside a GLB load through blob:");
});

test("only the published static file set is read and origin errors are explicit", async()=>{
  let calls=0;
  for(const path of ["/_unlisted","/unknown.html","/showcase-.html","/showcase-fursan.js","/covers/user.webp","//example.com","/assets/unhashed.js","/src/games/rest.js","/models/nope.glb","/releases/secret.json","/releases/evil.png"]){
    assert.equal((await get(path,{},()=>{calls++})).status,404,path);
  }
  assert.equal(calls,0);
  assert.equal((await get("/index.html",{method:"POST"})).status,405);
  assert.equal((await get("/",{},async()=>Response.redirect("https://example.com"))).status,502);
  assert.equal((await get("/covers/skyloom.webp",{},async()=>new Response("Unavailable",{headers:{"Content-Type":"text/html"}}))).status,502);
  assert.equal((await get("/",{},async()=>new Response("Gone",{status:404}))).status,404);
  assert.equal((await get("/",{},async()=>{throw Error("offline")})).status,503);
});

test("only versioned art gets long browser caching and the origin receives a clean path", async () => {
  const path = "ironroad/tex/asphalt_diff.webp";
  for (const [query, seconds] of [["?v=0123456789abcdef", 2592000], ["?v=123", 3600], ["?v=0123456789abcdef&extra=1", 3600], ["", 3600]]) {
    const result = await get("/" + path + query, undefined, async url => {
      assert.equal(url, address + path);
      return new Response("body");
    });
    assert.equal(result.headers.get("Cache-Control"), "public, max-age=" + seconds);
    assert.equal(result.headers.get("Content-Type"), "image/webp");
  }
  for (const name of ["tex/%2f.webp", "tex/file.wasm", "tex/a/b.webp"]) {
    assert.equal((await get("/ironroad/" + name + "?v=0123456789abcdef")).status, 404);
  }
});

test("Block Zero publishes only the map pack assets and credits with clean paths",async()=>{
  const types={glb:"model/gltf-binary",webp:"image/webp",hdr:"application/octet-stream",json:"application/json",md:"text/plain"};
  const base=new URL("../public/blockzero/maps/",import.meta.url);
  const files=["EXTRA_MAPS_CREDITS.md"];
  for(const map of ["depot","skydeck","spiredistrict","canyonoutpost","coastalmeridian"])
    for(const file of await readdir(new URL(map+"/",base))) files.push(map+"/"+file);
  for(const file of files){
    const name="blockzero/maps/"+file;
    const res=await get("/"+name+"?v=0123456789abcdef",{},async url=>{
      assert.equal(url,address+name);
      return new Response("asset");
    });
    assert.equal(res.status,200,name);
    assert.equal(res.headers.get("Content-Type").split(";")[0],types[file.split(".").pop()]);
    if(!name.endsWith(".md"))assert.equal(res.headers.get("Cache-Control"),"public, max-age=2592000");
  }
  for(const path of ["depot/.notes.json","other./world.glb","skydeck/tex/foo.webp","depot/%2fworld.glb"])
    assert.equal((await get("/blockzero/maps/"+path)).status,404);
});

test("Block Zero serves typed leaves in known pack layouts only",async()=>{
  for (const [leaf,type] of [
    ["maps/new-map/extra_1.json","application/json"],["maps/other/world.glb","model/gltf-binary"],
    ["weapons/tern-5.glb","model/gltf-binary"],["tex/glass.ktx2","image/ktx2"],
    ["tex/canyonoutpost-detail.glb","model/gltf-binary"],["tex/coastalmeridian.glb","model/gltf-binary"],
    ["tex/tiles.jpg","image/jpeg"],["night.hdr","application/octet-stream"],["decal.webp","image/webp"],
    ["audio/report.opus","audio/ogg"],["audio/wind.mp3","audio/mpeg"],["decoder.wasm","application/wasm"],
  ]) {
    const res=await get("/blockzero/"+leaf);
    assert.equal(res.status,200,leaf);
    assert.equal(res.headers.get("Content-Type").split(";")[0],type);
  }
  for (const bad of ["maps/map/a/b.glb","maps/no.json","other/file.glb","audio/.private.mp3",
    "weapons/x%2fy.glb","tex/%2e%2e%2fmanifest.json","tex/logo.svg","audio/code.js","x..glb","a".repeat(65)+".glb"])
    assert.equal((await get("/blockzero/"+bad)).status,404,bad);
});

test("public edge hits preserve MIME, browser TTL and CORS, refresh stale media and skip private reads",async t=>{
  const saved=globalThis.caches, entries=new Map(), pending=[];
  t.after(()=>{if (saved===undefined) delete globalThis.caches; else globalThis.caches=saved;});
  let reads=0, calls=0;
  globalThis.caches={default:{
    async match(key){ reads++; return entries.get(key.url)?.clone(); },
    async put(key,res){
      assert.equal(new URL(key.url).search,"");
      assert.deepEqual([...key.headers],[]);
      entries.set(key.url,res);
    }
  }};
  const ctx={waitUntil(job){pending.push(job);}};
  const source=async url=>{
    assert.equal(new URL(url).search,"");
    return new Response("asset"+(++calls));
  };
  const request=(path,init,load=source)=>serveSite(new Request(siteOrigin+path,init),games,load,ctx);
  const settle=()=>Promise.all(pending.splice(0));
  for (const path of ["/assets/three-sRd9P9T4.js","/assets/player-D9jW2CqQ.css","/covers/frostline.webp",
    "/artifacts/coastline.glb","/ironroad/tex/asphalt_diff.webp?v=0123456789abcdef","/blockzero/maps/new-map/sky.webp"]) {
    const before=calls, first=await request(path);
    assert.equal(pending.length,1);
    await settle();
    const second=await request(path);
    assert.equal(await second.text(),await first.text());
    assert.equal(calls,before+1);
    assert.equal(second.headers.has("X-Arcade-Saved"),false);
    for (const field of ["Content-Type","Access-Control-Allow-Origin","Cache-Control","CDN-Cache-Control"])
      assert.equal(second.headers.get(field),first.headers.get(field));
    if (path.startsWith("/assets/")) assert.equal(second.headers.get("Cache-Control"),"public, max-age=31536000, immutable");
    else assert.equal(second.headers.get("CDN-Cache-Control"),"public, max-age=86400, stale-while-revalidate=604800");
  }
  const path="/covers/frostline.webp";
  const stale=[...entries].find(([url])=>url.endsWith(path))[1];
  stale.headers.set("X-Arcade-Saved",String(Date.now()-86401000));
  const old=await stale.clone().text();
  assert.equal(await (await request(path)).text(),old);
  assert.equal(pending.length,1);
  await settle();
  assert.notEqual(await (await request(path)).text(),old);
  const prior=reads;
  for (const init of [{method:"HEAD"},{headers:{Cookie:"session=x"}},{headers:{Authorization:"test"}},{headers:{Range:"bytes=1-2"}}])
    await request(path,init);
  for (const other of ["/v1/fps/profile","/index.html",path+"?secret=1",path+"?v=0123456789abcdef&x=y"]) await request(other);
  assert.equal(reads,prior);
  for (const headers of [{"Set-Cookie":"bad=1"},{"Cache-Control":"private"},{"Cache-Control":"no-store"}]) {
    const res=await request("/covers/coastline.webp",{},async()=>new Response("private",{headers}));
    assert.equal(res.headers.has("Set-Cookie"),false);
    assert.equal(res.headers.get("Cache-Control"),"no-store");
  }
  await request("/covers/coastline.webp",{},async()=>new Response("error",{status:404}));
  assert.equal(pending.length,0);
  globalThis.caches.default={async match(){throw Error("miss");},async put(){throw Error("disk full");}};
  assert.equal((await request(path)).status,200);
  await settle();
});

test("Workers Static Assets binding keeps site policy without a Pages request",async()=>{
  let calls=0;
  const assets={async fetch(req){
    calls++;
    assert.equal(req.url,siteOrigin+"/index.html");
    assert.deepEqual([...req.headers],[]);
    return new Response(address+"covers/coastline.webp");
  }};
  const result=await serveSite(new Request(siteOrigin+"/?token=secret",{headers:{Cookie:"private"}}),games,
    ()=>assert.fail("unexpected network"),{},assets);
  assert.equal(calls,1);
  assert.equal(await result.text(),siteOrigin+"/covers/coastline.webp");
  assert.match(result.headers.get("Content-Security-Policy"),/frame-ancestors/);
});

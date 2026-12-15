import test from "node:test";
import assert from "node:assert/strict";
import { siteOrigin, serveSite } from "../worker/site.js";
import { collection } from "../src/catalog.js";
import { arcadeService } from "../src/online.js";

const games = new Set(collection.map(x=>x.id));
const address = "https://djasha.github.io/botbento-arcade/";
const load = async () => new Response("body");
const get = (path, init, source=load) =>
  serveSite(new Request(siteOrigin+path,init),games,source);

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
  ]){
    const result=await get(path);
    assert.equal(result.status,200,path);
    assert.equal(result.headers.get("Content-Type").split(";")[0],expected);
    assert.equal(result.headers.get("Cache-Control").includes("immutable"),path.startsWith("/assets/"));
    if(!path.startsWith("/assets/"))assert.equal(result.headers.get("Access-Control-Allow-Origin"),"*");
    assert.equal(await result.text(),"body");
    assert.equal((await get(path,{method:"HEAD"})).body,null);
  }
  assert.equal((await get("/sources/arcade.zip")).status,404);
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

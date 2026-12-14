// A host receives a single index.html. Use a fixed path and timestamp so a
// ZIP discloses neither local paths nor the time a private game was saved.
import { zipSync } from "three/addons/libs/fflate.module.js";

export const offlinePolicy = '<meta name="robots" content="noindex"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; connect-src \'none\'; base-uri \'none\'; form-action \'none\'"><link rel="icon" href="data:,">';

export function gameBlob(html, zip=false) {
  if (!zip) return new Blob([html], {type:"text/html;charset=utf-8"});
  const files={"index.html":new TextEncoder().encode(html)};
  return new Blob([zipSync(files,{level:1,mtime:new Date(2000,0,1)})],{type:"application/zip"});
}

export function saveGameFile(name, html, zip) {
  const link=document.createElement("a");
  const url=URL.createObjectURL(gameBlob(html,zip));
  try {
    link.href=url;
    link.download=name+(zip?".zip":".html");
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
}

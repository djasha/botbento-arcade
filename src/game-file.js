// Standalone solo HTML export. Keeps saves, scores and room invites out of the file.
export const offlinePolicy = '<meta name="robots" content="noindex"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; connect-src \'none\'; base-uri \'none\'; form-action \'none\'"><link rel="icon" href="data:,">';

export function gameBlob(html) {
  return new Blob([html], {type:"text/html;charset=utf-8"});
}

export function saveGameFile(name, html) {
  const link=document.createElement("a");
  const url=URL.createObjectURL(gameBlob(html));
  try {
    link.href=url;
    link.download=name+".html";
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
}

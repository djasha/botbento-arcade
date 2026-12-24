// Append only. Rotation packets carry the index, invites carry the slug.
export const mapNames = {
  testsite:"Test Site", depot:"Bento Depot", skydeck:"Skydeck", spiredistrict:"Spire District",
  canyonoutpost:"Canyon Outpost", coastalmeridian:"Coastal Meridian",
  neonquay:"Neon Quay", chromehelix:"Chrome Helix", neorebirth:"Neo Rebirth",
  froststation:"Frost Station", citadelruins:"Olive Citadel",
};
export const arenas = Object.keys(mapNames);
export const mapSize = id => id==="neorebirth" ? "Extra Large / Resurgence BR" :
  id==="coastalmeridian" ? "Extra Large / BR" : ["canyonoutpost","froststation","citadelruins"].includes(id) ? "Large" :
  id==="neonquay" || id==="chromehelix" ? "Medium-Large" : "Medium";
export function playerCap(map,mode) {
  const teams=mode==="tdm" || mode==="domination";
  if (map==="neorebirth" && (teams || mode==="resurgence")) return 100;
  if ((map==="froststation" || map==="citadelruins") && mode==="resurgence") return 100;
  return mode==="br" || (map==="coastalmeridian" && teams) ? 100 : 24;
}

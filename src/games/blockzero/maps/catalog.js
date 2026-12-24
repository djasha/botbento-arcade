// Append only. Rotation packets carry the index, invites carry the slug.
export const mapNames = {
  testsite:"Test Site", depot:"Bento Depot", skydeck:"Skydeck", spiredistrict:"Spire District",
  canyonoutpost:"Canyon Outpost", coastalmeridian:"Coastal Meridian",
  neonquay:"Neon Quay", chromehelix:"Chrome Helix", neorebirth:"Neo Rebirth",
  froststation:"Frost Station", citadelruins:"Olive Citadel", verdantnexus:"Verdant Nexus",
};
export const arenas = Object.keys(mapNames);
export const mapSize = id => id==="verdantnexus" ? "Mega / Resurgence BR" : id==="neorebirth" ? "Extra Large / Resurgence BR" :
  id==="coastalmeridian" ? "Extra Large / BR" : ["canyonoutpost","froststation","citadelruins"].includes(id) ? "Large" :
  id==="neonquay" || id==="chromehelix" ? "Medium-Large" : "Medium";
// Room for a hundred and their redeploys. Quick Play and the rotation use these, in this order.
export const resurgenceMaps = ["neorebirth","coastalmeridian","froststation","citadelruins","canyonoutpost","verdantnexus"];
export function playerCap(map,mode) {
  if (mode==="br") return 100;
  if (mode==="resurgence") return resurgenceMaps.includes(map) ? 100 : 48;
  return (mode==="tdm" || mode==="domination") && (map==="neorebirth" || map==="coastalmeridian" || map==="verdantnexus") ? 100 : 24;
}

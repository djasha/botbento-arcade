// Runtime node IDs include unreachable rooftops that buildNav removes from
// the live array. Reindex the exported links so a file reader can walk them.
import { writeFileSync } from "node:fs";
import { mapWorld } from "../../src/games/blockzero/maps/registry.js";

for (const id of ["neonquay", "chromehelix"]) {
  const {nav} = mapWorld(id), graph = nav.export();
  const index = new Map(nav.nodes.map((node,i) => [node.i,i]));
  for (const node of graph.nodes) node[5] = node[5].map(i => index.get(i));
  writeFileSync(new URL("../../public/blockzero/maps/"+id+"/navmesh.json",import.meta.url),
    JSON.stringify(graph)+"\n");
}

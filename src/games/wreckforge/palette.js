// Which debris and dust colour a structure sheds.
export const BRICKISH = (site) => site.skin === "brick" || site.kind === "stack";
export const siteDust = (site) => BRICKISH(site) ? "brick" : ["steel", "silo", "crane", "bridge"].includes(site.skin) ? "steel" : "concrete";

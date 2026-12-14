// Self-contained entry point. No room hash, player key, score or checkpoint
// enters an exported document, even when it was created during a race.
import "./style.css";
import { collection, readLink } from "./catalog.js";
import { run } from "./player.js";

const { race, finish } = document.currentScript.dataset;
const [level, paint] = finish.split("-");
const edition = readLink(new URLSearchParams({ game: race, level, paint }));
if (!collection.includes(edition.game)) throw new Error("Missing game");
edition.game = { ...edition.game, cover: document.getElementById("cover").src };
run(edition, { mode: "portable" });

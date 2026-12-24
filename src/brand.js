// The logo and the cover sizes, shared by the pages and the build. No browser globals here.
export const brand = '<a class="brand" href="./" aria-label="BotBento Arcade home"><img src="./brand.svg" width="372" height="48" alt="BotBento Arcade"></a>';
export const coverSet = (id, full) =>
  `./covers/compact/${id}.webp 480w, ./covers/card/${id}.webp 1120w${full ? `, ${full} 2176w` : ""}`;
// The same covers as AVIF, about half the size. Written by scripts/covers.mjs.
export const avifWidths = [640, 1120, 1920];
export const avifSet = id => avifWidths.map(w => `./covers/avif/${id}-${w}.avif ${w}w`).join(", ");
export const heroSizes = "(max-width:1000px) 100vw, 74vw";
const own = new Set(["ironroad", "ironveil", "wreckforge", "apexgt", "blockzero"]);
/** Fills the screen until a game is ready. The page shows it before any script arrives. */
export const poster = g => own.has(g.id) ? `<img class="poster" fetchpriority="high" src="./${g.id}/poster.webp" alt="">` :
  `<picture><source type="image/avif" srcset="${avifSet(g.id)}" sizes="max(100vw,160vh)"><img class="poster" fetchpriority="high" src="${g.cover}" alt=""></picture>`;

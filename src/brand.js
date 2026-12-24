// The logo and the cover sizes, shared by the pages and the build. No browser globals here.
export const brand = '<a class="brand" href="./" aria-label="BotBento Arcade home"><img src="./brand.svg" width="372" height="48" alt="BotBento Arcade"></a>';
export const coverSet = (id, full) =>
  `./covers/compact/${id}.webp 480w, ./covers/card/${id}.webp 1120w${full ? `, ${full} 2176w` : ""}`;
export const heroSizes = "(max-width:1000px) 100vw, 74vw";

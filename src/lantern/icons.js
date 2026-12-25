const paths={
 back:'M20 12H4M11 5l-7 7 7 7',
 sound:'M11 4 5 9H2v6h3l6 5z M15 8a6 6 0 0 1 0 8 M18 4a11 11 0 0 1 0 16',
 quiet:'M11 4 5 9H2v6h3l6 5z M16 10l5 5m0-5-5 5',
 share:'M12 15V2M7 7l5-5 5 5M5 10H3v11h18V10h-2',
 undo:'M3 11l5-6m-5 6 5 5M4 11h11a5 5 0 0 1 0 10h-4',
 hint:'M9 17h6c0-4 4-4 4-9a7 7 0 0 0-14 0c0 5 4 5 4 9zM10 21h4',
 star:'M12 2c1 7 3 9 10 10-7 1-9 3-10 10-1-7-3-9-10-10 7-1 9-3 10-10z',
 studio:'M3 16l-1 6 6-1 13-13-5-5zM13 6l5 5M3 16l5 5',
 close:'M5 5l14 14M5 19 19 5',
 play:'M6 3v18l15-9z',
 reset:'M3 4v6h6M4 9a9 9 0 1 1 0 7',
 info:'M12 22a10 10 0 1 1 .001 0M12 11v6M12 7v.4',
 save:'M12 15V3 M7 10l5 5 5-5M3 15v6h18v-6',
 link:'M8 10l5-5a4.25 4.25 0 1 1 6 6l-3 3M16 14l-5 5a4.25 4.25 0 1 1-6-6l3-3M8 16l8-8',
 switch:'M3 6h3c5 0 6 12 12 12h3m-3-3 3 3-3 3M3 18h3c2.5 0 3.5-2 4-3M14 9c1-2 2-3 4-3h3m-3-3 3 3-3 3',
 lantern:'M9 3h6M8 6h8l3 4v5l-3 3H8l-3-3v-5zM9 6v12M15 6v12M12 18v4M12 3v3',
 check:'M3 12l6 6L21 6',
 flag:'M5 21V4m0 0h11l-2 4.5 2 4.5H5',
}
export const icon=(name)=>'<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';

// Complete playable fallback when a device has no hardware graphics context.
export function tile(mask,spring){
 const arms=["M50 50V0","M50 50H100","M50 50V100","M50 50H0"].filter((_,n)=>mask&(1<<n)).join(" ");
 return '<svg viewBox="0 0 100 100" aria-hidden="true"><rect x="3" y="3" width="94" height="94" rx="10" stroke="#ffc475" stroke-width="2" fill="var(--la-tile)"/><path d="'+arms+'" stroke="#0b2c44" stroke-width="24"/><path d="'+arms+'" stroke="currentColor" stroke-width="13"/><circle cx="50" cy="50" r="'+(spring?24:11)+'" stroke-width="4" stroke="#082c45" fill="currentColor"/>'+(spring?'<path d="M50 31l6 13 12 6-12 6-6 13-6-13-12-6 12-6z" fill="#e3782c"/>':'')+'</svg>';
}

// Where exercise stills and animations are served from. Kept apart from exercises.js so
// <Media>/<Thumb> can be used without pulling the 888 KB exercise dataset into a chunk.
// Media normally sits next to the app (img/ and gif/, served by nginx); a build can point
// it somewhere else (.env.development uses the dataset's CDN).
const IMG_BASE = import.meta.env.VITE_IMG_BASE || 'img/'
const GIF_BASE = import.meta.env.VITE_GIF_BASE || 'gif/'
export const imgSrc = ex => IMG_BASE + ex.img
export const gifSrc = ex => GIF_BASE + ex.gif

// Pure layout math for the player stage (ADR-0021). No DOM access, so it is unit-testable.
// Given the stage size, safe-area insets, the system's native video geometry and the scaling mode,
// decide where the game screen goes and where the virtual controls go. On touch the page is a
// handheld: the screen sits in a well, the keys on the body around it. Controls never cover a DS
// screen; for other systems they may overlay the screen edges when space is tight.

export const SIDE_W = 150; // width of one control column at scale 1 (--grip-w in tokens.css)
/** Height the keys need below the screen: the bar and shoulders, then D-pad and buttons, then Start. */
const belowH = (ds, scale) => 94 + (ds ? 122 : 170) * scale + 60;
const OVERLAY_BELOW = 0.68; // a picture lower than this share of the height gets the full width instead

const round = (r) => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });

/**
 * Fit a video of native height `h` and display aspect `dar` into `area`.
 * @param {{x:number,y:number,w:number,h:number}} area
 * @param {{h:number,dar:number}} video
 * @param {"fit"|"integer"|"stretch"} mode
 * @param {number} dpr devicePixelRatio, so "integer" means whole device pixels per source pixel
 * @param {"center"|"start"} alignY
 */
export function fitVideo(area, video, mode, dpr = 1, alignY = "center") {
  let w;
  let h;
  if (mode === "integer") {
    const k = Math.floor(Math.min((area.h * dpr) / video.h, (area.w * dpr) / (video.h * video.dar)));
    if (k >= 1) {
      h = (video.h * k) / dpr;
      w = h * video.dar;
    }
  }
  if (h === undefined) {
    h = Math.min(area.h, area.w / video.dar);
    w = h * video.dar;
  }
  const x = area.x + (area.w - w) / 2;
  const y = alignY === "start" ? area.y : area.y + (area.h - h) / 2;
  const box = { x, y, w, h };
  const stretch = mode === "stretch" ? { sx: area.w / w, sy: area.h / h, area: round(area) } : null;
  return { box, stretch };
}

/**
 * @param {object} p
 * @param {{w:number,h:number}} p.stage
 * @param {{top:number,right:number,bottom:number,left:number}} p.safe
 * @param {{h:number,dar:number}} p.video
 * @param {"fit"|"integer"|"stretch"} p.mode
 * @param {boolean} p.touch           show virtual controls
 * @param {boolean} [p.ds]            DS: controls must never overlap the screens
 * @param {number} [p.controlScale]
 * @param {number} [p.reserveTop]     px to keep free at the top (the desktop bar over a touch screen)
 * @param {number} [p.dpr]
 */
export function computeStageLayout(p) {
  const s = p.controlScale ?? 1;
  const dpr = p.dpr ?? 1;
  const mode = p.ds && p.mode === "stretch" ? "fit" : p.mode; // stretching would break DS touch mapping
  const avail = {
    x: p.safe.left,
    y: p.safe.top + (p.reserveTop || 0),
    w: Math.max(0, p.stage.w - p.safe.left - p.safe.right),
    h: Math.max(0, p.stage.h - p.safe.top - p.safe.bottom - (p.reserveTop || 0)),
  };
  const landscape = avail.w >= avail.h;

  if (!p.touch) {
    const { box, stretch } = fitVideo(avail, p.video, mode, dpr);
    return { screen: round(box), stretch, controls: null, well: null, landscape, mode };
  }

  if (!landscape) {
    const area = { ...avail, h: Math.max(80, avail.h - belowH(p.ds, s)) };
    const natural = Math.min(area.h, area.w / p.video.dar);
    if (mode === "stretch") area.h = Math.min(area.h, natural * 1.2); // a little taller, not a tower
    const { box, stretch } = fitVideo(area, p.video, mode, dpr, "start");
    const top = stretch ? area.y + area.h : box.y + box.h;
    const below = { x: avail.x, y: top, w: avail.w, h: avail.y + avail.h - top };
    const well = { x: 0, y: 0, w: p.stage.w, h: top };
    return { screen: round(box), stretch, controls: { mode: "below", below: round(below) }, well: round(well), landscape, mode };
  }

  const sideW = Math.min(SIDE_W * s, avail.w / 4);
  const left = { x: avail.x, y: avail.y, w: sideW, h: avail.h };
  const right = { x: avail.x + avail.w - sideW, y: avail.y, w: sideW, h: avail.h };
  const middle = { x: avail.x + sideW, y: avail.y, w: avail.w - 2 * sideW, h: avail.h };
  let { box, stretch } = fitVideo(middle, p.video, mode, dpr);
  let controlsMode = "sides";
  if (!p.ds && box.h < avail.h * OVERLAY_BELOW) {
    // Not enough room between the columns: use the full width and let the controls overlay the edges.
    ({ box, stretch } = fitVideo(avail, p.video, mode, dpr));
    controlsMode = "overlay";
  }
  const well = { x: middle.x, y: 0, w: middle.w, h: p.stage.h };
  return { screen: round(box), stretch, controls: { mode: controlsMode, left: round(left), right: round(right) }, well: round(well), landscape, mode };
}

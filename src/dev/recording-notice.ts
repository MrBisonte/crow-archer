/**
 * What a player sees when a page records: that the play is published, and the
 * code to ask for its deletion.
 *
 * A DOM element over the page, not a drawing on the canvas. The canvas is
 * scaled down to fit the window, so text on it shrinks to nothing on a phone,
 * and the game owns every pixel and key of it. The element sits at the bottom
 * edge because the HUD is the top band of the canvas, and it takes no pointer
 * events, so a click on it reaches the game.
 *
 * Only flight-recorder.ts imports this, and only a page with `?rec=1` loads
 * that module.
 */

/** Sent as `hello.notice`. Raise it when the meaning of the text changes. */
export const NOTICE_VERSION = 1;

/** How long the full notice stays, counted while the tab is visible. */
export const NOTICE_MS = 15_000;

const ISSUES_URL = 'https://github.com/MrBisonte/flightdeck/issues';

/** Screens where a run is on, or can be. The game does not tell a multiplayer
 * lobby from its match, so both count. */
const RUN_STATES: readonly string[] = ['playing', 'boss_fight', 'boss_entrance', 'multiplayer'];

/** The code a player quotes: the first 8 characters of the page load id. */
export function recordingCode(cid: string): string {
  return cid.slice(0, 8);
}

export function noticeText(code: string): string {
  return [
    `RECORDING ${code}`,
    'This play is recorded and published on the public site flightdeck, without a name.',
    `To delete it, open an issue with the code ${code} at ${ISSUES_URL}`,
    'Remove ?rec=1 from the address to stop recording.',
  ].join('\n');
}

export type NoticeView = 'full' | 'code' | 'hidden';

/** What to show after `shownMs` of notice, on the screen `state`. */
export function noticeView(shownMs: number, state: string | null): NoticeView {
  if (shownMs < NOTICE_MS) return 'full';
  return state !== null && RUN_STATES.includes(state) ? 'hidden' : 'code';
}

const FONT_PX = 12;

/**
 * The font size that reads as 12 px on the glass. index.html sets no viewport,
 * so a phone lays the page out about 980 px wide and shrinks the result.
 */
export function noticeFontPx(layoutWidth: number, screenWidth: number): number {
  return screenWidth > 0 ? FONT_PX * Math.max(1, layoutWidth / screenWidth) : FONT_PX;
}

const style = (fontPx: number): string => [
  'position:fixed', 'bottom:8px', 'left:50%', 'transform:translateX(-50%)',
  'width:max-content', 'max-width:calc(100vw - 16px)', 'padding:6px 10px',
  // Over the scanline layer in index.html, which is 100 and dims what it covers.
  'z-index:101', 'pointer-events:none',
  'background:rgba(0,0,0,0.8)', 'border:1px solid #196407', 'color:#39FF14',
  `font:${fontPx}px/1.4 "Courier New",monospace`, 'text-align:center',
  'white-space:pre-line', 'overflow-wrap:anywhere',
].join(';');

/**
 * Shows the notice and returns its update function. The caller passes the
 * current screen and the visible time since its last call.
 */
export function showRecordingNotice(
  doc: Document, code: string, fontPx: number,
): (state: string | null, visibleMs: number) => void {
  const box = doc.createElement('div');
  box.style.cssText = style(fontPx);
  box.setAttribute('role', 'status');
  doc.title = `${doc.title} (REC ${code})`;
  let shownMs = 0;
  let current: NoticeView | null = null;
  const update = (state: string | null, visibleMs: number): void => {
    shownMs += visibleMs;
    const view = noticeView(shownMs, state);
    if (view === current) return;
    current = view;
    box.style.display = view === 'hidden' ? 'none' : 'block';
    box.textContent = view === 'full' ? noticeText(code) : `REC ${code}`;
  };
  update(null, 0);
  doc.body.append(box);
  return update;
}

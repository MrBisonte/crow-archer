/**
 * Records the README's gameplay GIF: one archer, one Brawl run, cut to its
 * best moments.
 *
 * Run from the repo root after `npm run build`. Needs Playwright with Chromium,
 * and ffmpeg.
 *
 *   node scripts/archer-run-gif.mjs [--game dist/index.html] [--out media/gameplay.gif]
 *                                   [--frames <dir>] [--seed 7]
 *
 * The game runs under a hand-cranked clock, one sim step at a time, so the
 * recording is the same on a slow machine as on a fast one. A bot plays through
 * the real keyboard and mouse listeners. Between cuts, and never on camera, the
 * dev hooks place the hero, the flock and the Crow King where the next cut opens.
 */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { chromium } = createRequire(import.meta.url)('playwright');

const { values: args } = parseArgs({ options: {
  game:   { type: 'string', default: 'dist/index.html' },
  out:    { type: 'string', default: 'media/gameplay.gif' },
  frames: { type: 'string' },            // keep the PNG frames here
  seed:   { type: 'string', default: '7' },
} });

const PACE = 'fast';
const STEPS_PER_FRAME = 3;               // the sim runs at 60 Hz, so 20 fps

/** The GIF is a window on the 1760x1104 canvas, pixel for pixel: SIZE big, its corner where the shot's camera says. */
const SIZE = { w: 704, h: 480 };
const CAMERA = {
  field: { x: 528, y: 0 },               // the forest, under the HUD and the streak banner
  arena: { x: 600, y: 290 },             // the middle, where the Crow King is announced
};

/**
 * The shot list. Positions are canvas pixels, times are 1/60 s sim steps.
 *
 *   camera   which window on the canvas the shot is filmed through
 *   keep     the steps on camera, [from, to], counted from the staging. It
 *            starts late, so every shot opens mid-action
 *   post     where the bot steers him back to; left out, the middle of the shot
 *   play     what the bot does and when. `shoot` looses arrows at the nearest
 *            crow until the run has `kills`, `loose` is a single shot, and the
 *            others press at `from` and let go at `to`. `stand` roots him, which
 *            braces the bow: a full brace looses three arrows at once. `boss` aims at the Crow King
 *
 * Staging, done while the camera is off:
 *
 *   hero     where the hero stands; left out, he carries on from the last shot
 *   pouch    what his pouch holds
 *   ultimate charges his ultimate
 *   king     the Crow King's own fields: where he is on his circle (radians),
 *            what he is doing, his health and his timers (seconds)
 *   flock    crows put on the field, already hunting him. `angle` is the bearing
 *            from the hero in degrees, `spread` the arc they fill, `near` and
 *            `far` how far out they are
 */
const SHOTS = [
  { name: 'swarm', camera: 'field', keep: [18, 162], hero: [900, 230],
    flock: [{ count: 16, angle: 0, spread: 200, near: 150, far: 380 }],
    play: [{ do: 'shoot', from: 0, to: 160, kills: 6 }] },
  { name: 'power shot', camera: 'field', keep: [36, 126], hero: [680, 230],
    flock: [{ count: 5, angle: 0, spread: 2, near: 290, far: 480 },
            { count: 11, angle: 0, spread: 120, near: 380, far: 560 }],
    play: [{ do: 'power', from: 0, to: 62 }] },
  { name: 'dynamite', camera: 'field', keep: [36, 120], hero: [670, 230],
    flock: [{ count: 16, angle: 0, spread: 22, near: 470, far: 560 }],
    play: [{ do: 'dynamite', from: 4, to: 8 }] },
  { name: 'entrance', camera: 'arena', keep: [99, 195], hero: [850, 470],
    flock: [{ count: 12, angle: 0, spread: 320, near: 130, far: 420 }],
    play: [] },
  { name: 'crow king', camera: 'field', post: [880, 330], keep: [87, 180], hero: [880, 380],
    king: { orbitAngle: -2.35, shieldTimer: 1.6, batCD: 2.5 },
    pouch: { arrows: 16, fireArrows: 0, ricochetArrows: 0 },
    flock: [{ count: 18, angle: 90, spread: 130, near: 520, far: 760 }],
    play: [{ do: 'stand', from: 0, to: 112, boss: true }, { do: 'loose', from: 106, to: 112, boss: true },
           { do: 'shoot', from: 118, to: 180 }] },
  { name: 'ultimate', camera: 'field', post: [900, 300], keep: [0, 93], hero: [690, 250], ultimate: true,
    pouch: { fireArrows: 1, ricochetArrows: 0 },
    king: { orbitAngle: -0.05, orbitRadius: 330, bstate: 'orbit', stateTimer: 0, dazeTimer: 0, knockX: 0, knockY: 0,
      hp: 2.4, shield: false, shieldTimer: 5, batCD: 2.5 },
    flock: [{ count: 9, angle: 0, spread: 2, near: 70, far: 210 },
            { count: 9, angle: 0, spread: 300, near: 260, far: 420 }],
    play: [{ do: 'stand', from: 0, to: 14, boss: true }, { do: 'ultimate', from: 9, to: 14, boss: true }] },
];

/** Runs in the page before the game: a manual clock, seeded dice and a save. */
function prepare(seed) {
  // A returning player's save, so the first-run key hints stay off the screen.
  localStorage.setItem('crow_archer_v1', '{"feathers":0,"heroes":{}}');
  let now = 1000, queued = [];
  performance.now = () => now;
  window.requestAnimationFrame = (fn) => queued.push(fn);
  window.__tick = () => {
    now += 16.667;                       // a hair over 1/60 s: never a step short
    const due = queued;
    queued = [];
    for (const fn of due) fn(now);
  };
  // Only sounds wait on real time, and each one played would roll the dice below.
  window.setTimeout = () => 0;
  Math.random = () => {                  // mulberry32
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Runs in the page after boot: the bot and the stagehand. */
function installBot(size) {
  const g = window.__game;
  const canvas = document.getElementById('game');
  const { hudHeight, canvasW, canvasH, arrowSpeed, archerPowerSpeedMult, archerHeadshotSpeedMult, keys: bound } = g.config();
  const RUN = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
  const KEY_OF = { [bound.up]: [1, -1], [bound.down]: [1, 1], [bound.left]: [0, -1], [bound.right]: [0, 1] };
  const pointer = { x: canvasW / 2, y: canvasH / 2 };
  const held = new Set();
  let heading = 0, step = 0, seen = new Map();
  let home;                              // where run() steers back to: the middle of the shot

  const key = (type, name) => document.dispatchEvent(
    new KeyboardEvent(type, { key: name, code: name, bubbles: true }));
  const hold = (name, down) => {
    if (held.has(name) === down) return;
    down ? held.add(name) : held.delete(name);
    key(down ? 'keydown' : 'keyup', name);
  };
  const button = (type, which) => canvas.dispatchEvent(
    new MouseEvent(type, { button: which, bubbles: true }));
  const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  /** Steers for open ground away from the flock, keeping his line when he can. */
  function run() {
    const p = g.player();
    const threats = [...g.crows().filter((c) => c.state === 'aggro'), ...(g.boss() ? [g.boss()] : [])];
    let best = -Infinity;
    RUN.forEach(([dx, dy], i) => {
      const len = Math.hypot(dx, dy);
      let clear = 0;
      while (clear < 72 && g.fits(p.x + dx / len * (clear + 8), p.y + dy / len * (clear + 8))) clear += 8;
      const ahead = { x: p.x + dx / len * 50, y: p.y + dy / len * 50 };
      const crowding = threats.reduce((sum, c) => sum + (60 / Math.max(12, gap(ahead, c))) ** 2, 0);
      const adrift = Math.hypot(ahead.x - home.x, (ahead.y - home.y) * 1.6) / 110;
      const turn = Math.min((i - heading + 8) % 8, (heading - i + 8) % 8);
      const score = clear / 24 - crowding * 2 - adrift ** 2 - turn * 0.35;
      if (score > best) { best = score; run.next = i; }
    });
    heading = run.next;
    const dir = RUN[heading];
    for (const [name, [axis, sign]] of Object.entries(KEY_OF)) hold(name, dir[axis] === sign);
  }

  /** Swings the pointer to where the target will be; true once it is on him. */
  function aim(target, speed) {
    const p = g.player();
    const was = seen.get(target) ?? target;
    const steps = Math.min(gap(p, target) / speed * 60, 60 / Math.max(1, gap(target, was)));   // never lead by over 60 px
    const at = { x: target.x + (target.x - was.x) * steps, y: target.y + (target.y - was.y) * steps + hudHeight };
    pointer.x += (at.x - pointer.x) * 0.4;
    pointer.y += (at.y - pointer.y) * 0.4;
    const r = canvas.getBoundingClientRect();
    window.dispatchEvent(new MouseEvent('mousemove', {
      clientX: r.left + pointer.x * r.width / canvasW, clientY: r.top + pointer.y * r.height / canvasH }));
    return gap(pointer, at) < 12;
  }

  const nearest = () => {
    const p = g.player();
    return g.crows().filter((c) => c.x < canvasW && g.seesPlayerFrom(c.x, c.y, 600))
      .sort((a, b) => gap(a, p) - gap(b, p))[0];
  };

  const DO = {
    stand:    {},
    shoot:    { during: (onTarget, { kills = Infinity }) => {
      if (onTarget && step % 7 === 0 && g.killCount() < kills) DO.loose.press();
    } },
    loose:    { press: () => { button('mousedown', 0); button('mouseup', 0); } },
    power:    { speed: arrowSpeed * archerPowerSpeedMult, press: () => hold(bound.snipe, true), release: () => hold(bound.snipe, false) },
    dynamite: { press: () => button('mousedown', 2),  release: () => button('mouseup', 2) },
    ultimate: { speed: arrowSpeed * archerHeadshotSpeedMult, press: () => hold('f', true), release: () => hold('f', false) },
  };

  window.__bot = {
    stage({ hero, post, pouch, king, flock = [], ultimate }, camera) {
      step = 0;
      home = { x: post?.[0] ?? camera.x + size.w / 2, y: post?.[1] ?? camera.y + size.h / 2 - hudHeight };
      const p = g.player();
      if (hero) {
        let [x, y] = hero;
        while (!g.fits(x, y)) x += 8;
        p.x = x; p.y = y;
      }
      Object.assign(g.inv(), pouch);
      if (king) Object.assign(g.boss(), king);
      if (ultimate) { g.setUltimateSlot(g.ULTIMATE_SLOT.FIRST); g.setUltimateCD(0); }
      const crows = g.crows();
      const wanted = flock.reduce((n, f) => n + f.count, 0);
      while (crows.length < wanted) g.spawnCrow();
      let next = 0;
      for (const f of flock) for (let i = 0; i < f.count; i++) {
        const along = f.count > 1 ? i / (f.count - 1) : 0;
        const bearing = (f.angle + f.spread * (Math.random() - 0.5)) * Math.PI / 180;
        const out = f.near + (f.far - f.near) * along;
        Object.assign(crows[next++], { state: 'aggro', aggroTimer: 9, path: null,
          x: p.x + Math.cos(bearing) * out, y: p.y + Math.sin(bearing) * out });
      }
    },
    tick(play) {
      const now = play.filter((a) => step >= a.from && step <= a.to);
      const target = play.find((a) => step <= a.to)?.boss ? g.boss() : nearest();
      const onTarget = target ? aim(target, play.map((a) => DO[a.do].speed).find(Boolean) ?? arrowSpeed) : false;
      for (const a of now) {
        if (step === a.from) DO[a.do].press?.();
        if (step === a.to) DO[a.do].release?.();
        DO[a.do].during?.(onTarget, a);
      }
      if (now.some((a) => a.do === 'stand')) for (const name of Object.keys(KEY_OF)) hold(name, false);
      else run();
      seen = new Map([...g.crows(), ...(g.boss() ? [g.boss()] : [])].map((e) => [e, { x: e.x, y: e.y }]));
      window.__tick();
      step++;
      return g.pulse();
    },
  };
}

/** Runs in the page: the camera's window on the game canvas, as a PNG. */
function film({ x, y, w, h }) {
  const shot = Object.assign(document.createElement('canvas'), { width: w, height: h });
  shot.getContext('2d').drawImage(document.getElementById('game'), x, y, w, h, 0, 0, w, h);
  return shot.toDataURL('image/png');
}

const frames = args.frames ? resolve(args.frames) : mkdtempSync(join(tmpdir(), 'crow-gif-'));
mkdirSync(frames, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => { throw e; });
await page.addInitScript(prepare, Number(args.seed));
await page.goto(`${pathToFileURL(resolve(args.game))}?pace=${PACE}`);
await page.evaluate(installBot, SIZE);
await page.evaluate(() => {
  window.__game.setMode('brawl');
  window.__game.pick('archer');
  window.__game.go('playing');
});

let count = 0;
for (const shot of SHOTS) {
  await page.evaluate(([s, camera]) => window.__bot.stage(s, camera), [shot, CAMERA[shot.camera]]);
  const first = count;
  const [from, to] = shot.keep;
  const { x, y } = CAMERA[shot.camera];
  let pulse;
  for (let step = 0; step < to; step++) {
    pulse = await page.evaluate((play) => window.__bot.tick(play), shot.play);
    if (step < from || (step - from) % STEPS_PER_FRAME !== 0) continue;
    const png = await page.evaluate(film, { x, y, ...SIZE });
    writeFileSync(join(frames, `${String(count++).padStart(4, '0')}.png`), Buffer.from(png.split(',')[1], 'base64'));
  }
  console.log(`${shot.name}: frames ${first}-${count - 1}`, JSON.stringify(pulse));
}
await browser.close();

const palette = join(frames, 'palette.png');
const input = ['-y', '-loglevel', 'error', '-framerate', String(60 / STEPS_PER_FRAME), '-i', join(frames, '%04d.png')];
execFileSync('ffmpeg', [...input, '-vf', 'palettegen=stats_mode=diff', palette]);
execFileSync('ffmpeg', [...input, '-i', palette, '-lavfi',
  '[0:v][1:v]paletteuse=dither=none:diff_mode=rectangle', '-loop', '0', resolve(args.out)]);
if (!args.frames) rmSync(frames, { recursive: true });
console.log(`${count} frames, ${(count * STEPS_PER_FRAME / 60).toFixed(1)} s -> ${resolve(args.out)}`);

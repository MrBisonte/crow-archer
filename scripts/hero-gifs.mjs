#!/usr/bin/env node
/**
 * Records the README's five hero GIFs from the built game.
 *
 *   npm run build
 *   node scripts/hero-gifs.mjs [hero ...] [--build dist/index.html] [--out gifs]
 *
 * It writes <out>/hero-<name>.gif, and the raw frames under <out>/frames. Copy
 * the GIFs into media/ and leave the frames out of a commit.
 *
 * With no hero named it records all five. Needs ffmpeg on the PATH and
 * Playwright with a Chromium (a global install works: NODE_PATH=$(npm root -g)).
 *
 * The page's clock, timers and Math.random are replaced before the game loads,
 * so a shot is stepped one 60 Hz frame at a time and comes out the same on any
 * machine, however slow. A shot stages a real state through window.__game, then
 * a bot plays it through real key and mouse events. The frames are the game's
 * own canvas, cropped 1:1 around the action, with nothing drawn on top.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const WIDTH = 560, HEIGHT = 320;   // canvas pixels kept, and the GIF's size
const STEPS_PER_FRAME = 3;         // 60 Hz steps per GIF frame: 20 fps, real speed
const FPS = 60 / STEPS_PER_FRAME;

/**
 * The shot list. Each hero's GIF is his shots, hard-cut in order.
 *
 *   map     forest | castle | cavern, or `siege: n` for wave n of the bastion
 *   boss    puts the Crow King on the field, this many pixels to the hero's right
 *   seed    fixes the map and every roll of the shot
 *   hero    where he starts, in pixels from the top left of the crop
 *   view    left edge of the crop, when it is not the middle of the map
 *   skip    steps played before the first kept frame, so a cut opens in action
 *   steps   steps kept, 60 to the second
 *   play    the bot, called before every step with the step number and a pad
 *
 * The bot runs inside the page, so it can only use its two arguments.
 */
const SHOTS = {
  archer: [
    { // a swarm closing in from every side, shot down on the run
      map: 'forest', seed: 8, hero: [260, 200], skip: 50, steps: 111,
      play(f, b) {
        if (f === 0) b.swarm('crow', 26, 230, 480);
        b.run(f % 80 < 40 ? 1 : -1, f % 50 < 25 ? -1 : 1);
        b.aimNearest();
        if (f % 9 === 0) b.click();
      },
    },
    { // two sticks of dynamite into a pack of skeletons
      map: 'castle', seed: 8, hero: [140, 210], skip: 84, steps: 90,
      play(f, b) {
        if (f === 0) { b.pack('normal', 12, 410, 0, 60); b.pack('normal', 10, 560, 0, 60); }
        b.run(0, f % 40 < 20 ? -1 : 1);
        b.aimPack();
        if (f === 10 || f === 50) b.rightDown();
        if (f === 14 || f === 56) b.rightUp();
        if (f > 70 && f % 14 === 0) b.click();
      },
    },
    { // HEADSHOT through a line of crows and into the Crow King
      map: 'forest', boss: 330, seed: 8, hero: [170, 200], skip: 2, steps: 100,
      play(f, b) {
        if (f === 0) {
          for (const dx of [130, 180, 230, 280]) b.pack('crow', 4, dx, 0, 22);
          b.swarm('crow', 10, 300, 420);
        }
        b.run(f < 30 ? -1 : 1, f < 30 ? 0 : f % 30 < 15 ? -1 : 1);
        if (f < 20) b.aimBoss(); else b.aimNearest();
        if (f === 12) b.tap('f');
        if (f > 26 && f % 9 === 0) b.click();
      },
    },
  ],
  wizard: [
    { // two chained blinks, each landing in a pack of skeletons, then a bolt
      map: 'castle', seed: 8, hero: [130, 205], skip: 12, steps: 96,
      play(f, b) {
        if (f === 0) { b.pack('normal', 9, 216, 0, 34); b.pack('normal', 12, 425, 10, 40); }
        b.run(f < 60 ? 0 : -1, f % 16 < 8 ? -1 : 1);
        if (f < 60) b.aim(600, 0); else b.aimNearest();
        if (f === 26 || f === 52) b.tap('Shift');
        if (f === 62) b.click();
      },
    },
    { // Lightning Storm with the swarm on top of him
      map: 'forest', seed: 8, hero: [300, 200], skip: 40, steps: 84,
      play(f, b) {
        if (f === 0) b.swarm('crow', 30, 210, 430);
        b.run(f % 40 < 20 ? 1 : -1, f % 26 < 13 ? 1 : -1);
        b.aimNearest();
        if (f === 34) b.click();
        if (f === 72) { b.rightDown(); b.rightUp(); }
      },
    },
    { // VORTEX: drags the wave to one point and collapses
      siege: 4, view: 445, seed: 4, hero: [105, 200], skip: 20, steps: 120,
      play(f, b) {
        if (f === 0) for (const dx of [220, 300, 380, 460, 540]) b.pack('normal', 8, dx, 0, 130);
        b.run(0, f % 40 < 20 ? -1 : 1);
        b.aim(250, 0);
        if (f === 20) b.tap('f');
      },
    },
  ],
  knight: [
    { // spear thrusts, in contact
      map: 'forest', seed: 8, hero: [270, 200], skip: 50, steps: 105,
      play(f, b) {
        if (f === 0) b.swarm('crow', 26, 200, 430);
        b.runToNearest();
        b.aimNearest();
        b.click();
      },
    },
    { // charge, then the chained whirlwind swing
      map: 'castle', seed: 8, hero: [90, 210], skip: 24, steps: 105,
      play(f, b) {
        if (f === 0) for (const dx of [240, 330, 420, 520]) b.pack('normal', 7, dx, 0, 45);
        if (f < 36) b.aimPack();
        if (f === 2) b.press('Shift');
        if (f === 36) b.release('Shift');
        if (f === 76) b.tap('Shift');
      },
    },
    { // EARTHSHATTER through the flock and into the Crow King
      map: 'forest', boss: 330, seed: 8, hero: [90, 200], skip: 2, steps: 90,
      play(f, b) {
        if (f === 0) {
          for (const dx of [140, 210, 280, 350]) b.pack('crow', 6, dx, 0, 34);
          b.swarm('crow', 12, 300, 420);
        }
        b.run(1, 0);
        if (f < 20) b.aimBoss(); else b.aimNearest();
        if (f === 12) b.tap('f');
        if (f > 40) b.click();
      },
    },
  ],
  ranger: [
    { // volleys at a dead run
      map: 'forest', seed: 8, hero: [90, 230], skip: 30, steps: 105,
      play(f, b) {
        if (f === 0) for (const [dx, dy] of [[260, -120], [300, 120], [420, -60], [520, 60]]) b.pack('crow', 7, dx, dy, 60);
        b.run(1, f % 60 < 30 ? -1 : 1);
        b.aimNearest();
        b.click();
      },
    },
    { // the net pins a pack, then a bolt sets the satchel off on it
      map: 'castle', seed: 8, hero: [130, 210], skip: 48, steps: 96,
      play(f, b) {
        if (f === 0) b.pack('normal', 16, 455, 0, 55);
        if (f === 30) { b.rightDown(); b.rightUp(); }
        b.run(0, f % 40 < 20 ? -1 : 1);
        b.aimPack();
        if (f === 2) b.press('q');
        if (f === 64) b.release('q');
        if (f > 84) b.click();
      },
    },
    { // HARPOON: hits the Crow King and reels him over
      map: 'forest', boss: 450, seed: 8, hero: [70, 180], skip: 2, steps: 99,
      play(f, b) {
        if (f === 0) for (const [dx, dy] of [[60, 230], [200, 250], [380, 240], [480, 200], [560, -60]]) b.pack('crow', 6, dx, dy, 40);
        b.run(1, f % 30 < 15 ? -1 : 1);
        if (f < 42) b.aimBoss(20); else b.aimNearest();
        if (f === 14) b.tap('f');
        else if (f > 44) b.click();
      },
    },
  ],
  sapper: [
    { // a pile of three, set off early by the combo shot
      map: 'castle', seed: 8, hero: [160, 210], skip: 14, steps: 93,
      play(f, b) {
        if (f === 0) for (const dx of [290, 370, 450]) b.pack('normal', 8, dx, 0, 60);
        b.run(f % 40 < 20 ? -1 : 1, 0);
        b.aim(300, 0);
        b.holdFire(f < 24);
        if (f === 30) b.tap('Shift');
      },
    },
    { // barrage fan into the swarm, and a charge after it
      map: 'forest', seed: 8, hero: [200, 200], skip: 42, steps: 87,
      play(f, b) {
        if (f === 0) for (const [dx, dy] of [[260, -60], [280, 60], [380, 0], [460, 40]]) b.pack('crow', 8, dx, dy, 70);
        b.run(0, f % 40 < 20 ? -1 : 1);
        b.aimPack();
        if (f === 54) { b.rightDown(); b.rightUp(); }
        if (f === 62) b.click();
      },
    },
    { // CARPET BOMB down the bastion
      siege: 4, view: 445, seed: 4, hero: [75, 200], skip: 10, steps: 120,
      play(f, b) {
        if (f === 0) for (const dx of [200, 320, 440, 560]) b.pack('normal', 8, dx, 0, 70);
        b.run(0, f % 40 < 20 ? -1 : 1);
        b.aim(400, 0);
        if (f === 20) b.tap('f');
      },
    },
  ],
};

/** Runs in the page before the game: a clock that moves only when told to. */
function takeOverTime() {
  let now = 0, frame = [], timers = [];
  performance.now = () => now;
  window.requestAnimationFrame = (fn) => frame.push(fn);
  window.setTimeout = (fn, ms = 0) => timers.push({ fn, at: now + ms });
  window.AudioContext = undefined;
  localStorage.setItem('crow_archer_v1', '{}');   // a returning player: no key hints over the hero
  // mulberry32, so a seed names one exact take. Replaced before the game loads,
  // because the siege keeps the Math.random it finds then.
  let a = 0;
  window.seedRandom = (seed) => { a = seed; };
  Math.random = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  window.tick = () => {
    now += 1000 / 60;
    const due = timers.filter((t) => t.at <= now);
    timers = timers.filter((t) => t.at > now);
    for (const t of due) t.fn();
    const run = frame;
    frame = [];
    for (const fn of run) fn(now);
  };
}

/** Runs in the page once per shot: stages it and leaves `playSteps` behind. */
function stage({ hero, shot, play, width, height }) {
  const g = window.__game, c = g.config();
  window.seedRandom(shot.seed);
  g.pick(hero);
  if (shot.siege) window.siege(shot.siege);
  else { g.setMode('waves'); g.pickMap(shot.map); g.go('playing'); }

  // The crop hangs from the top wall, where the kill streaks are announced.
  const view = { x: shot.view ?? (c.canvasW - width) / 2, y: 0 };
  const p = g.player();

  /** The nearest spot to (x, y) that a body fits in, so nobody starts in a rock. */
  const openSpot = (x, y) => {
    for (let r = 0; r < 200; r += 8) {
      for (let a = 0; a < 6.28; a += 0.5) {
        const at = { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
        if (g.fits(at.x, at.y)) return at;
      }
    }
    throw new Error(`no open ground near ${x}, ${y}`);
  };
  Object.assign(p, openSpot(view.x + shot.hero[0], view.y + shot.hero[1]));
  const start = { x: p.x, y: p.y };

  if (!shot.siege) g.crows().length = 0;
  if (shot.boss) {
    g.spawnBossNow(1);
    g.go('boss_fight');
    // Already circling and open to hits, as he is once his opening shield drops.
    Object.assign(g.boss(), { bstate: 'orbit', orbitAngle: 0, x: p.x + shot.boss, y: p.y, orbitRadius: shot.boss, shield: false, shieldPhase: 'open', shieldTimer: 5 });
  }
  g.setUltimateSlot(g.ULTIMATE_SLOT.FIRST);
  g.setUltimateCD(0);
  g.setMomentum(1);

  const canvas = document.getElementById('game');
  const key = (type, k) => document.dispatchEvent(new KeyboardEvent(type, { key: k, code: k, bubbles: true }));
  const button = (type, n) => canvas.dispatchEvent(new MouseEvent(type, { button: n, bubbles: true }));
  const foes = () => [...g.crows(), ...g.skeletons(), ...g.soldiers()].filter((e) => !e.frozen);
  const gap = (e) => Math.hypot(e.x - p.x, e.y - p.y);
  const nearest = () => foes().sort((a, b) => gap(a) - gap(b))[0];
  const aimWorld = (x, y) => {
    const r = canvas.getBoundingClientRect();
    window.dispatchEvent(new MouseEvent('mousemove', {
      clientX: r.left + (x * r.width) / c.canvasW,
      clientY: r.top + ((y + c.hudHeight) * r.height) / c.canvasH,
    }));
  };
  let bossWas = { ...g.boss() };
  const held = new Set();
  const hold = (k, down) => {
    if (down === held.has(k)) return;
    if (down) held.add(k); else held.delete(k);
    key(down ? 'keydown' : 'keyup', k);
  };

  const foe = (kind, x, y) => {
    if (kind === 'crow') g.spawnCrow(); else g.spawnSkeleton(kind);
    const at = openSpot(x, y);
    Object.assign((kind === 'crow' ? g.crows() : g.skeletons()).at(-1), at, { baseY: at.y, state: 'aggro', aggroTimer: 9 });
  };

  const pad = {
    /** n foes of a kind, already hunting, around a point given from the hero's start. */
    pack(kind, n, dx, dy, spread) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * spread;
        foe(kind, start.x + dx + Math.cos(a) * r, start.y + dy + Math.sin(a) * r);
      }
    },
    /** n foes closing in from all round, between two distances. */
    swarm(kind, n, from, to) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.28 * 5, r = from + ((to - from) * i) / n;
        foe(kind, start.x + Math.cos(a) * r, Math.max(c.tileSize * 1.5, start.y + Math.sin(a) * r));
      }
    },
    run(dx, dy) {
      hold('ArrowLeft', dx < 0); hold('ArrowRight', dx > 0);
      hold('ArrowUp', dy < 0); hold('ArrowDown', dy > 0);
    },
    runToNearest() {
      const e = nearest();
      if (e) pad.run(Math.abs(e.x - p.x) > 20 ? e.x - p.x : 0, Math.abs(e.y - p.y) > 20 ? e.y - p.y : 0);
    },
    /** Aims at a point given from the hero's start. */
    aim: (dx, dy) => aimWorld(start.x + dx, start.y + dy),
    aimNearest() { const e = nearest(); if (e) aimWorld(e.x, e.y); },
    /** Aims at the foe with the most others around it. */
    aimPack() {
      const all = foes();
      const crowd = (e) => all.filter((o) => Math.hypot(o.x - e.x, o.y - e.y) < 70).length;
      const e = all.sort((a, b) => crowd(b) - crowd(a))[0];
      if (e) aimWorld(e.x, e.y);
    },
    /** Aims at the Crow King, or where he will be in `lead` steps. */
    aimBoss(lead = 0) {
      const e = g.boss();
      if (!e) return;
      aimWorld(e.x + (e.x - bossWas.x) * lead, e.y + (e.y - bossWas.y) * lead);
      bossWas = { x: e.x, y: e.y };
    },
    click() { button('mousedown', 0); button('mouseup', 0); },
    holdFire: (down) => hold(' ', down),
    rightDown: () => button('mousedown', 2),
    rightUp: () => button('mouseup', 2),
    press: (k) => key('keydown', k),
    release: (k) => key('keyup', k),
    tap(k) { key('keydown', k); key('keyup', k); },
  };

  const bot = (0, eval)(`({ ${play} }).play`);
  const cut = document.createElement('canvas');
  cut.width = width; cut.height = height;
  let f = 0;
  window.playSteps = (n) => {
    for (let i = 0; i < n; i++) { g.healHero(); bot(f++, pad); window.tick(); }
    const { state } = g.pulse();
    if (state !== 'playing' && state !== 'boss_fight') throw new Error(`the run left the field: ${state}`);
  };
  window.grab = () => {
    cut.getContext('2d').drawImage(canvas, -view.x, -(view.y + c.hudHeight));
    return cut.toDataURL('image/png').split(',')[1];
  };
}

async function shoot(page, url, hero, shot, dir, firstFrame) {
  await page.goto(url);
  const { play, ...rest } = shot;
  await page.evaluate(stage, { hero, shot: rest, play: play.toString(), width: WIDTH, height: HEIGHT });
  await page.evaluate((n) => window.playSteps(n), shot.skip);
  const frames = Math.round(shot.steps / STEPS_PER_FRAME);
  for (let i = 0; i < frames; i++) {
    const png = await page.evaluate((n) => { window.playSteps(n); return window.grab(); }, STEPS_PER_FRAME);
    writeFileSync(join(dir, `${String(firstFrame + i).padStart(4, '0')}.png`), png, 'base64');
  }
  return frames;
}

function encode(dir, gif) {
  const input = ['-v', 'error', '-y', '-framerate', String(FPS), '-i', join(dir, '%04d.png')];
  const palette = join(dir, 'palette.png');
  execFileSync('ffmpeg', [...input, '-vf', 'palettegen=stats_mode=diff:max_colors=56', palette]);
  execFileSync('ffmpeg', [...input, '-i', palette, '-lavfi',
    'paletteuse=dither=none:diff_mode=rectangle', '-loop', '0', gif]);
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { build: { type: 'string', default: 'dist/index.html' }, out: { type: 'string', default: 'gifs' } },
});
const heroes = positionals.length ? positionals : Object.keys(SHOTS);
const unknown = heroes.find((h) => !SHOTS[h]);
if (unknown) throw new Error(`no shots for "${unknown}"; pick from ${Object.keys(SHOTS).join(', ')}`);

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1760, height: 1104 } });
  page.on('pageerror', (e) => { throw e; });
  await page.addInitScript(takeOverTime);
  const url = pathToFileURL(resolve(values.build)).href;
  for (const hero of heroes) {
    const dir = join(values.out, 'frames', hero);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    let count = 0;
    for (const shot of SHOTS[hero]) count += await shoot(page, url, hero, shot, dir, count);
    const gif = join(values.out, `hero-${hero}.gif`);
    encode(dir, gif);
    console.log(`${gif}  ${(count / FPS).toFixed(2)}s  ${(statSync(gif).size / 1e6).toFixed(2)} MB`);
  }
} finally {
  await browser.close();
}

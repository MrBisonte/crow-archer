#!/usr/bin/env node
/**
 * Records the README's gameplay GIF from the built game.
 *
 *   npm run build && node scripts/gameplay-gif.mjs [--game dist/index.html] [--out media/gameplay.gif]
 *                                                  [--frames <dir>] [--only <shot>,<shot>]
 *
 * Needs ffmpeg on the PATH and Playwright with a Chromium. Neither is a
 * dependency of this repo: set NODE_PATH to wherever Playwright is installed.
 * Relative paths are read from the current directory, which is meant to be the
 * repo root.
 *
 * The shots are tuned to their seeds. After a change to the game, look at the
 * GIF, and change the `seed` of a shot that no longer shows its moment.
 *
 * Nothing here runs in real time. The page's clocks, its frame callbacks and
 * Math.random are replaced before the game loads, so a frame is captured when
 * this script asks for one, a slow machine records the same GIF as a fast one,
 * and the same seeds give the same fight. The game itself is untouched: every
 * frame is its own canvas after its own simulation step.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { chromium } = createRequire(import.meta.url)('playwright');

const FPS = 20;
const WIDTH = 640, HEIGHT = 360;
const COLOURS = 80;
const SIM_HZ = 60;

/**
 * The reel, in order. For each shot:
 *   hero   who is played
 *   seed   the map, the spawns and every roll
 *   crop   the part of the 1760x1104 canvas that is kept: [x, y, width], always 16:9
 *   lead   sim steps played before the first kept frame, so a cut opens in the action
 *   secs   how long the shot lasts on screen
 *   setup  runs once in the page, reaches the state
 *   play   runs in the page before every sim step; `t` is seconds since the
 *          first kept frame, so it is negative during the lead
 * `g` is the game's window.__game and `bot` is the page-side helper below.
 */
const SHOTS = [
  {
    // Forest, waves: ARROW RAIN comes down on a closing swarm.
    name: 'swarm', hero: 'archer', seed: 3, crop: [560, 0, 640], lead: 28, secs: 1.6,
    setup: (g, bot) => {
      bot.start('waves', 'forest');
      bot.place(700, 200);
      bot.spawn(22, () => g.spawnCrow());
      bot.gather(g.crows(), { x: 1040, y: 190 }, 170);
    },
    play: (g, bot, t) => {
      bot.fight({ keep: 110, home: { x: 700, y: 180 } });
      if (bot.at(t, -0.2)) bot.ultimate('second', { x: 890, y: 185 });
    },
  },
  {
    // Castle: THE BEAM swept once round through a ring of skeletons.
    name: 'beam', hero: 'wizard', seed: 7, crop: [560, 300, 640], lead: 12, secs: 1.8,
    setup: (g, bot) => {
      bot.start('brawl', 'forest');
      g.generateMap('castle');
      bot.place(880, 430, 90);
      bot.spawn(24, () => g.spawnSkeleton('normal'));
      bot.gather(g.skeletons(), g.player(), 330, 0.6);
    },
    play: (g, bot, t) => {
      bot.sweepTo(bot.nearest(g.skeletons()), 0.07);
      if (bot.at(t, -0.1)) bot.ultimate('second');
    },
  },
  {
    // Cavern: CARPET BOMB down a column of the garrison.
    name: 'carpet', hero: 'sapper', seed: 5, crop: [500, 290, 640], lead: 32, secs: 1.3,
    setup: (g, bot) => {
      bot.start('waves', 'cavern');
      bot.place(560, 480);
      bot.spawn(16, () => g.spawnSoldier('spearman'));
      bot.gather(g.soldiers(), { x: 900, y: 440 }, 140);
    },
    play: (g, bot, t) => {
      bot.fight({ keep: 170, home: { x: 570, y: 470 } });
      if (bot.at(t, 0)) bot.ultimate('first', { x: 950, y: 430 });
    },
  },
  {
    // Maze: a whirlwind through a pack of rats, by torchlight.
    name: 'maze', hero: 'knight', seed: 13, crop: [125, 104, 640], lead: 44, secs: 1.55,
    setup: (g, bot) => {
      bot.start('brawl', 'forest');
      g.generateMap('maze');
      const torch = g.maze().torches[1];
      bot.place(torch.x, torch.y);
      bot.spawn(22, () => g.spawnSkeleton('rat'));
      bot.gather(g.skeletons(), torch, 260, 0.45);
      g.keys().e = true;
    },
    play: (g, bot, t) => {
      bot.fight({ keep: 0, home: bot.nearest() ?? g.player() });
      if (bot.at(t, 0)) g.secondary();
    },
  },
  {
    // The Crow King breaks in on a ranger already running.
    name: 'king-enters', hero: 'ranger', seed: 11, crop: [630, 250, 1056], lead: 124, secs: 0.75,
    setup: (g, bot) => {
      bot.start('brawl', 'forest');
      bot.place(1250, 480);
      bot.spawn(10, () => g.spawnCrow());
      bot.gather(g.crows(), { x: 1150, y: 400 }, 250);
      g.go('boss_entrance');
    },
    play: (g, bot) => { bot.fight({ keep: 160, home: { x: 1200, y: 480 }, at: g.boss() ?? bot.nearest() }); },
  },
  {
    // The end of the fight with him: volleys into his crows, his shield drops,
    // he dives, and HARPOON meets him.
    name: 'king-fight', hero: 'ranger', seed: 11, crop: [560, 270, 640], lead: 36, secs: 1.5,
    setup: (g, bot) => {
      bot.start('brawl', 'forest');
      bot.place(790, 400);
      bot.spawn(8, () => g.spawnCrow());
      bot.gather(g.crows(), { x: 1050, y: 330 }, 200);
      g.spawnBossNow(1);
      g.go('boss_fight');
      Object.assign(g.boss(), { bstate: 'orbit', orbitAngle: 0.25, hp: 2, shieldTimer: 1.05 });
    },
    play: (g, bot, t) => {
      g.setMomentum(1);
      const home = { x: 780 + 60 * Math.cos(t * 4), y: 410 + 60 * Math.sin(t * 4) };
      if (t < 0.4 || t > 0.6) bot.fight({ keep: 40, home, at: bot.nearest(g.crows()) });
      else bot.aim(g.boss());
      if (bot.at(t, 0.5)) bot.ultimate('first', g.boss());
    },
  },
  {
    // Bastion, wave nine: the retinue holds the line and THE LEAP finishes its boss.
    name: 'siege', hero: 'knight', seed: 9, crop: [200, 320, 640], lead: 162, secs: 1.55,
    setup: (g, bot) => {
      window.siege(9);
      bot.place(420, 450);
    },
    play: (g, bot, t) => {
      if (bot.at(t, -1.2)) bot.gather([...g.soldiers(), g.boss()], { x: 560, y: 460 }, 130);
      bot.fight({ keep: 0, home: t < 0.6 ? bot.nearest(g.soldiers()) ?? g.boss() : g.boss() });
      if (bot.at(t, 0.6)) { g.boss().hp = 1; bot.ultimate('second', g.boss()); }
    },
  },
];

/** Runs in the page before the game: hands its clock and its dice to this script. */
function takeTheClock() {
  let now = 1000;
  let queue = [];
  performance.now = () => now;
  Date.now = () => now;
  window.requestAnimationFrame = (fn) => queue.push(fn);
  // Timers too: a late sound rolls Math.random, which would shift every roll after it.
  let timers = [];
  let lastId = 0;
  window.setTimeout = (fn, ms = 0) => { timers.push({ id: ++lastId, fn, when: now + ms }); return lastId; };
  window.clearTimeout = (id) => { timers = timers.filter((t) => t.id !== id); };
  window.__pump = (ms) => {
    now += ms;
    const rung = timers.filter((t) => t.when <= now);
    timers = timers.filter((t) => t.when > now);
    for (const t of rung) t.fn();
    const due = queue;
    queue = [];
    for (const fn of due) fn(now);
  };
  window.__seed = (seed) => {
    let a = seed;
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
    };
  };
  window.__seed(1);
}

/** Runs in the page after the game: the hands on the keys and the mouse. */
function installBot() {
  const g = window.__game;
  const { hudHeight, canvasW, canvasH } = g.config();
  const WALK = [['ArrowUp', 0, -1], ['ArrowDown', 0, 1], ['ArrowLeft', -1, 0], ['ArrowRight', 1, 0]];
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // Whether a press would fire, so the bot never earns a refusal on screen.
  const LOADED = {
    archer: () => g.inv().arrows > 0 && g.arrows().length < g.config().maxArrowsInFlight,
    ranger: () => g.inv().arrows > 0 && g.crossbow().reload <= 0,
    wizard: () => g.focus().spendable > 0,
    knight: () => g.waits().spear <= 0,
    sapper: () => g.sapperChargeCD() <= 0,
  };

  const bot = {
    crop: null,
    start(mode, map) {
      g.setMode(mode);
      g.pickMap(map);
      g.go('playing');
    },
    /** Stands the hero on the open tile nearest to a point, with `room` px free around him. */
    place(x, y, room = 0) {
      const spots = [];
      for (let dx = -160; dx <= 160; dx += 32) for (let dy = -160; dy <= 160; dy += 32) spots.push({ x: x + dx, y: y + dy });
      Object.assign(g.player(), spots.filter((s) => bot.open(s, room)).sort((a, b) => near(a, { x, y }) - near(b, { x, y }))[0]);
    },
    open({ x, y }, room) {
      for (let dx = -room; dx <= room; dx += 16) for (let dy = -room; dy <= room; dy += 16) if (!g.fits(x + dx, y + dy)) return false;
      return true;
    },
    /** `n` more foes from the game's own spawner. */
    spawn(n, one) { for (let i = 0; i < n; i++) one(); },
    /** Brings foes together round `at`, between `inner` and 1 times `radius`, already hunting. */
    gather(foes, at, radius, inner = 0.2) {
      const { x, y } = at;
      for (const foe of foes) {
        for (let tries = 0; tries < 80; tries++) {
          const turn = Math.random() * Math.PI * 2, r = radius * (inner + (1 - inner) * Math.random());
          Object.assign(foe, { x: x + Math.cos(turn) * r, y: y + Math.sin(turn) * r });
          if (g.fits(foe.x, foe.y)) break;
        }
        if (g.crows().includes(foe)) Object.assign(foe, { state: 'aggro', aggroTimer: 9 });
      }
    },
    middle(list) {
      const mean = (axis) => list.reduce((sum, foe) => sum + foe[axis], 0) / list.length;
      return { x: mean('x'), y: mean('y') };
    },
    /** True on the one step that reaches `when`. */
    at: (t, when) => t >= when - 1e-6 && t < when + 1 / 60 - 1e-6,
    foes() {
      const boss = g.boss();
      return [...g.crows(), ...g.skeletons(), ...g.soldiers(), ...(boss && boss.bstate !== 'dead' ? [boss] : [])];
    },
    nearest(list = bot.foes()) {
      return [...list].sort((a, b) => near(a, g.player()) - near(b, g.player()))[0];
    },
    /** Swings the aim toward a foe, `most` radians a step, the way a wrist does. */
    sweepTo(foe, most) {
      const p = g.player();
      const turn = Math.atan2(foe.y - p.y, foe.x - p.x) - p.aimAngle;
      const angle = p.aimAngle + Math.max(-most, Math.min(most, Math.atan2(Math.sin(turn), Math.cos(turn))));
      bot.aim({ x: p.x + Math.cos(angle) * 200, y: p.y + Math.sin(angle) * 200 });
    },
    aim(at) { if (at) Object.assign(g.mouse(), { x: at.x, y: at.y + hudHeight }); },
    walk(dx, dy) { for (const [key, x, y] of WALK) g.keys()[key] = x * dx + y * dy > 0.3; },
    /** Steps the way that best holds `keep` px from the foes and stays round `home`. */
    dodge(keep, home) {
      const p = g.player();
      let best = { cost: Infinity, dx: 0, dy: 0 };
      for (let i = 0; i < 8; i++) {
        const dx = Math.cos((i * Math.PI) / 4), dy = Math.sin((i * Math.PI) / 4);
        if (![12, 24, 40].every((d) => g.fits(p.x + dx * d, p.y + dy * d))) continue;
        const to = { x: p.x + dx * 40, y: p.y + dy * 40 };
        if (!bot.inShot(to)) continue;
        let cost = near(to, home) / 200 - (dx * bot.heading.dx + dy * bot.heading.dy) * 0.35;
        for (const foe of bot.foes()) cost += Math.max(0, keep - near(to, foe)) / 40;
        if (cost < best.cost) best = { cost, dx, dy };
      }
      bot.heading = best;
      bot.walk(best.dx, best.dy);
    },
    heading: { dx: 1, dy: 0 },
    inShot({ x, y }) {
      const [left, top, width] = bot.crop;
      return x > left && x < left + width && y > top && y + hudHeight + 16 < top + (width * 9) / 16;
    },
    /** Keep moving, aim at the nearest foe (or `at`), and never let go of the trigger. */
    fight({ keep = 150, home = { x: canvasW / 2, y: canvasH / 2 - 150 }, at = bot.nearest() } = {}) {
      bot.dodge(keep, home);
      bot.aim(at);
      if (LOADED[g.selectedChar()]()) g.shoot();
    },
    /** The F key with the ultimate charged. */
    ultimate(slot, at) {
      g.setUltimateSlot(slot);
      g.setUltimateCD(0);
      bot.aim(at);
      g.stepSim(1);
      g.special('key');
    },
  };
  window.__bot = bot;
}

const { values: args } = parseArgs({
  options: {
    game: { type: 'string', default: 'dist/index.html' },
    out: { type: 'string', default: 'media/gameplay.gif' },
    frames: { type: 'string' },
    only: { type: 'string' },
  },
});

function ffmpeg(...params) {
  const run = spawnSync('ffmpeg', ['-v', 'error', '-y', ...params], { stdio: 'inherit' });
  if (run.status !== 0) throw new Error(`ffmpeg failed: ${params.join(' ')}`);
}

/** Plays one shot in a fresh page and writes its frames into `dir`. */
async function record(browser, shot, dir) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.addInitScript(takeTheClock);
  // A returning player with the weather off: no first-run key hints over the
  // hero, and no drifting leaves for the GIF to store in every frame.
  await page.addInitScript(() => {
    localStorage.setItem('crow_archer_v1', '{}');
    localStorage.setItem('crow_archer_pace_v1', 'fast');
    localStorage.setItem('crow_archer_weather_v1', 'off');
  });
  await page.goto(pathToFileURL(resolve(args.game)).href);
  await page.evaluate(installBot);
  await page.evaluate(`(() => {
    const g = window.__game, bot = window.__bot;
    window.__seed(${shot.seed});
    g.pick('${shot.hero}');
    bot.crop = ${JSON.stringify(shot.crop)};
    (${shot.setup})(g, bot);
    const play = ${shot.play};
    let step = -${shot.lead};
    window.__advance = (until) => {
      for (; step < until; step++) {
        g.healHero();
        play(g, bot, step / ${SIM_HZ});
        window.__pump(1000 / ${SIM_HZ});
      }
      return document.getElementById('game').toDataURL('image/png');
    };
  })()`);
  const count = Math.round(shot.secs * FPS);
  for (let i = 0; i < count; i++) {
    const png = await page.evaluate((until) => window.__advance(until), Math.round((i * SIM_HZ) / FPS) + 1);
    writeFileSync(join(dir, `${shot.name}-${String(i).padStart(3, '0')}.png`), Buffer.from(png.split(',')[1], 'base64'));
  }
  console.log(shot.name, count, 'frames', JSON.stringify(await page.evaluate(() => window.__game.pulse())));
  await page.close();
}

const only = args.only?.split(',');
const shots = SHOTS.filter((s) => !only || only.includes(s.name));
const work = args.frames ? resolve(args.frames) : mkdtempSync(join(tmpdir(), 'gameplay-gif-'));
mkdirSync(work, { recursive: true });

const browser = await chromium.launch();
for (const shot of shots) await record(browser, shot, work);
await browser.close();

// Every shot is cropped on its own, then the whole reel shares one small palette.
// No dither and few colours: that is what keeps the file small and the pixels flat.
const inputs = shots.flatMap((s) => ['-framerate', String(FPS), '-i', join(work, `${s.name}-%03d.png`)]);
const crops = shots.map(({ crop: [x, y, w] }, i) =>
  `[${i}:v]crop=${w}:${(w * 9) / 16}:${x}:${y},scale=${WIDTH}:${HEIGHT}:flags=area[s${i}];`);
ffmpeg(...inputs, '-filter_complex',
  `${crops.join('')}${shots.map((_, i) => `[s${i}]`).join('')}concat=n=${shots.length},split[a][b];`
  + `[a]palettegen=max_colors=${COLOURS}:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`,
  '-loop', '0', resolve(args.out));
if (!args.frames) rmSync(work, { recursive: true });
console.log(`${args.out}: ${statSync(resolve(args.out)).size} bytes`);

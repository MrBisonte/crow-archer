# CROW ARCHER

[![CI](https://github.com/MrBisonte/crow-archer/actions/workflows/ci.yml/badge.svg)](https://github.com/MrBisonte/crow-archer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/MrBisonte/crow-archer)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)

```
  ██████╗██████╗  ██████╗ ██╗    ██╗
 ██╔════╝██╔══██╗██╔═══██╗██║    ██║
 ██║     ██████╔╝██║   ██║██║ █╗ ██║
 ██║     ██╔══██╗██║   ██║██║███╗██║
 ╚██████╗██║  ██║╚██████╔╝╚███╔███╔╝
  ╚═════╝╚═╝  ╚═╝ ╚═════╝  ╚══╝╚══╝
        A R C H E R
```

> _Trying to implement structure, standards and design principles against my own vibecoded madness._

What the build refuses, and what it leaves to the author, is one table in the [working rules](CLAUDE.md#what-is-enforced-mechanically-and-what-is-not).

Survive the flock, kill the Crow King, then the two dark bosses waiting in his castle, then the warden of the labyrinth beneath it. Hold the bastion at the end of it all. A browser game on HTML5 Canvas and the Web Audio API, every sound synthesized at runtime, built to one self-contained HTML file.

Five heroes, each with an ultimate, a talent tree, and a shop of their own. [The manual](https://mrbisonte.github.io/crow-archer/manual.html) is the place to start if you just want to play.

Recorded runs are the source of the telemetry data for [flightdeck](https://github.com/MrBisonte/flightdeck), a data pipeline over real play.

![Gameplay: the Archer shoots into a crow swarm as the kill streak climbs, sends a power shot through a line of crows, blows up a flock with dynamite, meets the Crow King's entrance, and kills him with a fire arrow](media/gameplay.gif)

- [Play](#play)
- [Record a run](#record-a-run)
- [Multiplayer](#multiplayer)
- [Controls](#controls)
- [Characters](#characters)
- [Docs](#docs)
- [License](#license)

## Play

**Single-player, in your browser.** [Play now on GitHub Pages](https://mrbisonte.github.io/crow-archer/): a static page, no server, nothing to install. Or [download `crow-archer.html`](https://github.com/MrBisonte/crow-archer/releases/latest/download/crow-archer.html) from the [latest release](https://github.com/MrBisonte/crow-archer/releases/latest) and play offline; every dependency is inlined, so it runs with the network off. The download is the last tagged release, so it can be older than the browser build.

**Multiplayer, on the live server.** [Play at crow-archer.fly.dev](https://crow-archer.fly.dev/). It is a live shared server, and a small one at about ten rooms, so it is online while you play. See [Multiplayer](#multiplayer) for how a room works, or run your own from source below.

The character screen also picks a difficulty: three rungs, the same crows on each, a faster chase as you climb. The top rung is the original tuning, with bosses who are harder to predict.

**Private by default.** A single-player game sends nothing unless the URL includes `?rec=1`, which turns on a diagnostic recorder; see [Record a run](#record-a-run). No ads, no account, no outside trackers. A multiplayer match is played on the game server, so it sends your player name and your inputs there.

To run either from source:

```
npm install
npm run dev
```

`npm run dev` alone serves single-player. Multiplayer additionally needs `npm run server`, covered below.

`npm run build` writes `dist/index.html`, which is gitignored. Releases are built by CI from the tagged commit and attached as `crow-archer.html`, so what people download is never a stale local copy: `git tag vX.Y.Z && git push --tags` is the whole publish step.

## Record a run

Add `?rec=1` to the address, or [play with the recorder on](https://mrbisonte.github.io/crow-archer/?rec=1). The page shows a notice and a code, then posts gameplay beats to the project's server, keyed only by an id minted for the page load. A recording holds no name. It does hold the browser's user agent string; [the hello record](docs/playbooks/monitored-playtest.md#hello) lists every field.

The play is published on [flightdeck](https://github.com/MrBisonte/flightdeck), and [its site](https://mrbisonte.github.io/flightdeck/) shows it after the daily copy. To delete a recording, open an [issue](https://github.com/MrBisonte/flightdeck/issues) with the code the page shows.

## Multiplayer

A deathmatch for two to four players, from 1v1 to 2v2, on a fresh generated map every match. The lobby also offers co-op, which has nothing to fight in it: pick deathmatch.

1. Open the server's URL and press **M**.
2. One player presses **H** to host, which shows a four-letter code and a row that copies an invite link. Everyone else opens the link, or presses **J** and types the code.
3. Arrows and **Enter**, or the mouse, work every row. The host picks a map, a mode, and a win condition, everyone picks a hero and readies up, and the match starts.

To run it locally, use two terminals:

```
npm run server
npm run dev
```

Then open `http://localhost:8081`.

See the manual for [joining a game](docs/manual.md#joining-a-game), [deploying](docs/manual.md#deploying), and [playing on one network](docs/manual.md#playing-without-deploying).

## Controls

Arrow keys move and the mouse aims. **Space** or the left button attacks. The right button is the special. **F** is the special too, and fires the ultimate instead once it has charged. **Shift** is each hero's third ability. **Escape** pauses, and from the pause screen **I** opens the shop and **T** the talents.

[Keys](docs/manual.md#keys) in the manual is the one home for every binding, and a test holds that table to the game. The Controls screen changes most of them.

## Characters

| | weapon | body | rhythm |
|---|---|---|---|
| **Archer** | bow | middling health, quick | fastest shots, weakest hit: about seven to kill the Crow King |
| **Wizard** | staff | frailest, slow | hardest single hit, bolts that steer toward whoever is nearest |
| **Knight** | spear | most health, slowest | nothing at range; a thrust that lands twice per swing |
| **Ranger** | crossbow | frail, quickest | three smaller, weaker bolts per shot, each an independent hit; a net that pins a group |
| **Sapper** | powder charge | middling health, quick | slowest throw, thrown at a place: it bounces, fuses, and blasts an area |

<p>
<img src="media/hero-archer.gif" width="49%" alt="The Archer shoots down crows closing in from every side, blows up a pack of skeletons with dynamite, then fires one shot through a whole line of crows">
<img src="media/hero-wizard.gif" width="49%" alt="The Wizard blinks twice into a pack of skeletons, drops a flock of crows with a lightning storm, then opens a black vortex that drags skeletons in">
<img src="media/hero-knight.gif" width="49%" alt="The Knight spears crows in close contact, charges through a column of skeletons, then splits the ground with a glowing crack">
<img src="media/hero-ranger.gif" width="49%" alt="The Ranger fires three-bolt volleys on the run, pins a pack of skeletons under a net and blows it up with a satchel, then harpoons the Crow King and is pulled across the field">
<img src="media/hero-sapper.gif" width="49%" alt="The Sapper sets off three powder charges as a chain explosion, blasts a flock of crows, then rolls a carpet of explosions across the bastion">
</p>

See the [manual](docs/manual.md#characters) for the full kit of each: primary, special, and pickups, and [balance](docs/balance.md#character-stats) for the exact numbers.

## Docs

| Doc | For |
|---|---|
| [Game manual](docs/manual.md) | Full character kits, systems, map, bosses, game loop, keys, hosting and deploying |
| [Balance](docs/balance.md) | Character stats, boss health, and the one dial that relates them |
| [Talents](docs/talents.md) | Per-character trees, mastery, the rite, the shop, LAST STAND, and the reset |
| [Architecture](docs/architecture.md) | Tech stack, dependencies, netcode, design patterns, the console verbs |
| [Playbooks](docs/playbooks/README.md) | What building this game has cost: one file per kind of work |
| [Monitored playtests](docs/playbooks/monitored-playtest.md) | The flight recorder: wire format, record kinds, the four clocks, and how to read a log |
| [Contributing](AGENTS.md) | Setup, branching, and where each rule lives, for humans and agents |
| [Working rules](CLAUDE.md) | Contributing: the traps this codebase has already fallen into, and what is mechanically enforced |

## License

[MIT](LICENSE)

# Crumblecrag

Beetle mortars, crumbling hills, and a fickle evening wind.

Crumblecrag is a turn-based artillery game that runs in the browser. Two to six beetles, each with a mortar on its back, take turns lobbing shells across a landscape that breaks apart as you play. Craters collapse, loose dirt tumbles down, and beetles who lose their footing fall and get bruised. The last beetle standing wins the round, and the money you earn buys better shells for the next one.

It is plain HTML, CSS and JavaScript with no build step and nothing to install.

## Play it

- **On your computer:** open `index.html` in any modern browser. Double-clicking the file works.
- **On the web:** turn on GitHub Pages (below) and share the link.

## How to play

1. On the setup screen, pick 2 to 6 beetles. Each one is a human or a computer player. Several humans share one keyboard or screen and take turns.
2. Choose the number of rounds, starting money, wind, gravity, what happens at the map edges, and the kind of land.
3. On your turn, set the angle and power, choose a shell, and fire. Watch the wind in the top bar.
4. Between rounds, each human visits the shop. Computer players do their own shopping.
5. After the last round, the beetle with the most points wins.

### Controls

| Action | Keyboard | Mouse or touch |
| --- | --- | --- |
| Turn the barrel | Left and Right arrows (hold Shift for fine steps) | Drag on the battlefield from your beetle, or the Angle buttons |
| Change power | Up and Down arrows (hold Shift for fine steps) | Drag further from your beetle for more power, or the Power buttons |
| Change shell | Q and E, or Tab | Shell buttons |
| Fire | Space or Enter | Fire! button |
| Crawl (needs Nectar) | A and D | Crawl buttons |
| Pause | P or Esc | Pause button |
| Sound on or off | M | Sound button |

### Points and money

- Every point of damage you do to a rival earns 1 point and $30.
- Knocking a beetle out earns 50 points and $2,500.
- Winning a round earns 100 points and $5,000.
- Every beetle gets $1,000 at the end of each round.
- Hurting yourself costs $15 and half a point per point of damage.
- A hurt beetle can't fire as hard: full power needs full health.
- A round that drags on past 15 turns per beetle ends in a draw.

## The armoury

| Shell | Price | What it does |
| --- | --- | --- |
| Pebble Shot | Free, endless | A small pop. |
| Acorn Bomb | $1,800 for 5 | A solid all-rounder. |
| Meteor Melon | $6,500 for 2 | A huge crater. Keep it away from yourself. |
| Seed Scatter | $5,200 for 2 | Splits into five seeds at the top of its arc. |
| Pill Roller | $3,200 for 3 | Rolls downhill until it meets a wall or a beetle, then bursts. |
| Bouncing Berry | $2,600 for 3 | Bounces twice, then bursts. |
| Dirt Clod | $1,600 for 3 | Drops a heap of dirt. Build a wall, or bury a rival. |
| Burrower | $2,400 for 3 | Digs a long tunnel where it lands. Good for undermining a hill. |

## The general store

| Item | Price | What it does |
| --- | --- | --- |
| Leaf Shield | $3,500 | Soaks up 50 damage before your shell takes any. Holds up to 150. |
| Dandelion Puff | $1,200 for 2 | Each puff stops all damage from one fall. |
| Nectar Flask | $1,000 | Lets you crawl 80 steps along the ground. |

A buried beetle can always fire: the shot blasts its way out of the loose dirt.

## Computer players

| Skill | How they play |
| --- | --- |
| Rookie | Wild aim, ignores the wind, picks targets at random, buys whatever catches its eye. |
| Gunner | Decent aim, allows for some of the wind, goes for the nearest beetle. |
| Veteran | Good aim, reads the wind, picks on the weakest beetle and won't shell itself. |
| Ace | Deadly aim, reads the wind, finishes off whoever is closest to falling, and shops carefully. |

Every computer player gets a little more accurate each time it fires at the same target, as if it were watching where its shells land.

## Turn on GitHub Pages

1. On GitHub, open this repository and go to **Settings**, then **Pages**.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Pick the **main** branch and the **/ (root)** folder, then **Save**.
4. After a minute or two the game is live at `https://<your-user-name>.github.io/<repository-name>/`.

## Run the tests

The game rules have no page code in them, so they run under Node.js (version 18 or newer) with its built-in test runner:

```
npm test
```

The tests cover the landscape (generation, craters, dirt piles, tunnels and falling dirt), shell flight (gravity, wind, walls and what a shell hits), every shell's behaviour, damage, shields, falls, money and score, round flow, the shop, and the computer players' aiming, targeting and shopping. One test plays a whole game between four computer players.

## Files

| File | What it holds |
| --- | --- |
| `index.html`, `styles.css` | The page and its look. |
| `src/rng.js` | Seeded random numbers, so games and tests can be replayed. |
| `src/terrain.js` | The landscape: one cell per pixel, craters, dirt, tunnels and falling dirt. |
| `src/physics.js` | Shell flight, wind, walls, hits and blast damage. |
| `src/weapons.js` | The armoury, the general store and buying. |
| `src/game.js` | Rounds, turns, firing, explosions, falls, money and score. |
| `src/ai.js` | Computer players: targeting, aiming, shell choice and shopping. |
| `src/audio.js` | Sounds, made on the fly with Web Audio. |
| `src/render.js` | Drawing on the canvas. |
| `src/main.js` | The setup screen, controls, shop and score screens. |
| `test/` | The tests. |

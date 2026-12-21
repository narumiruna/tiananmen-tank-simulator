# Tiananmen Square | Tank Simulator

[正體中文](README.md) · **English** · [日本語](README.jp.md)

[tiananmen-tank-simulator](https://github.com/narumiruna/tiananmen-tank-simulator) is a third-person driving game built with Three.js. Drive the Kestrel 27, an original tracked vehicle, from Tiananmen Square into central Beijing during a nighttime blackout. Take on Endless Survival or try crushing a crate or a traffic cone with just one track in Free Mode. The game does not recreate a historical vehicle or event.

All three modes share the same map. Drive east along Chang’an Avenue from Xidan past the Wangfujing intersection to Dongdan, about 3.76 km. Turn south to Chongwenmen, head west past Qianmen, then return to Xidan via Xuanwumen. Roads on both sides of the square connect to this loop.

## Play locally

Use Node.js 26 and a browser with WebGL 2 enabled. From the project directory, run:

```sh
npm ci
npm run dev
```

Open the URL that Vite prints. To preview the production build, run `npm run build`, then `npm start`.

**Main menu:** **Survival Mode** and **Overhead Survival** keep separate saves and best scores. Choose either mode to resume its last run or start at wave 1 if there is no save. In **Free Mode**, you have unlimited ammo and there are no zombies or upgrades. Choose **Garage** to preview, apply, or create designs for the Kestrel 27. During play, you can return to the main menu from the pause menu.

The first time you load a valid save from the old square, the game uses landmarks to place you on the new map. It saves your progress separately and keeps the original save intact.

If you hold `Esc` to open the pause menu, the game stays paused. Release `Esc` and press it again to resume.

**Game Options:** Opening Game Options from the main menu puts focus on **Shared**. Opening it from the pause menu puts focus on the current mode’s tab. Both menus offer all four tabs. Use the Up/Down arrow keys for vertical tabs or Left/Right for horizontal tabs. Press `Home` or `End` for the first or last tab.

- **Shared:** Language and mute stay in sync with the globe and sound buttons. Master volume controls all sounds, including the engine. Effects volume adjusts sounds such as gunfire separately. Both range from 0% to 100% and default to 100%. Muting preserves both levels. Select **Test sound** to hear a shot.
- Under **Shared**, **Effects quality** (low, medium by default, or high) changes only explosion smoke and particles, not damage or warnings. Turn on **Show FPS** to see the measured frame rate during play. It’s off by default.
- **Survival Mode** and **Free Mode** save mouse sensitivity, **Hold to fire** (on by default), and **Invert mouse Y** (off by default) separately. Hold to fire controls repeat shots only when you hold the left mouse button in aim mode. Inversion reverses vertical mouse aiming only. Neither setting affects right-drag camera movement, keyboard controls, or touch controls.
- Each mode has its own **Camera shake** switch (on by default). Turn it off to suppress camera kick without affecting hits. Your system’s reduced motion setting takes priority.
- Set auto-aim, damage numbers (**Off**, **All enemies**, or **Bosses only**), and health bars for regular zombies separately for **Survival Mode** and **Overhead Survival**. Both displays are off by default.

When you upgrade, each mode copies your previously shared aiming and display settings once. Missing or invalid values use the defaults. The browser saves game options locally. If storage is blocked, changes last only for the current page.

**Test range:** Expand it on any tab. **Shared** uses Survival Mode as an example. Move the mouse, drag, or focus the illustration and use the arrow keys to aim. Hold the test button to try repeat fire. Switch between **Before** (when you opened Game Options) and **After** (your current settings) to compare changes such as vertical mouse movement. The FPS value is illustrative. The preview doesn’t run the game or affect your progress.

**Reset this tab:** Review the listed changes before confirming. Only the current tab’s preferences return to their defaults. Resetting **Shared** restores the browser’s default language and unmutes sound. Other tabs, developer settings and drafts, the Garage, and game progress stay intact. Choose **Cancel** or press `Esc` to cancel the reset.

**During play:** From Game Options, choose **Back to Pause Menu** or press `Esc` to return focus to **Game Options** without resuming. When you resume, the game uses the current mode’s controls, display, and sound preferences. See below for when ammo limits and the Overhead Survival view take effect.

**Auto-aim:** Toggle it in **Game Options**. It defaults to off on desktops and on for phones and other touch-first devices. The browser remembers your choice. With auto-aim on, hold your aim briefly near an enemy to track the eligible target closest to the reticle. Sweeping past an enemy does not lock on. Small movements keep the lock. Move the mouse 10 px or your finger 14 px from the lock position to release it. Move out of range and back before locking onto the same enemy again.

In either survival mode, push the right stick to aim manually. Release it to assist only near the current aim point or direction. In **Survival Mode**, enter aiming mode and fire manually. The turret and camera turn together, and shots follow the reticle. **Overhead Survival** keeps firing automatically. **Free Mode** always uses manual aim.

**Mouse sensitivity:** In **Game Options**, use the slider to adjust how fast you aim, turn the turret, and look around by dragging with the right mouse button in **Survival Mode** and **Free Mode**. The range is 25% to 200% in steps of 5%. The default is 100%. The browser saves your setting. It does not affect Overhead Survival, mouse wheel zoom, keyboard controls, or touch controls.

**Language:** Select the globe next to the sound button in the upper right and choose English, 日本語, or 正體中文. Switching languages does not reload the page or reset the scene. On first launch, the game uses the first supported language in your browser’s preference list, or English if none match. The browser saves your choice in `localStorage`. If storage is blocked, the choice lasts only until you leave or reload the page.

**Red Book (all three modes):** Right-click a target to throw _Quotations from Chairman Mao Tse-tung_. Aim with the reticle in aim mode or with the cursor otherwise. In Free Mode and Survival Mode, leave aim mode and right-drag to orbit instead. A click on the sky won’t throw the book or start the cooldown. The book explodes on impact without interrupting the cannon or using ammo. During the 10-second cooldown, a countdown and a gold ring replace the book at the upper right of the minimap. When the book reappears, you can throw again.

## Endless Survival

In both modes, drive your custom Kestrel 27 through the square and surrounding streets. Groups close in from the flanks. Runners intercept you, and Walkers cut across your path if you keep circling. Blast a gap in the crowd and drive through before it closes.

- When they stop to attack, Walkers alternate hands to grab, Runners crouch and pounce, and Brutes slam both fists down. An Exploder’s shoulders swell before it bursts in orange and yellow. Spitters open their mouths to launch acid. Drive out of the warning circle to dodge it. Reduced motion keeps a smaller pose change to signal each attack.
- Distinct sounds and markers signal hits, kills, group kills, and ramming. Cannon kills throw zombies away from the blast. Crushed zombies fall in the direction of impact. Kills count immediately. Reduced motion skips the fall.
- Defeat the boss to clear each wave. Surviving zombies keep chasing you during the three seconds between waves. On the minimap, red dots mark regular zombies within 45 m, and a red diamond marks the boss. White triangles at the edge point toward the boss or supplies when they’re far away. When zombies get close, their dots sit just outside your arrow to show their direction rather than their exact distance.
- Armor recovers over time. Drive over a repair kit with a green cross to restore 25 armor.
- Each book explosion deals 500 base damage within 15 m. The white cat takes half damage. Bosses are immune while invisible, reviving, or changing Red Sun phases. Aim at an enemy to target the ground at its feet. The book does not track moving enemies.
- **Ammo is unlimited by default.** No ammo boxes spawn, no ammo upgrades are offered, and the HUD omits the ammo row. In **Game Options** → **Survival Mode**, expand **Survival rules** for a read-only summary. **Limit ammo** takes effect the next time you enter this mode from the main menu, restart, or retry. With the limit on, you spend ammo and recover it over time. A yellow-striped ammo box restores 3 rounds. Even with no ammo, you can still drive, crush zombies, and collect supplies.
- Resuming from pause keeps the current ammo limit. Loading a saved run with unlimited ammo removes existing ammo boxes. Turning the limit back on restores the run’s previous ammo count and refill progress.
- Combat pauses as soon as you level up. After a brief view of the kill, choose any available upgrade. You can pick the same stat repeatedly. Speed caps at rank 5 and all other stats at 15. Maxed cards stay in place but are disabled. Click a card, press `1`–`7` (`1`–`9` with limited ammo), or use the arrow keys and press `Enter`. Choose **Save points** to spend them the next time you level up. If the browser blocks pointer lock when you resume Survival Mode, select **Resume** and aim by dragging or using the arrow keys.
- **Restart:** In either survival mode, open the pause menu and choose **Restart**. Choose **Cancel** or press `Esc` to stay paused without losing progress. Confirm to start at wave 1 and replace only this mode’s save. Your best scores, options, and active design stay the same.
- The run ends when your armor reaches zero. Only cleared waves count toward your best score. **Try Again** resets the run but keeps your record, preferences, and active design. The browser stores your best score and game options locally. If storage is blocked, they last only for the current page.
- **Autosave:** The same browser and game URL retain the vehicle position, wave, armor, ammo, upgrades, active encounters, any throw in progress and its remaining cooldown. After reloading or returning to the menu, select the same mode to resume. Time away does not count. Finishing the run clears its checkpoint but keeps your best score.

### Major bosses

Both survival modes have one boss per wave. Every fifth wave, a major boss replaces the mini-boss. The boss title and health bar appear at the top of the screen. Watch for attack and phase change warnings. Drive clear of marked paths and impact zones. Oil, spotlights, lockdown zones, the expanding domain, and the red sun deal damage over time.

| Wave | Title                    | Attacks and warning signs                                                                                          |
| ---- | ------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| 5    | Undying Exemplar         | Heals nearby zombies and spends HP to strengthen them. The sacrifice can’t kill the boss.                          |
| 10   | Iron Giant               | Charges in a straight line, slams the ground, and triggers oil eruptions.                                          |
| 15   | Red Song Conductor       | Blasts a cone of sound ahead and boosts nearby zombies’ speed and damage.                                          |
| 20   | Revolutionary Empress    | Creates illusions. Spotlights show which areas will become dangerous.                                              |
| 25   | Martial Law Enforcer     | Sets up temporary barricades and lockdown zones. Drive through the gap.                                            |
| 30   | Fallen Marshal           | Summons zombies and calls in airstrikes. Avoid the marked areas for bombs and falling wreckage.                    |
| 35   | Lost Chairman            | Vanishes, teleports, and leaves decoys. Watch for the marker where the boss will reappear.                         |
| 40   | Toad Lord                | Leaps and slams down, pulls you in with its tongue, and sends out a ring of sound.                                 |
| 45   | Black and White Cat King | Switches forms in smoke and creates decoys. The black cat hits harder and dashes. The white cat takes less damage. |
| 50   | Infinite Emperor         | Expands a danger zone and releases shockwaves. Revives once. Check ∞ for revives left.                             |
| 55   | Red Sun                  | Dodge a Red Book barrage, fight frenzied zombies, then escape the red sun’s danger zone. Finally, face all three.  |

Red Sun has four phases, each with its own bar worth a quarter of total HP. Only the real boss’s final defeat counts as a kill, clears the wave, and awards boss XP. Decoys, revivals, and phase changes don’t count.

The run continues to wave 56. **Starting at wave 60**, you face one of the 11 bosses at random every fifth wave. It keeps its moves and gains 25% more HP and damage on top of normal wave scaling.

Resuming keeps the same boss, HP, phase, remaining revivals, and attacks in progress. A boss already on the field in an older save keeps its original rules until defeated.

### Overhead Survival

- In **Game Options** → **Overhead Survival**, set **Overhead Survival view** to 60° perspective (default), 90° top-down perspective, or 45° orthographic (2.5D). The game saves your choice for the next time you enter Overhead Survival from the main menu.
- The camera follows the vehicle with north always up. Scroll to zoom. Press `Esc` to pause.
- Use `W`, `A`, `S`, and `D` to move up, left, down, and right on the screen. Diagonal movement uses the same speed.
- On touchscreens, use both sticks at once. The left stick moves the vehicle in the direction you push on screen. The right stick sets the firing direction, not the turn rate. The game accounts for the camera angle, so pushing up and right always aims toward the upper right of the screen. Release it to keep that direction unless auto-aim resumes.
- You can also point with the mouse or touch the scene to aim independently of movement. The pointer stays unlocked. The cannon fires continuously with unlimited ammo. There’s no **Fire** button.
- Right-click to throw the Red Book at the cursor without stopping auto-fire.

### Developer mode

Developer settings apply to **Survival Mode** only. They do not affect **Overhead Survival**. Changing the major boss interval keeps the same order. The 12th major boss and all later ones are random enhanced versions.

In **Game Options** → **Survival Mode** → **Advanced**, enable **Developer mode** to adjust player stats, upgrades, supplies, and waves. The preview shows stats at maximum rank as you edit. The custom rank limit also applies to speed. Unlimited ammo leaves 30 fields editable. Enable **Limit ammo** for all [36 fields, units, ranges, and steps](docs/prd/survival-mode.md#開發者模式數值限制) (Traditional Chinese). Disabled fields retain their last applied values.

- Switching tabs or languages keeps your draft. **Restore defaults** changes only the draft. Go back or press `Esc` to discard it. Choose **Apply settings** to save your changes for the next time you enter Survival Mode from the main menu. Scroll through upgrade cards on mobile or press the matching number key (up to `9`).
- Test runs have a separate save and never count toward your best score. Matching values resume the run. If values differ, you’ll be asked to confirm a restart before play. Changing **Limit ammo** alone won’t restart the run.
- Returning to the menu keeps the switch as set. Reloading turns it off but keeps the last applied values in your browser. To resume normal play, turn developer mode off and apply.

## Garage

Open **Garage** from the main menu to see your active design. The two built-in designs, **Original paint** and **Winnie**, appear first, followed by your saved designs. You can preview and apply built-in designs, but you cannot edit or delete them. Use **Browse mode** in the upper right to switch views without changing the preview, angle, or zoom.

- **Carousel** (default): Select a neighboring thumbnail, use the previous or next button, or swipe across the carousel outside the vehicle. With focus on the carousel controls, press Left or Right to cycle through designs.
- **Filmstrip**: Scroll the row of thumbnails below the vehicle and select a design to compare it from the same angle.
- **Gallery**: Scroll the grid and select a card to open the 3D preview. Going back returns focus to that card.

Drag the vehicle to rotate it, or use the arrow keys when the 3D canvas has focus. Pinch or use the scroll wheel to zoom. You can reset the view or toggle auto-rotation. It starts off and pauses when you drag.

Previewing a design does not change your vehicle in the game. Choose **Apply design** or **Restore original** to change it. When you return from the main menu, the Garage opens in your last browse mode and shows the active design again.

### Design studio

Choose **New design** to start with a blank design, or select a saved design to edit it.

- Paint directly on the 3D vehicle. Use the buttons in the upper left to return to the Garage or start a new design. Each session starts with **Floating tools**. Drag the six-dot handle to move the palette.
- Open **Tool layout** in the upper right and select the thumbnail for **Side panel**, **Bottom bar**, or **Floating tools**. Switching layouts keeps your design, color, and camera view. On portrait phones, the side panel appears below the vehicle.
- A blank design keeps the model’s original green tones and patina until you set a base color. Artwork wraps directly around the painted exterior, with no extra panels. The upper shell has its own wrap and moves independently of the lower body.
- Select **Rotate** and drag, or drag with the right mouse button. Use the mouse wheel, zoom buttons, or a pinch in Rotate mode. You can also choose **Full**, **Detail**, **Side**, or **Top**. While editing a sticker, focus the 3D canvas to use the arrow keys. **Rotate** turns only the view. Switch back to **Sticker** to nudge the image.
- Choose a round brush, flat marker, or airbrush. Adjust size and opacity, pick a palette color, or enter a hex code. Paint across curved edges, or tap or drag on the vehicle to position a selected sticker. Each wheel’s outer face and the barrel wall accept both paint and stickers. Start a new stroke or tap again to move a sticker to another part. Tracks, inner wheel faces, the muzzle opening, and the background are off limits.
- The eraser removes only brush marks. Clearing the design removes strokes and stickers from every surface without changing the base color. You can undo and redo edits.
- Choose a PNG, JPEG, or WebP file or paste an image with `Ctrl+V` or `⌘V`. Drag, resize, rotate, or remove individual stickers. Images stay on your device. Each file can be up to 12 MiB and 16,777,216 pixels. The longest side is reduced to at most 1,024 pixels. Each design supports up to 32 stickers and 4,194,304 total sticker pixels after resizing.
- Select **Save** in the upper right to name and save your design. Holding `Enter` opens the dialog without saving. Release the key and press it again to save. After the first save, use **Save a copy** to keep the original, or reopen the design from the Garage. **Save** updates the design without switching the active one. **Save & apply** puts the saved design on your vehicle in Free Mode and both survival modes. The selection survives scene resets, retries, and page reloads.

Artwork turns with each wheel and follows the barrel as you aim. The body color does not recolor these parts. Older designs keep their original artwork positions and start with stock wheels and barrel.

IndexedDB stores your designs, active selection, and browse mode locally for this browser and game path. Clearing site data removes your designs and settings but keeps both built-in designs. To delete a design, preview it in the Garage, select the trash icon, and confirm. Deleting the active design restores the original appearance. To keep the design, select the original paint and choose **Restore original** instead.

## Free Mode and Survival Mode controls

**Autosave**: Free Mode remembers the vehicle position and heading for this browser and game URL. Reenter Free Mode after returning to the menu, reloading, or closing the page to resume. Press **R** or choose the reset option to save the starting position instead. Cosmetic scene changes are not saved. The main site and preview URLs keep separate saves.

**Explore the camp:** Tents and school flags flank the starting point. Turn south and pass the flagpole to see the Goddess of Democracy facing the gate. On the way to the Monument to the People’s Heroes, short rows of dome tents give way to canvas shelters. Look for checkered awnings, piles of bamboo poles, and fallen bicycles in the gaps. Loose leaflets lift and settle as the tracks pass. Tent poles bend before the canvas collapses. Bicycles, flags, barriers, and the statue topple. The layout draws on [photographs from several dates and published dimensions](docs/visual-references.md), not a single historical moment.

**Push a bus:** Chang’an Avenue has 10.55 m single buses and 16.82 m articulated buses. A scrape leaves a shallow dent. A direct hit buckles nearby windows and roof panels. Pushing slows the tank. Push near either end to turn the bus. Damaged buses still block the road. When you resume, a bus that overlaps your parked tank moves aside.

**First drive:** Hold `W` to drive straight ahead. A crate splits board by board from the side the right track touches, kicking up a little dust. The left track then knocks over a traffic cone. Keep going to knock down the wooden practice shed with the hull. Brake with the space bar and press `S` to reverse and inspect the debris. If you press `S` while moving forward, the vehicle stops before reversing. Press `R` to start over.

When you resume in any driving mode, crates and traffic cones under the tracks are already crushed. If the hull touches the practice shed, the shed is already down. The impact does not replay when you start moving.

**Bridges and railings:** Face north, line up with any Golden Water Bridge, and drive through the railing on Chang’an Avenue. The vehicle follows the slope of the bridge. Near the gate tower, press **S** to back down. Along the avenue, flower beds, monument, and bridges, only the railing sections you hit fall over. You still cannot drive into the river or gate tower.

**Steps, streetlights, and flower beds:** Drive up the steps around the flagpole and monument or in front of the halls on either side of the square. The monument itself and buildings still block the vehicle. Ram the flagpole at the north end of the square or hit it with the main cannon to bring down the pole and flag together. You can drive straight across the platform. You can also knock down streetlights by ramming or shooting them. In the flower beds, plants bend under the hull and flatten under the tracks. The tracks cut two ruts in the soil and leave fading muddy prints on the paving stones. A shot that hits flowers flattens a small patch. In Free Mode, press **R** to restore the scene.

**Aim mode:** Left-click the scene to hide the pointer and center the reticle. Holding this first click does not fire. Move the mouse horizontally to turn the turret and vertically to raise or lower the barrel with the camera. The camera tilts farther than the barrel, and the base of the turret stays flush with the hull. Aiming does not change your driving direction. Click again or press `Enter` to fire once. With **Hold to fire** on, hold the left button to keep firing at the current rate. Release it to stop. A brief flash lights the area, the camera kicks back if shake is enabled, and smoke spreads to both sides.

**Impact effects:** About 115 ms after you fire, a bright ring appears on the surface under the reticle and you hear the impact. Colors, debris, and sounds vary between the ground, walls, trees, crates, and traffic cones. In the overhead view, the reticle points just ahead of the vehicle.

**Building damage:** Impacts chip away pieces of a building. Holes and cracks remain after the dust clears. Repeated hits in the same spot enlarge the damaged area. The scene keeps the 32 most recent damage marks. Press `R` to restore the scene and cancel pending impact effects and sounds.

An X on the reticle indicates a hit. Surface damage does not collapse buildings or change where you can drive. Crates, traffic cones, and fictional practice sheds can break or fall. Pedestrians cannot be hurt. With reduced motion enabled in your system settings, damage marks remain, flashes are smaller, and the ring stays the same size. Camera shake and flying particles are disabled. Boards, cones, and plants settle immediately.

In the scene, press `Esc` or `Tab` to leave aim mode and keep driving without resetting. Press `Tab` again to reach the language selector. If the browser blocks pointer lock, hold the left mouse button and drag or use the arrow keys to aim. Press `Enter` to fire.

**Touch controls:** Drive with the left stick while aiming with the right. The controls stay the same when you use the camera button to switch between chase and overhead views.

- Push the left stick up or down to drive forward or reverse relative to the hull. Push it sideways to turn, even in place. Push farther for more throttle or faster turns.
- Hold the right stick left or right to keep turning the turret and camera. Hold it up or down to raise or lower your aim. Move it slightly for fine adjustments. When you let go, the cannon holds its compass direction and elevation as the hull turns, unless auto-aim resumes.
- Slide the left stick to change direction without lifting your thumb. Center or release it to brake.
- While driving, tap **Fire** for one shot or hold it to repeat at the current firing rate. Release to stop firing. Tap **Pause** with another finger to stop play and see touch controls.

| Action                                              | Keyboard and mouse                                       | Touch                              |
| --------------------------------------------------- | -------------------------------------------------------- | ---------------------------------- |
| Drive forward / reverse                             | W / S                                                    | Left stick up / down               |
| Turn left / right                                   | A / D; turn in place when stopped                        | Left stick left / right            |
| Slow down / brake                                   | Release the drive keys to slow down; hold Space to brake | Release the left stick to brake    |
| Turn the turret independently                       | Move the mouse left or right outside aim mode            | Move the right stick left or right |
| Aim                                                 | Left-click, then move the mouse, or use the arrow keys   | Right stick or one-finger drag     |
| Fire                                                | Left-click or hold after pointer lock, or press Enter    | Tap or hold **Fire**               |
| Throw the Red Book                                  | Right-click                                              | Not available                      |
| Orbit the camera                                    | Leave aim mode, then drag with the right mouse button    | Drag on the scene with two fingers |
| Switch between chase and overhead views             | C or the camera button; scroll to zoom                   | Camera button                      |
| Pause / view controls                               | Leave aim mode and press Esc, or use the pause button    | Pause button                       |
| Reset the vehicle, view, and props (Free Mode only) | R                                                        | Pause → **Reset scene**            |

**Reverse steering:** In Free Mode and Survival Mode, press `S+A` to back left or `S+D` to back right. On touchscreens, push the left stick down and to the side you want the rear of the tank to move.

In all three modes, if two fingers touch the same stick, the first finger controls it. When you lift that finger, the other takes over immediately.

On the scene, drag with one finger to aim or two fingers to orbit. Lifting one finger during an orbit keeps the camera still. Lift both fingers before starting a new one-finger drag.

Press `Esc` to dismiss the regular pause menu or choose **Reset scene** in Free Mode. Focus returns to the game, so you can brake immediately with the space bar.

The minimap follows your vehicle and keeps north at the top. The arrow shows the vehicle’s heading, and the wedge shows the camera’s field of view. The lower right shows speed and drive state (D for forward, N for stopped, R for reverse). The sound button in the upper right toggles mute in the menu and during play. Your browser remembers mute across visits. If storage is blocked, mute lasts only until you leave or reload the page. If the browser supports fullscreen, a fullscreen button appears when you enter Free Mode or Endless Survival.

## Models and scene

- The main menu and the design studio share a [still image from the game](public/menu.webp) as their background. The Garage uses a [static hangar background](public/garage.webp), original artwork generated for this project. The Garage and studio load the 3D vehicle model, not the 3D city. The shared 3D scene loads the first time you select **Survival Mode**, **Overhead Survival**, or **Free Mode**. Updates and rendering stop when you return to the main menu.
- The [Blender source](art/kestrel.blend) keeps editable parts and shared meshes. The [in-game GLB](public/models/kestrel.glb) combines static meshes and bakes shading into the vertices. [vehicle.ts](src/vehicle.ts) updates the hull (`Hull`), turret (`Turret`), barrel (`Barrel`), tracks (`PadL` / `PadR`), and wheels (`WheelL` / `WheelR`) separately. The barrel retains its original texture coordinates. Its child node `FlashOrigin` marks the flash position. [armor-finish.ts](src/armor-finish.ts) generates welds, scratches, and chipped paint.
- [gate.ts](src/gate.ts) builds the gate tower, Golden Water Bridges, ornamental columns, and flags. [world.ts](src/world.ts) builds the square and nearby landmarks. The [fires and searchlights](src/night-gate.ts) at the gate are scenery and deal no damage. The main flag and the eight flags on the gate share one texture. The five yellow stars move with the red cloth and are visible on both sides. The [textures](public/textures/) load with the game, so it does not need to contact reference sites during play.
- The [portrait of Mao Zedong](public/textures/gate-portrait.png) at the center of the gate tower uses the supplied photograph without upscaling or color correction.
- The [fictional zombies](src/survival/figures.ts) wear outfits inspired by everyday life in China from 1949 to today. Examples include Zhongshan-style work jackets, retro tracksuits, factory overalls, reflective vests, and insulated delivery backpacks. All 11 major bosses use original prototype models with [mutation props](art/bosses/). The final art assets still await approval. The game loads only the current boss’s [GLB](public/models/bosses/).
- In Free Mode, [pedestrians](src/pedestrians.ts) walk along the riverbanks on either side of the bridges and on the paths outside the flower beds. They stay clear of bridge approaches, stop when the game pauses, and return to their starting positions on reset. They remain still when reduced motion is enabled.
- Requirements and acceptance tests (in Traditional Chinese): [Survival Mode](docs/prd/survival-mode.md) · [Overhead Survival](docs/prd/overhead-survival.md) · [Free Mode](docs/prd/free-mode.md) · [Garage](docs/prd/itasha-mode.md)
- [Scene and effects references](docs/visual-references.md) (in Traditional Chinese)

### Beijing road data

The map covers 28 named road sections, including selected side streets and hutongs. Street centerlines come from OpenStreetMap. The 1:1 scale applies to horizontal distances between major intersections (one game unit per meter). The square’s landmarks are modeled and placed by hand. Road widths, building shapes, and heights are approximate.

Road data [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), from the [Geofabrik Beijing extract](https://download.geofabrik.de/asia/china/beijing.html) dated `2026-12-20T21:21:20Z`. The [road network](src/beijing.json) and [river and background building data](src/beijing-landscape.json) are available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) and ship with the game. The game makes no requests to external map services.

To rebuild the database, use the PBF snapshot with that timestamp. The [extraction script](tools/extract-beijing.py) checks its SHA-256 checksum. After `npm ci`, run this from the project root with Python 3.11 or later:

```sh
uv run --with osmium==4.4.0 tools/extract-beijing.py /path/to/beijing.osm.pbf
```

## Development

Install [prek](https://prek.j178.dev/installation/) and run `prek install` to enable the Git hooks.

For an existing Husky checkout, run `git config --local --unset core.hooksPath` before `prek install`.

Run `cd lean && lake build` from the repository root to check the [braking and direction-change proofs](lean/Verifier/SquareMotion83fde9c.lean) and the impact feedback models. These handwritten models do not run TypeScript, Three.js, or Web Audio. This check uses Lean 4.35.0 and runs separately from `npm run ci`.

- The [original model](lean/Verifier/ImpactFeedback922e2f2.lean) preserves three counterexamples from `922e2f2` and checks effect reuse.
- The [regression model](lean/Verifier/ImpactFeedback.lean) checks the two 650 ms input sequences, delayed contact, reset, and measurements from the overhead view.

The UI uses [JSON catalogs](src/locales/) bundled by Vite. Keep message keys aligned with `en.json`, the fallback catalog. To add a language, register its catalog in [src/i18n.ts](src/i18n.ts) and update [the catalog tests](tests/i18n.test.ts).

### Develop locally with Pi

1. Run `npm ci` from the project root to install dependencies for the game and the [`packages/pi-game-bridge`](packages/pi-game-bridge/) workspace. Run `npm run dev` and open the local URL that Vite prints in **one** game tab.
2. Start Pi in the same project root and trust the project. Pi uses [`.pi/settings.json`](.pi/settings.json) to load the [extension](packages/pi-game-bridge/index.ts) directly. No build is needed. If Pi is already running, use `/reload`.
3. Wait for `Game: menu` in the Pi status bar. If you see `multiple tabs`, close the extra game tabs. Pi detects the Vite port automatically. No separate service is needed.

In a game mode, ask “What are the FPS and draw calls? Are there runtime errors?” Pi can inspect game state, recent unhandled errors, and Three.js statistics. It can capture the 3D canvas without HTML overlays. The studio renders on demand, so 0 FPS is normal when idle.

In the Garage, create or edit a design to open the design studio. Then try “Set the base color to `#ffb7c5`, switch to the side view, and show me a preview.” Pi can draw strokes, add PNG, JPEG, or WebP files from this project, and move, scale, and rotate stickers. Use `barrel` for the barrel wall and `wheelL0`–`wheelL5` or `wheelR0`–`wheelR5` for the wheels, numbered from rear to front. Pi and manual edits share undo and redo history. Finish active strokes or sticker edits and close dialogs first. You still control saving and applying the design.

The [Game Bridge](dev/bridge.ts) accepts only local WebSocket connections. Production builds and `npm start` do not provide it. Tool results, including requested frames, enter the Pi conversation and may go to your configured model provider.

## Automation

```sh
npm run ci
```

The CI command runs Biome, Vitest, the TypeScript check, and the Vite production build. GitHub Actions also checks the syntax of the [Pages preview script](.github/scripts/select-pages-preview.sh). Chromium E2E tests run locally, not in CI:

```sh
# Pointer lock tests on macOS need full Chromium.
npx playwright install --with-deps chromium
npm run test:browser
```

Playwright starts Vite on `127.0.0.1:5174`. Chromium renders at half resolution on each axis to reduce software rendering time without changing CSS layout or touch coordinates. The [browser scenarios](e2e/survival.pw.ts) use the live simulation with fixed encounters. They cover all three languages, all three overhead views, separate saves, locked and free pointer input, touch controls, both screen orientations, upgrades, results, replay, and switching to Free Mode. Touch emulation does not measure frame rate or input latency on a physical phone. Desktop and mobile hardware tests for the blackout scene and city driving are still pending.

[GitHub Pages](.github/workflows/deploy.yml) serves `main` at the site root and one pull request preview at `pr-<number>/`. Only open pull requests from this repository targeting `main` qualify. The latest CI run for the current commit must pass. On a push to `main` or a manual deployment, Pages selects the most recently updated qualifying pull request.

[`prek.toml`](prek.toml) uses the official [Biome hooks](https://github.com/biomejs/pre-commit) to format, organize imports, lint, and apply safe fixes to staged files before each commit. It also uses the official [zizmor hook](https://github.com/zizmorcore/zizmor-pre-commit) with `--pedantic` to audit supported staged YAML files. If a hook changes files, review and stage the changes before retrying the commit.

Run all hooks manually:

```sh
prek run --all-files
```

Keep the Biome hook revision aligned with `@biomejs/biome` in `package.json` and the schema version in `biome.json`. When updating Biome, migrate its configuration with `npm exec -- biome migrate --write`.

GitHub Actions workflows pin each action to a commit and set permissions per job. CI cancels superseded runs. Dependabot waits at least seven days before proposing new dependency versions; security updates are not delayed.

Audit the GitHub Actions and Dependabot configuration:

```sh
prek run zizmor --all-files
```

## Release workflow

This game is a private npm package. Do not publish it to npm. The `.` entry in `workspaces` lets Changesets find the game package at the project root. Git tags for the game use `tiananmen-tank-simulator@<version>`. The Pi extension has no separate release.

Add a changeset for each releasable change. For example:

```sh
npm run changeset -- --patch tiananmen-tank-simulator -m "Describe the change for players."
```

Biome excludes `.changeset/*.md` from all checks and formatting to preserve the YAML front matter in release notes. It still checks `.changeset/config.json`.

Use a minor bump for new features. The [release workflow](.github/workflows/release.yml) manages version pull requests. It uses `PAT_TOKEN` if set. Otherwise, it uses the built-in `GITHUB_TOKEN`. For the built-in token, enable **Allow GitHub Actions to create and approve pull requests** in the repository’s Actions settings.

# tiananmen-tank-simulator

## 0.4.0

### Minor Changes

- [#117](https://github.com/narumiruna/tiananmen-tank-simulator/pull/117) [`ab120b0`](https://github.com/narumiruna/tiananmen-tank-simulator/commit/ab120b01f0219eb772ec36f4d20beb72e636acfd) Thanks [@narumiruna](https://github.com/narumiruna)! - 加入停電夜景、寫實屍群與實際間距的北京中心街區。

- [#120](https://github.com/narumiruna/tiananmen-tank-simulator/pull/120) [`1cbd8b0`](https://github.com/narumiruna/tiananmen-tank-simulator/commit/1cbd8b08567ee300060eb56e7ae4621cf09d15ae) Thanks [@narumiruna](https://github.com/narumiruna)! - Explore a photo-inspired 1989 encampment, the Goddess of Democracy and street barricades across Beijing. Short rows of tents cluster around makeshift awnings, bamboo poles and fallen bicycles. Landmarks, tents and two lengths of period bus now share the tank’s metre scale. Tents buckle, leaflets flutter and flags topple. Bus panels dent locally, and pushing a bus slows the tank and can turn the bus.

- [#119](https://github.com/narumiruna/tiananmen-tank-simulator/pull/119) [`7e08cb3`](https://github.com/narumiruna/tiananmen-tank-simulator/commit/7e08cb32d24fb1e94b77ae5bf9a5e179be671dfd) Thanks [@narumiruna](https://github.com/narumiruna)! - Choose any available upgrade in both survival modes. Face tighter hordes, build most stats to rank 15, and see and hear the difference between cannon hits, group kills, and crushing enemies.

### Patch Changes

- [#117](https://github.com/narumiruna/tiananmen-tank-simulator/pull/117) [`19e7d14`](https://github.com/narumiruna/tiananmen-tank-simulator/commit/19e7d142b195c91cc4c7f89c4275ff61f27da215) Thanks [@narumiruna](https://github.com/narumiruna)! - 主選單封面改為夜晚的天安門與 27 號坦克，移除殭屍並調整直向畫面的構圖。

- [#121](https://github.com/narumiruna/tiananmen-tank-simulator/pull/121) [`ba2ff45`](https://github.com/narumiruna/tiananmen-tank-simulator/commit/ba2ff45ce298bc3a378dd4df6a5e22705db0f678) Thanks [@narumiruna](https://github.com/narumiruna)! - Reduce collision checks on long drives by reusing nearby scenery while tracking moving buses.

## 0.3.1

### Patch Changes

- 3b0f7b8: Fix the tank passing through the wooden practice shed without knocking it down.

## 0.3.0

### Minor Changes

- f615114: Save Game Options separately for Survival, Overhead Survival, and Free Mode. Preview aim and display changes while keeping existing preferences, saves, and shared language and sound controls.
- 1b8cff0: 在「遊戲選項」新增滑鼠靈敏度滑桿，可調整生存模式和自由模式的瞄準、砲塔轉動與拖曳環視速度，並記住設定。
- 595784d: Hold the left mouse button after entering aim mode to keep firing in Survival Mode and Free Mode. Release it to stop.
- 3f9617c: 新增車庫，可切換環形轉盤、縮圖展台與塗裝牆，並記住上次選擇的瀏覽模式。
- 76a4d3b: Add a right-click explosive book throw in all three game modes.
- 5c466dd: 手機駕駛時可同時按住「開砲」連發或點暫停。放開左搖桿會自動煞車，暫停選單也改為顯示觸控說明。
- eb3085e: Use Pi with the local Vite development server to inspect the running game, capture 3D frames, and edit Itasha drafts with undo and redo.
- 7a88566: Add progressive crate breakage, bending flowers, muddy tread marks, and short knockdown animations when driving over zombies in both survival modes.
- 2f7da29: 在「遊戲選項」加入兩種生存模式共用的「自動瞄準」。桌機預設關閉、手機預設開啟，瀏覽器會記住玩家的選擇。
- faf0f88: 手機改用雙搖桿：左桿駕駛，右桿控制砲塔與俯仰，俯視生存則直接指向射擊方向。推動右桿可暫時接管自動瞄準，放開後恢復追蹤可用目標。
- 3ccb582: Open Game Options from the pause menu in all three modes and adjust controls without leaving the current run.
- 87eb85b: 車庫在原廠塗裝後新增內建的「維尼」塗裝。無須先儲存作品即可預覽與套用。
- e17bcdb: Let players restart from wave 1 in either survival mode after confirming in the pause menu. Keep best scores, options, the active design, and other modes’ saves.
- 462978a: 將城樓兩側的八面純紅旗改為與廣場主旗一致的五星紅旗，從正反兩面都能看見五星隨旗面飄動。
- 4261a59: Give each regular zombie a distinct attack and recovery in both Survival modes, with smaller cues for reduced motion.
- c7116d4: Face eleven major boss encounters in both survival modes through wave 55, then fight enhanced rematches from wave 60. Resume mid-fight with phases, revives and attack warnings intact.
- f839e2b: Try firing and compare settings before resuming. Customize mouse fire, vertical aim and camera shake by mode, adjust effects quality and audio levels, show live FPS, and reset one tab without losing game progress.
- af83cfa: Paint and place stickers on each wheel’s outer face and the barrel in Itasha Studio. Artwork moves with these parts in play, and older designs keep their original appearance.
- 0693e35: 三種駕駛模式都能撞倒廣場中央的旗桿或用主砲將它擊倒。旗幟會一起倒下，坦克可以駛過旗臺中央。自由模式下按 R 即可復原。

### Patch Changes

- a21bf27: Fix reverse steering in Free Mode and Survival Mode so the rear of the tank follows the steering keys or left stick. Forward steering and turns in place are unchanged.
- 2734210: Double regular zombie spawns in Overhead Survival to 6 per batch and 36 in the first wave, with 12 more each wave. Standard Survival is unchanged.
- f82c57b: 調整兩種生存模式的自動瞄準：只鎖定準心附近的敵人。輕微手震時持續追蹤，明顯移動即可解鎖，快速掃過敵人不會鎖定。
- 5a298aa: 修正塗裝工作室按住 Enter 開啟儲存視窗時可能覆寫原作，以及儲存後視窗再次開啟的問題。
- edfe283: 放大「俯視生存」的滑鼠準星，加上黑邊並保留透明中心，讓玩家在明暗背景和爆炸特效中都能看清瞄準位置。
- 922e0a4: 痛車工作室移除頂欄與標題，改用左右分組的浮動按鈕。右上角的「工具配置」以縮圖和名稱切換三種配置，不再顯示字母編號。
- 1e3319d: 手機版的裝甲與彈藥列縮小並移到兩支搖桿之間，不再遮住準星或砲塔。空間不足時依序隱藏名稱和數字，保留進度條與警示。
- ad6ba1b: Keep stickers in place when using the arrow keys to rotate the view in Itasha Studio.
- 174477d: Prevent an old Survival results screen from deleting a newer run saved in another tab.
- ee561b6: 修正俯視生存在自動瞄準轉過正南方時開砲，可能導致續局從第 1 波重新開始的問題。
- ecac14b: 移除塗裝工作室的「我的作品」按鈕，改在車庫管理和刪除已儲存的塗裝。
- b03ad87: Allow resetting an explicit language choice to follow the browser even when both languages match. Warn when mute or language changes cannot be saved.
- 5c466dd: 穩定生存模式的自動瞄準：與目標距離相近的敵人不再讓鏡頭來回翻轉，切換目標時砲塔和鏡頭會一起轉向。
- 4f8bf36: 修正兩種生存模式中「失落的主席」瞬移現身時，仍會在原位置攻擊玩家或受到傷害的問題。
- f82c57b: 修正生存模式在自動瞄準鎖定或解除時，即使敵人已在準星中央，追車和高視角鏡頭仍會跳動的問題。
- bdd8994: Keep diagonal driving in Overhead Survival on a straight path past the flagpole at different frame rates.
- 4378996: Keep the game paused when you hold Esc to open the pause menu. Release Esc and press it again to resume.
- 37c0f03: 修正讀檔時木箱與交通錐穿過履帶、起步時又重播撞擊效果的問題。

## 0.2.0

### Minor Changes

- 1542e61: 痛車模式改為沿車身曲面繪製與貼圖，不再加裝三塊板子。新作品保留原廠綠色和舊化紋理，也能在 3D 預覽中直接試畫。
- 8c30317: 新增天安門廣場「俯視生存」：沿用已套用的痛車，以 WASD 平移、游標瞄準並無限彈藥自動連發。可選 60°、90° 或 45° 視角，獨立保存對局與最佳紀錄。
- c954fe7: Automatically save and restore the vehicle position and heading in Free Drive.
- 6b0dc1b: 新增預設關閉的生存開發者模式，可自訂玩家、升級、補給與波次數值，測試局不影響一般存檔或歷史最佳。
- 1542e61: 痛車模式改成直接在 3D 車身上作畫，預設使用可拖曳的浮動工具盤。切換右側工具箱或底部工具列時，會保留作品、視角和復原紀錄。
- d870913: 將開始遊戲更名為生存模式，預設使用無限彈藥，並可在遊戲選項恢復彈藥限制。
- d3d95ad: Automatically resume unfinished Survival runs, including their wave, upgrades, and active state.
- 882da57: 坦克現在能撞倒路燈、駛過廣場花圃並壓平花草，也能沿旗臺、紀念碑和兩側大樓的臺階上下行駛。命中路燈或花草也會使其倒下。
- 68d0005: 新增痛車模式，可用畫筆、色盤與自備圖片設計並儲存多套坦克外觀，在自由模式和無限生存中使用。

### Patch Changes

- 0dc5abc: 生存模式的輾壓傷害從 60 提高到 80，每級增幅從 12 提高到 16，滿級傷害為 160。
- 1542e61: 痛車模式改由右上角的「儲存」開啟命名與另存選項，移除底部儲存列，讓車身有更多繪圖空間。
- cbb8e18: 修正小螢幕橫向遊玩時，日文頭目警告可能與準星重疊的問題。
- 1542e61: 痛車模式改用主選單的深藍與金色介面，搭配柔焦廣場背景。三種配置的按鈕位置和操作方式維持不變。

## 0.1.0

### Minor Changes

- ffa38a6: Clarify arcade feedback, add a destructible fictional practice shed, improve pedestrian routes and restore the gate portrait.
- e6f1ef4: Use the globe next to Sound to switch between English, 日本語, and 正體中文 without restarting. The simulator remembers your language for future visits.
- 83fde9c: 新增可用滑鼠、鍵盤與觸控操作的準星模式和開砲特效。木箱和交通錐會回應命中，廣場周邊可看到散步的路人。
- 8e2fc5d: 命中建築物時會有碎塊剝落，並留下破洞與裂紋。重複命中同一處會擴大破損範圍，按 R 可復原。開啟「減少動態效果」後只保留靜態破損痕跡，不顯示飛散碎塊。
- 708043d: Remember your mute setting across visits in both game modes when browser storage is available.
- b539421: 車身撞到長安街、花壇步道或橋邊的欄杆時，只有撞到的區段會倒下。即使欄杆已倒下，車身仍會停在花壇外緣。按 R 可恢復所有欄杆。
- 922e2f2: 加強開砲的閃光、煙塵、鏡頭震動和音效。命中建築、地面、樹木及其他場景物件時，接觸處會出現火花、亮環和煙塵。
- fec770a: Explore Tiananmen Square in a fictional tracked vehicle with independent mouse controls, animated tracks and crushable props.
- 43d8060: Open on a main menu and choose Free Mode to play the existing simulator. Return from the pause menu to start a fresh session without losing your language or sound settings. Start Game is not available yet.
- 4ebf8c6: Add endless survival with zombie waves, bosses, supplies, upgrades, and a personal best. Choose Free Mode for unrestricted exploration or Game Options to customize combat feedback.

### Patch Changes

- b46e27f: 修正準星模式下整座砲塔跟著鏡頭傾斜的問題。現在只有砲管上下轉動，鏡頭往下看時，砲管不會再提早停止移動。
- 7161b1a: Keep the camera steady when driving past the monument and blend the lift when orbiting near its steps.
- e061b70: 修正俯視時車身遮住命中效果、重置後仍有撞擊聲，以及冷卻滿 650 毫秒時偶爾漏接輸入的問題。命中效果現在會在開砲後稍晚出現，並依表面材質改變顏色與音效。
- 4982803: 修正煞停距離隨畫面更新率改變、換向時突然加速，以及撞停後車身仍會挪動的問題。履帶現在能壓到道具底座的邊角，原地轉向時兩側的交通錐會朝相反方向倒下。木板和交通錐不再陷入地面。
- d39ea70: Keep the full loading error and retry controls visible on short portrait screens, with guidance for connection problems in all three languages.
- a52b399: Keep driving when you switch fingers on a direction button or release a matching keyboard key while still touching the button.
- 3fee981: Pause both modes during a WebGL interruption so the vehicle and survival timer cannot advance while the scene is unavailable.
- 869cda2: Stop at the outer steps of the flag platform and monument when driving or turning, without blocking clear paths alongside them.
- 25926ac: Reduce the CPU time spent updating large crowds in Endless Survival without changing their appearance.
- 0e873b0: Keep keyboard focus in the upgrade menu if you press Tab or Shift+Tab while new cards are unavailable.
- b28420b: Stay on the main menu when holding Enter after leaving a game or closing Game Options.
- b539421: 修正車輛在橋前被擋住、無法沿斜坡行駛的問題。五座金水橋都能前進或倒車通行，車身、鏡頭和履帶痕會配合橋面高度。斜向行駛或原地轉向時，車身不會超出橋邊。
- bb039df: Collect supplies when driving across the edge of their pickup range between frames in Infinite Survival.
- 3aba88b: Prevent a jump in vehicle position and survival time on the first frame after returning from another tab.
- 26226fe: Keep nearby zombies visible around the player arrow on the Survival minimap.
- 6e3a254: Keep the camera in orbit when you lift one finger before the other after a two-finger drag.
- f46ac50: Let track prints fade gradually instead of disappearing abruptly at high speed in both modes.
- fac69b6: Return keyboard focus to the game after closing the pause menu with Escape or resetting the scene, so pressing Space brakes instead of reopening the menu.
- f05238e: Drive through open lanes beside plaza lamps and stop at the round bases when turning or approaching at an angle.
- 7887141: Improve arcade practice-prop feedback with a clearer impact, lingering dust and a fuller sound.
- 1d1ed82: Keep driving after pressing Tab to leave aim mode. Press Tab again to move to the language selector.
- d60d813: Keep circular danger zones and countdown rings visible across arched bridges in Endless Survival.
- 9e8badc: Keep higher Endless Survival records already saved by another tab and show them when your run ends, even if you cleared no waves.
- b304d55: 準星模式改用滑鼠左鍵開砲。第一次點擊只鎖定游標，再按左鍵才會開砲。仍可按 Enter 或點觸控按鈕開砲。
- 779a462: Keep zombies moving at a consistent speed around obstacles in Endless Survival, even at low frame rates.
- b4c7d4f: Let both modes start when the browser cannot open audio output. Keep your mute preference and retry on a later interaction when sound is enabled.
- 711ae95: With reduced motion enabled, boards and traffic cones settle immediately and any lingering dust disappears, even if you change the setting mid-animation.
- c957c50: Show full armor in Endless Survival only once recovery is complete, so the display matches whether a repair kit will be collected.
- 62bb6e2: Show the correct gear when you reverse direction between frames and the speedometer still shows the same number.

# tiananmen-tank-simulator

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

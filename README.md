# 天安門廣場坦克模擬器

[tiananmen-tank-simulator](https://github.com/narumiruna/tiananmen-tank-simulator) 是以 Three.js 製作的第三人稱駕駛遊戲。駕駛原創履帶車 Kestrel 27 挑戰無限生存，或在自由模式探索廣場、用單側履帶壓過木箱和交通錐。場景參考實景照片與廣場平面圖，但壓縮了地標間距。這不是史實車型或歷史事件的重現。

## 本機遊玩

使用 Node.js 26，以及啟用 WebGL 2 的瀏覽器。在專案目錄執行：

```sh
npm ci
npm run dev
```

開啟 Vite 顯示的網址。要預覽正式版本，先執行 `npm run build`，再執行 `npm start`。

**主選單**：「開始遊戲」直接進入無限生存第 1 波。「自由模式」可不限彈藥探索廣場，沒有殭屍或升級。「遊戲選項」可查看生存規則、設定傷害數字（不顯示、所有敵人或僅頭目），並獨立切換普通殭屍血條。兩項預設都不顯示。遊玩時可從暫停選單返回主選單。

**切換語言**：點右上角音效按鈕旁的地球圖示，選擇 English、日本語或正體中文。切換時不會重新載入或重置場景。首次開啟時，遊戲依瀏覽器的語言偏好順序選用第一個支援的語言；若都不支援，則使用英文。手動選擇的語言會儲存在瀏覽器的 `localStorage`。若瀏覽器禁止儲存，選擇只在目前頁面有效。

## 無限生存

- 擊敗當波頭目即可過關。每 5 波會出現一隻大型頭目。波次間隔只有 6 秒，殘留的殭屍仍會追擊。小地圖上，紅點代表距離不超過 45 的普通殭屍，紅色菱形代表頭目。
- 裝甲和彈藥會隨時間回復。駛過綠色十字維修箱可補 25 點裝甲，駛過黃色條紋彈藥箱可補 3 發。彈藥用完仍能移動、輾壓殭屍和拾取補給。
- 升級時遊戲自動暫停。點選卡片、按 `1`–`3`，或用方向鍵選擇後按 `Enter`。選「保留點數」可在下次升級時一起分配。若瀏覽器拒絕重新鎖定游標，按「繼續駕駛」即可用拖曳或方向鍵操作。
- 裝甲歸零時結算。歷史最佳只計算已通過的波次。再次挑戰會清空本局進度，保留最佳紀錄與偏好。最佳紀錄和顯示選項儲存在目前瀏覽器；若無法儲存，僅在目前頁面有效。

## 自由模式與共用操作

**第一次試駕**：按住 `W` 直行，右履帶會先壓碎木箱，接著左履帶會壓倒交通錐。按空白鍵煞停後，用 `S` 倒車查看碎片。若在前進時直接改按 `S`，車輛會先煞停再倒退。按 `R` 即可重新試駕。

**上橋與撞倒欄杆**：朝北對準任一座金水橋，沿直線穿過長安街的欄杆，車身會隨橋面上坡、下坡。到城樓前可按 `S` 倒車下橋。長安街、花壇步道和橋邊的欄杆只有被車身撞到的區段會倒下。轉向時，車身碰到橋邊或花壇外緣就會停下。欄杆倒下後仍不能開進河裡、花壇或城樓。按 `R` 可復原欄杆。

**準星模式**：在場景內按左鍵，游標會隱藏，準星固定在畫面中央。左右移動滑鼠可轉動砲塔，上下移動則讓砲管隨視角抬高或壓低。鏡頭的俯仰幅度比砲管大，砲塔底座保持貼合車身。這些操作不會改變行駛方向。按右鍵或 `Enter` 開砲，砲口會短暫照亮周圍，鏡頭向後一震，煙塵往兩側散開。

**命中效果**：開砲後約 115 毫秒，準星指向的場景表面會出現亮環，並響起撞擊聲。地面、牆面、樹木、木箱和交通錐各有不同的顏色、飛散效果和音效。俯視時，準星落在車身前方。

**建築破損**：命中建築物時，碎塊會剝落，煙塵散去後仍看得見破洞和裂紋。重複命中同一處會擴大破損範圍。場景會保留最近 32 處破損。按 `R` 可復原場景，並取消尚未出現的命中效果和音效。

準星上的叉號表示命中。建築表面的破損不會讓整棟樓倒塌或改變通行範圍。木箱、交通錐和虛構練習棚仍會碎裂或倒下。路人不會受傷。開啟系統的「減少動態效果」後，保留破損痕跡、較小的閃光與固定大小的亮環，不會震動鏡頭或產生飛散粒子。

按 `Esc` 或 `Tab` 退出準星模式，不會重置場景。若瀏覽器不允許鎖定游標，可按住左鍵拖曳，或直接用方向鍵調整準星。

| 操作                               | 鍵盤與滑鼠                         | 觸控            |
| ---------------------------------- | ---------------------------------- | --------------- |
| 前進、倒退                         | W、S                               | ↑、↓            |
| 左轉、右轉                         | A、D；停車時可原地轉向             | ←、→            |
| 減速、煞車                         | 放開行駛鍵減速；按住空白鍵煞車     | 放開行駛鍵減速  |
| 獨立轉動砲塔                       | 未進入準星模式時左右移動滑鼠       | 單指左右滑動    |
| 準星模式                           | 左鍵進入後移動滑鼠，或使用方向鍵   | 單指滑動        |
| 開砲                               | 準星模式按右鍵，或按 Enter         | 點「開砲」      |
| 環繞觀察                           | 退出準星模式後按住右鍵拖曳         | 雙指滑動        |
| 追車與俯視                         | C 或相機按鈕；滾輪縮放             | 相機按鈕        |
| 暫停、操作說明                     | 退出準星模式後按 Esc，或按暫停按鈕 | 暫停按鈕        |
| 還原車輛、視角和道具（僅自由模式） | R                                  | 暫停 → 重置場景 |

小地圖固定上北，箭頭表示車頭方向，扇形表示鏡頭範圍。右下角顯示速度和行駛狀態（D 前進、N 停車、R 倒退）。在主選單和遊戲中都能用右上角的音效按鈕切換靜音。瀏覽器支援全螢幕時，進入任一模式後會顯示全螢幕按鈕。

## 模型與場景

- [主選單背景](public/menu.webp)取自遊戲場景的靜態畫面。首次選擇「開始遊戲」或「自由模式」時才載入共用 3D 場景，返回主選單後停止更新與繪製。
- [Blender 原始檔](art/kestrel.blend)保留可編輯的零件與共用網格。[遊戲用 GLB](public/models/kestrel.glb)合併靜態網格並烘焙頂點遮蔭。車身 `Hull`、砲塔 `Turret`、砲管 `Barrel`、履帶 `PadL` / `PadR` 和車輪 `WheelL` / `WheelR` 由 [vehicle.ts](src/vehicle.ts) 分別更新。砲管保留拆分前的貼圖座標，子節點 `FlashOrigin` 標示閃光位置。
- [gate.ts](src/gate.ts) 建立城樓、金水橋、華表與旗幟；[world.ts](src/world.ts) 建立廣場與周邊地標。[貼圖](public/textures/)隨遊戲載入，遊玩時不必連線到參考網站。
- 城樓正中央的[毛澤東肖像](public/textures/gate-portrait.png)使用提供的原始照片，未作放大或調色。
- [虛構殭屍](src/survival/figures.ts)的服裝取材自 1949 年至今中國的日常生活，從中山裝式工作服、復古運動服、工廠吊帶褲和反光背心，到現代外送員的保溫箱。頭目沿用對應服裝，另有突變特徵。
- 自由模式的[路人](src/pedestrians.ts)沿橋口兩側的河岸與花壇外側的廣場步道行走，避開上橋通道。暫停時路人會停下，重置後回到出發位置。系統啟用「減少動態效果」時，路人保持靜止。
- [無限生存需求與驗收方式](docs/prd/survival-mode.md) · [自由模式需求與驗收方式](docs/prd/tank-simulator.md) · [場景參考圖與特效參考影片](docs/visual-references.md)

## Development

Install [prek](https://prek.j178.dev/installation/) and run `prek install` to enable the Git hooks.

For an existing Husky checkout, run `git config --local --unset core.hooksPath` before `prek install`.

Run `cd lean && lake build` from the repository root to check the [braking and direction-change proofs](lean/Verifier/SquareMotion83fde9c.lean) and the impact feedback models. The [original model](lean/Verifier/ImpactFeedback922e2f2.lean) preserves three counterexamples from `922e2f2` and checks effect reuse. The [regression model](lean/Verifier/ImpactFeedback.lean) checks the two 650 ms input sequences, delayed contact, reset, and measured high-view traces. These handwritten models do not run TypeScript, Three.js, or Web Audio. This check uses Lean 4.35.0 and runs separately from `npm run ci`.

The UI uses [JSON catalogs](src/locales/) bundled by Vite. Keep message keys aligned with `en.json`, the fallback catalog. To add a language, register its catalog in [src/i18n.ts](src/i18n.ts) and update [the catalog tests](tests/i18n.test.ts).

## Automation

```sh
npm run ci
```

The CI command runs Biome, Vitest, the TypeScript check, and the Vite production build. GitHub Actions also checks the syntax of the [Pages preview script](.github/scripts/select-pages-preview.sh) and runs the Chromium browser tests. To run those tests locally:

```sh
npx playwright install --with-deps --only-shell chromium
npm run test:browser
```

Playwright starts Vite on `127.0.0.1:5174`. Chromium renders at half resolution on each axis to reduce software rendering time without changing CSS layout or touch coordinates. The [browser scenarios](e2e/survival.pw.ts) use the live simulation with fixed encounters. They cover the three languages, pointer lock, touch input, both screen orientations, upgrades, results, replay, and switching to Free Mode. Touch emulation does not measure frame rate or input latency on a physical phone.

[GitHub Pages](.github/workflows/deploy.yml) serves `main` at the site root and one pull request preview at `pr-<number>/`. Only open pull requests from this repository targeting `main` qualify. The latest CI run for the current commit must pass. On a push to `main` or a manual deployment, Pages selects the most recently updated qualifying pull request.

[`prek.toml`](prek.toml) uses the official [Biome hooks](https://github.com/biomejs/pre-commit) to format, organize imports, lint, and apply safe fixes to staged files before each commit. It also uses the official [zizmor hook](https://github.com/zizmorcore/zizmor-pre-commit) with `--pedantic` to audit supported staged YAML files. If a hook changes files, review and stage the changes before retrying the commit.

Run all hooks manually:

```sh
prek run --all-files
```

Keep the Biome hook revision aligned with `@biomejs/biome` in `package.json` and the schema version in `biome.json`. When updating Biome, migrate its configuration with `npm exec -- biome migrate --write`.

GitHub Actions use commit-pinned actions and job-scoped permissions. CI cancels superseded runs. Dependabot waits at least seven days before proposing new dependency versions; security updates are not delayed.

Audit the GitHub Actions and Dependabot configuration:

```sh
prek run zizmor --all-files
```

## Release workflow

This game is a private npm package. Do not publish it to npm. Add a changeset for each releasable change. For example:

```sh
npm run changeset -- --patch tiananmen-tank-simulator -m "Describe the change for players."
```

Biome skips formatting files in `.changeset/` to preserve the YAML front matter in release notes.

Use a minor bump for new features. The [release workflow](.github/workflows/release.yml) manages version pull requests. It uses `PAT_TOKEN` if set. Otherwise, it uses the built-in `GITHUB_TOKEN`. For the built-in token, enable **Allow GitHub Actions to create and approve pull requests** in the repository’s Actions settings.

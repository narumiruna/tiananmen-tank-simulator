# 天安門廣場坦克模擬器

**正體中文** · [English](README.en.md) · [日本語](README.jp.md)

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

**準星模式**：在場景內按左鍵，游標會隱藏，準星固定在畫面中央。左右移動滑鼠可轉動砲塔，上下移動則讓砲管隨視角抬高或壓低。鏡頭的俯仰幅度比砲管大，砲塔底座保持貼合車身。這些操作不會改變行駛方向。再按一次左鍵或按 `Enter` 即可開砲，砲口會短暫照亮周圍，鏡頭向後一震，煙塵往兩側散開。

**命中效果**：開砲後約 115 毫秒，準星指向的場景表面會出現亮環，並響起撞擊聲。地面、牆面、樹木、木箱和交通錐各有不同的顏色、飛散效果和音效。俯視時，準星落在車身前方。

**建築破損**：命中建築物時，碎塊會剝落，煙塵散去後仍看得見破洞和裂紋。重複命中同一處會擴大破損範圍。場景會保留最近 32 處破損。按 `R` 可復原場景，並取消尚未出現的命中效果和音效。

準星上的叉號表示命中。建築表面的破損不會讓整棟樓倒塌或改變通行範圍。木箱、交通錐和虛構練習棚仍會碎裂或倒下。路人不會受傷。開啟系統的「減少動態效果」後，保留破損痕跡、較小的閃光與固定大小的亮環，不會震動鏡頭或產生飛散粒子。木板與交通錐會直接落地，不播放翻滾動畫。

在場景中按 `Esc` 或 `Tab` 退出準星模式後，可直接繼續駕駛，不會重置場景。再按 `Tab` 可移到語言選單。若瀏覽器不允許鎖定游標，可按住左鍵拖曳，或直接用方向鍵調整準星，按 `Enter` 開砲。

| 操作                               | 鍵盤與滑鼠                         | 觸控            |
| ---------------------------------- | ---------------------------------- | --------------- |
| 前進、倒退                         | W、S                               | ↑、↓            |
| 左轉、右轉                         | A、D；停車時可原地轉向             | ←、→            |
| 減速、煞車                         | 放開行駛鍵減速；按住空白鍵煞車     | 放開行駛鍵減速  |
| 獨立轉動砲塔                       | 未進入準星模式時左右移動滑鼠       | 單指左右滑動    |
| 準星模式                           | 左鍵進入後移動滑鼠，或使用方向鍵   | 單指滑動        |
| 開砲                               | 鎖定游標後按左鍵，或按 Enter       | 點「開砲」      |
| 環繞觀察                           | 退出準星模式後按住右鍵拖曳         | 雙指滑動        |
| 追車與俯視                         | C 或相機按鈕；滾輪縮放             | 相機按鈕        |
| 暫停、操作說明                     | 退出準星模式後按 Esc，或按暫停按鈕 | 暫停按鈕        |
| 還原車輛、視角和道具（僅自由模式） | R                                  | 暫停 → 重置場景 |

雙指滑動環繞觀察時，先放開一指不會切回準星模式。要改用單指操作，請先讓兩指都離開畫面，再用一指滑動。

按 `Esc` 關閉一般暫停選單，或在自由模式選擇「重置場景」後，焦點會回到遊戲。可直接按空白鍵煞車。

小地圖固定上北，箭頭表示車頭方向，扇形表示鏡頭範圍。右下角顯示速度和行駛狀態（D 前進、N 停車、R 倒退）。在主選單和遊戲中都能用右上角的音效按鈕切換靜音。瀏覽器支援全螢幕時，進入任一模式後會顯示全螢幕按鈕。

## 模型與場景

- [主選單背景](public/menu.webp)取自遊戲場景的靜態畫面。首次選擇「開始遊戲」或「自由模式」時才載入共用 3D 場景，返回主選單後停止更新與繪製。
- [Blender 原始檔](art/kestrel.blend)保留可編輯的零件與共用網格。[遊戲用 GLB](public/models/kestrel.glb)合併靜態網格並烘焙頂點遮蔭。車身 `Hull`、砲塔 `Turret`、砲管 `Barrel`、履帶 `PadL` / `PadR` 和車輪 `WheelL` / `WheelR` 由 [vehicle.ts](src/vehicle.ts) 分別更新。砲管保留拆分前的貼圖座標，子節點 `FlashOrigin` 標示閃光位置。
- [gate.ts](src/gate.ts) 建立城樓、金水橋、華表與旗幟；[world.ts](src/world.ts) 建立廣場與周邊地標。[貼圖](public/textures/)隨遊戲載入，遊玩時不必連線到參考網站。
- 城樓正中央的[毛澤東肖像](public/textures/gate-portrait.png)使用提供的原始照片，未作放大或調色。
- [虛構殭屍](src/survival/figures.ts)的服裝取材自 1949 年至今中國的日常生活，從中山裝式工作服、復古運動服、工廠吊帶褲和反光背心，到現代外送員的保溫箱。頭目沿用對應服裝，另有突變特徵。
- 自由模式的[路人](src/pedestrians.ts)沿橋口兩側的河岸與花壇外側的廣場步道行走，避開上橋通道。暫停時路人會停下，重置後回到出發位置。系統啟用「減少動態效果」時，路人保持靜止。
- [無限生存需求與驗收方式](docs/prd/survival-mode.md) · [自由模式需求與驗收方式](docs/prd/tank-simulator.md) · [場景參考圖與特效參考影片](docs/visual-references.md)

## 開發

安裝 [prek](https://prek.j178.dev/installation/) 後，執行 `prek install` 啟用 Git hooks。若這個工作目錄先前使用 Husky，請先執行 `git config --local --unset core.hooksPath`，再執行 `prek install`。

在專案根目錄執行 `cd lean && lake build`，檢查[煞車與行駛方向切換的證明](lean/Verifier/SquareMotion83fde9c.lean)及命中效果模型。這項檢查使用 Lean 4.35.0，不包含在 `npm run ci` 中。這些手寫模型不會執行 TypeScript、Three.js 或 Web Audio。

- [原始模型](lean/Verifier/ImpactFeedback922e2f2.lean)保留了 `922e2f2` 的三個反例，並檢查特效重複使用的情況。
- [回歸測試模型](lean/Verifier/ImpactFeedback.lean)檢查兩組長度為 650 毫秒的輸入序列、延遲命中、重置，以及俯視視角的實測紀錄。

介面文字來自 Vite 打包的 [JSON 語言檔](src/locales/)。各語言的訊息鍵名須與 `en.json` 一致。若缺少翻譯，介面會顯示對應的英文文字。新增語言時，請在 [src/i18n.ts](src/i18n.ts) 註冊語言檔，並更新[語言檔測試](tests/i18n.test.ts)。

## 自動化檢查

```sh
npm run ci
```

這個指令依序執行 Biome、Vitest、TypeScript 型別檢查與 Vite 正式版建置。GitHub Actions 另會檢查 [Pages 預覽腳本](.github/scripts/select-pages-preview.sh)的語法。Chromium 端對端測試只在本機執行，不包含在 CI 中：

```sh
npx playwright install --with-deps --only-shell chromium
npm run test:browser
```

Playwright 會在 `127.0.0.1:5174` 啟動 Vite。Chromium 將繪製解析度的寬、高各減半，以縮短軟體繪製時間，不改變 CSS 版面或觸控座標。[瀏覽器測試](e2e/survival.pw.ts)在實際遊戲中預先設定敵人的出現條件，涵蓋三種語言、游標鎖定、觸控操作、直向與橫向畫面、升級、結算、再次挑戰及切換至自由模式。模擬觸控無法測量實體手機的幀率或輸入延遲。

[GitHub Pages](.github/workflows/deploy.yml) 在網站根目錄提供 `main` 版本，並在 `pr-<number>/` 提供一個 pull request（PR）的預覽。只有來源為本儲存庫、目標為 `main` 且仍開啟的 PR 才符合資格。PR 的最新 commit 必須通過最近一次 CI 檢查。推送至 `main` 或手動部署時，Pages 會選擇最近更新且符合資格的 PR。

[`prek.toml`](prek.toml) 使用官方 [Biome hooks](https://github.com/biomejs/pre-commit)，在每次 commit 前為暫存區中的檔案排版、整理匯入、執行 lint 並套用安全修正。官方 [zizmor hook](https://github.com/zizmorcore/zizmor-pre-commit) 會以 `--pedantic` 檢查暫存區中支援的 YAML 檔案。若 hook 修改了檔案，請檢查變更，將檔案重新加入暫存區後再提交。

手動對所有檔案執行全部 hooks：

```sh
prek run --all-files
```

請讓 Biome hook 的版本與 `package.json` 中的 `@biomejs/biome` 及 `biome.json` 的 schema 版本保持一致。更新 Biome 時，執行 `npm exec -- biome migrate --write` 遷移設定。

GitHub Actions 工作流程將每個 action 固定在指定的 commit，並為各 job 分別設定權限。同一分支或 PR 啟動新的 CI 檢查時，先前仍在執行的檢查會自動取消。Dependabot 至少等待七天才會提出相依套件的版本更新，安全性更新不受此限制。

檢查 GitHub Actions 和 Dependabot 設定：

```sh
prek run zizmor --all-files
```

## 發布流程

本遊戲是私有 npm 套件，請勿發布至 npm。每項需要發布的變更都要新增一份 changeset，例如：

```sh
npm run changeset -- --patch tiananmen-tank-simulator -m "說明這項變更對玩家的影響。"
```

為保留版本說明開頭的 YAML 中繼資料，Biome 不會格式化 `.changeset/` 中的檔案。

新增功能時，請使用 `minor` 版本更新。[發布工作流程](.github/workflows/release.yml)會管理版本更新 PR。若已設定 `PAT_TOKEN`，工作流程會使用該權杖，否則使用內建的 `GITHUB_TOKEN`。使用內建權杖時，請在儲存庫的 Actions 設定中啟用 **Allow GitHub Actions to create and approve pull requests**。

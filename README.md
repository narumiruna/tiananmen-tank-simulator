# 天安門廣場坦克模擬器

[tiananmen-tank-simulator](https://github.com/narumiruna/tiananmen-tank-simulator) 是以 Three.js 製作的第三人稱駕駛遊戲。駕駛原創履帶車 Kestrel 27 穿過廣場、環繞觀察地標，或試著用單側履帶壓過木箱和交通錐。場景參考實景照片與廣場平面圖，但壓縮了地標間距。這不是史實車型或歷史事件的重現。

## 本機遊玩

使用 Node.js 26，以及啟用 WebGL 2 的瀏覽器。在專案目錄執行：

```sh
npm ci
npm run dev
```

開啟 Vite 顯示的網址。要預覽正式版本，先執行 `npm run build`，再執行 `npm start`。

**第一次試駕**：按住 `W` 直行，右履帶會先壓碎木箱，接著左履帶會壓倒交通錐。按空白鍵煞停後，用 `S` 倒車查看碎片。若在前進時直接改按 `S`，車輛會先煞停再倒退。按 `R` 即可重新試駕。

**準星模式**：在場景內按左鍵，游標會隱藏，準星固定在畫面中央。移動滑鼠可連續環視並微調高低，不會改變車身行駛方向。按右鍵或 `Enter` 開砲。命中時準星會顯示叉號，練習道具命中時會冒出煙塵與亮環，並播放合成音效；木箱碎裂、交通錐倒下，虛構練習棚的木板也會散落。路人聽到聲響會短暫停步，但不會受傷；地標不可破壞。

按 `Esc` 或 `Tab` 退出準星模式，不會重置場景。若瀏覽器不允許鎖定游標，可按住左鍵拖曳，或直接用方向鍵調整準星。

| 操作                 | 鍵盤與滑鼠                         | 觸控            |
| -------------------- | ---------------------------------- | --------------- |
| 前進、倒退           | W、S                               | ↑、↓            |
| 左轉、右轉           | A、D；停車時可原地轉向             | ←、→            |
| 減速、煞車           | 放開行駛鍵減速；按住空白鍵煞車     | 放開行駛鍵減速  |
| 獨立轉動砲塔         | 未進入準星模式時左右移動滑鼠       | 單指左右滑動    |
| 準星模式             | 左鍵進入後移動滑鼠，或使用方向鍵   | 單指滑動        |
| 開砲                 | 準星模式按右鍵，或按 Enter         | 點「開砲」      |
| 環繞觀察             | 退出準星模式後按住右鍵拖曳         | 雙指滑動        |
| 追車與俯視           | C 或相機按鈕；滾輪縮放             | 相機按鈕        |
| 暫停、操作說明       | 退出準星模式後按 Esc，或按暫停按鈕 | 暫停按鈕        |
| 還原車輛、視角和道具 | R                                  | 暫停 → 重置場景 |

小地圖固定上北，箭頭表示車頭方向，扇形表示鏡頭範圍。右下角顯示速度和行駛狀態（D 前進、N 停車、R 倒退）。第一次操作後啟用音效，右上角可靜音或切換全螢幕，後者只在瀏覽器支援時顯示。

## 模型與場景

- [Blender 原始檔](art/kestrel.blend)保留可編輯的零件與共用網格。[遊戲用 GLB](public/models/kestrel.glb)合併靜態網格並烘焙頂點遮蔭。車身 `Hull`、砲塔 `Turret`、履帶 `PadL` / `PadR` 和車輪 `WheelL` / `WheelR` 由 [vehicle.ts](src/vehicle.ts) 分別更新。
- [gate.ts](src/gate.ts) 建立城樓、金水橋、華表與旗幟；[world.ts](src/world.ts) 建立廣場與周邊地標。[貼圖](public/textures/)隨遊戲載入，遊玩時不必連線到參考網站。
- 城樓正中央的[毛澤東肖像](public/textures/gate-portrait.png)使用提供的原始照片，未作放大或調色。
- [路人](src/pedestrians.ts)沿金水橋前與花壇外側相通的廣場步道行走，不會進入封閉圍欄。暫停時路人會停下，重置後回到出發位置。系統啟用「減少動態效果」時，路人保持靜止。
- [產品需求與驗收方式](docs/prd/tank-simulator.md) · [場景參考圖：照片、地圖與平面配置](docs/visual-references.md)

## Development

Install [prek](https://prek.j178.dev/installation/) and run `prek install` to enable the Git hooks.

For an existing Husky checkout, run `git config --local --unset core.hooksPath` before `prek install`.

To check the [Lean proofs for straight-line braking and direction changes](lean/Verifier/SquareMotion83fde9c.lean), run `cd lean && lake build` from the repository root. This check uses Lean 4.35.0 and runs separately from `npm run ci`.

## Automation

```sh
npm run ci
```

The CI command runs Biome, Vitest, the TypeScript check, and the Vite production build.

[`prek.toml`](prek.toml) uses the official [Biome hooks](https://github.com/biomejs/pre-commit) to format, organize imports, lint, and apply safe fixes to staged files before each commit. It also uses the official [zizmor hook](https://github.com/zizmorcore/zizmor-pre-commit) with `--pedantic` to audit supported staged YAML files. If a hook changes files, review and stage the changes before retrying the commit.

Run all hooks manually:

```sh
prek run --all-files
```

Keep the Biome hook revision aligned with `@biomejs/biome` in `package.json` and the schema version in `biome.json`. When updating Biome, migrate its configuration with `npm exec -- biome migrate --write`.

GitHub Actions use commit-pinned actions and job-scoped permissions. CI checks the game and tests which pull requests qualify for a Pages preview. CI cancels superseded runs. Dependabot waits at least seven days before proposing new dependency versions; security updates are not delayed.

Audit the GitHub Actions and Dependabot configuration:

```sh
prek run zizmor --all-files
```

## GitHub Pages previews

Pages must be configured to use **GitHub Actions**. A passing CI run can deploy the current commit of an open, non-draft pull request from this repository. Forks and the Changesets version branch are excluded. A push to `main` or a manual deployment selects the newest eligible passing pull request. The Pages run summary links to `dev-<short-sha>/` when a preview was included.

## Release workflow

This game is a private npm package. Do not publish it to npm. Add a changeset for each releasable change. For example:

```sh
npm run changeset -- --patch tiananmen-tank-simulator -m "Describe the change for players."
```

Use a minor bump for new features. The [release workflow](.github/workflows/release.yml) manages version pull requests.

The release workflow prefers `PAT_TOKEN` and falls back to the repository's
`GITHUB_TOKEN`. If using the fallback, enable **Allow GitHub Actions to create
and approve pull requests** in repository settings so Changesets can open the
version PR. No npm publishing credential is needed for this private package.

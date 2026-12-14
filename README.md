# 天安門廣場坦克模擬器

[tiananmen-tank-simulator](https://github.com/narumiruna/tiananmen-tank-simulator) 是以 Three.js 製作的第三人稱駕駛遊戲。駕駛原創履帶車 Kestrel 27 穿過廣場、環繞觀察地標，或試著用單側履帶壓過木箱和交通錐。場景參考實景照片與廣場平面圖，但壓縮了地標間距。這不是史實車型或歷史事件的重現。

## 本機遊玩

使用 Node.js 26，以及啟用 WebGL 2 的瀏覽器。在專案目錄執行：

```sh
npm ci
npm run dev
```

開啟 Vite 顯示的網址。要預覽正式版本，先執行 `npm run build`，再執行 `npm start`。

**第一次試駕**：按住 `W` 直行，右履帶會先壓碎木箱，接著左履帶會壓倒交通錐。按空白鍵煞停後，用 `S` 倒車查看碎片。按 `R` 即可重新試駕。

| 操作                 | 鍵盤與滑鼠                     | 觸控            |
| -------------------- | ------------------------------ | --------------- |
| 前進、倒退           | W、S                           | ↑、↓            |
| 左轉、右轉           | A、D；停車時可原地轉向         | ←、→            |
| 減速、煞車           | 放開行駛鍵減速；按住空白鍵煞車 | 放開行駛鍵減速  |
| 獨立轉動砲塔         | 在場景內左右移動滑鼠           | 單指左右滑動    |
| 環繞觀察             | 按住右鍵拖曳                   | 雙指滑動        |
| 追車與俯視           | C 或相機按鈕；滾輪縮放         | 相機按鈕        |
| 暫停、操作說明       | Esc 或暫停按鈕                 | 暫停按鈕        |
| 還原車輛、視角和道具 | R                              | 暫停 → 重置場景 |

小地圖固定上北，箭頭表示車頭方向，扇形表示鏡頭範圍。右下角顯示速度和行駛狀態（D 前進、N 停車、R 倒退）。右上角可開啟音效及切換全螢幕，後者只在瀏覽器支援時顯示。

## 模型與場景

- [Blender 原始檔](art/kestrel.blend)保留可編輯的零件與共用網格。[遊戲用 GLB](public/models/kestrel.glb)合併靜態網格並烘焙頂點遮蔭。車身 `Hull`、砲塔 `Turret`、履帶 `PadL` / `PadR` 和車輪 `WheelL` / `WheelR` 由 [vehicle.ts](src/vehicle.ts) 分別更新。
- [gate.ts](src/gate.ts) 建立城樓、金水橋、華表與旗幟；[world.ts](src/world.ts) 建立廣場與周邊地標。[貼圖](public/textures/)隨遊戲載入，遊玩時不必連線到參考網站。
- [產品需求與驗收方式](docs/prd/tank-simulator.md) · [場景參考圖：照片、地圖與平面配置](docs/visual-references.md)

## Development

Install [prek](https://prek.j178.dev/installation/) and run `prek install` to enable the Git hooks.

For an existing Husky checkout, run `git config --local --unset core.hooksPath` before `prek install`.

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

Use a minor bump for new features. The [release workflow](.github/workflows/release.yml) manages version pull requests.

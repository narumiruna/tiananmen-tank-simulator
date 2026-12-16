# 遊戲持續改進：無限迴圈

Created: 2026-12-16
Updated: 2026-12-16

## Goal

**這是無限迴圈。只有使用者主動中斷，迴圈才結束。** 不設輪數、PR 數量、執行時間或重試次數上限。完成一輪不是完成整個任務。

每輪只改善一件事，開一個 PR。最新 commit 的 CI 通過後，直接從這個分支開始下一輪，形成堆疊式 PR（stacked PRs），不等合併。

這是給 coding agent 的執行指令，不是排程器。使用者可用以下指令啟動：

> 依照 LOOP.md 啟動無限迴圈，直到我主動中斷。授權你逐輪改進遊戲、推送分支、開 PR、觸發 CI 並修復失敗。每輪通過後直接繼續，不必請示，不要合併 PR。

```mermaid
flowchart TD
    A[選一個主題，取得改善前的證據] --> B[提出想法與計畫，審查並驗證假設]
    B -->|有反例或無法驗收| A
    B -->|可驗收| C[實作、測試、比較前後差異]
    C -->|未達標| B
    C -->|達標| D[開一個 PR]
    D --> E{最新 commit 的 CI 通過？}
    E -->|尚未完成| E
    E -->|失敗| F[修復、重測、推送至同一個 PR]
    F --> E
    E -->|通過| G[以本輪分支為下一輪的 base]
    G --> A
    H[任一階段收到使用者中斷] --> I([停止迴圈])
```

## Plan

每輪重用這份清單。用 `git rev-parse --git-path loop-state.md` 取得本機紀錄路徑，每完成一步就更新進度與下一步。結果寫進 PR，不要每輪修改 `LOOP.md`。

### 1. 確認起點

- [ ] 確認 Node.js 26、GitHub CLI 登入及推送、開 PR、執行 Actions 的權限。執行 `git status --short --branch`、`git fetch origin` 和 `gh pr list --author @me`，對照本機紀錄。若有未完成的輪次，先續做，不要重開或混入其他工作。
- [ ] 新一疊從 `main` 開始。之後將上一輪 PR 的來源分支設為 `base`，確認 PR 仍開啟，且 `origin/$base` 的 SHA 正是已通過 CI 的版本。用乾淨的工作目錄切到該版本，首次執行或依賴變動後執行 `npm ci`。
- [ ] 讀取 [AGENTS.md](AGENTS.md)、[README](README.md) 和本輪涉及的模式需求：[生存模式](docs/prd/survival-mode.md)、[俯視生存](docs/prd/overhead-survival.md)、[自由模式](docs/prd/free-mode.md)或[痛車模式](docs/prd/itasha-mode.md)。下表是分支關係範例，不是固定待辦清單。

| 輪次 | 本輪來源分支（head）         | PR 目標分支（base）          |
| ---- | ---------------------------- | ---------------------------- |
| 1    | `narumi/fix/bridge-edge`     | `main`                       |
| 2    | `narumi/feat/bridge-shadows` | `narumi/fix/bridge-edge`     |
| 3    | `narumi/perf/shadow-updates` | `narumi/feat/bridge-shadows` |

### 2. 選題、提案與審查

- [ ] 從試玩、測試、截圖或效能紀錄找出玩家能感受到的問題。優先處理可重現、影響大且能在一個 PR 內驗收的問題。影響相近時，優先選近期沒做過的主題。暫時找不到題目就換模式、操作方式或場景繼續探索，不要結束迴圈或湊出無意義的 PR。
- [ ] 選一個主題，將 `head` 命名為 `narumi/<type>/<short-description>`，執行 `git switch --no-track -c "$head" "origin/$base"`。記下起點 SHA，依下表取得改動前的證據。

| 主題     | 改動前                                                                                                       | 改動後如何驗收                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| 物理效果 | 固定起點和輸入，記錄不同幀長下的軌跡、煞停距離或橋面接觸狀態。                                               | 用相同輸入重跑，對照預先訂好的誤差範圍；補上邊界、低幀率和重置測試。                                           |
| 遊戲體驗 | 實際走一次玩家流程，例如升級後返回遊戲，指出哪一步容易誤操作。                                               | 重走同一流程，對照操作次數、狀態與回饋；按影響範圍檢查鍵鼠、觸控及不同語言。                                   |
| 美術細節 | **先截圖並看圖，再提案。** 標出輪廓、光影、比例或遮擋問題，必要時對照[場景參考](docs/visual-references.md)。 | 固定視窗、繪圖比例、鏡頭、位置及遊戲時間，並排查看前後截圖。動態效果取相同時間點的連續畫面，另換視角檢查破圖。 |
| 效能     | 在同一裝置、瀏覽器和場景暖機，重播固定路線至少三次，記錄幀時間中位數與第 95 百分位或其他目標指標。           | 用同樣條件重測，列出數值與波動。改善要超出量測雜訊，且不能靠降低畫質或刪除玩法達成。                           |
| Bug 修復 | 寫出最短重現步驟，讓回歸測試在原版因預期原因失敗。                                                           | 確認同一測試在修復後通過，再測相鄰的正常情境。                                                                 |

- [ ] 根據證據提出 2–3 個想法，選一個並說明理由。寫下「現象與基準 → 預期改變 → 修改位置與步驟 → 驗收條件 → 不能退步的行為」。其他想法留給後續輪次。
- [ ] **實作前先審查計畫。** 嘗試找出能推翻假設的反例，檢查是否有更簡單的解法、是否影響另一個模式，以及測試能否區分新舊行為。記錄審查結論；有疑點就修訂並重審。

### 3. 用 Lean 4 驗證可證明的主張

**每個主題都要判斷是否適用，尤其是物理效果。** 若核心主張可表成精確命題，例如「把同一段煞車時間拆成兩步不改變總位移」，先列出假設、單位和邊界，再證明或找反例。

- [ ] 可形式化時，參考[既有運動模型](lean/Verifier/SquareMotion83fde9c.lean)，在 `lean/Verifier/` 建立或更新模型，從 [lean/Verifier.lean](lean/Verifier.lean) 匯入。執行 `(cd lean && lake build)` 並用 `#print axioms` 檢查定理，不以 `sorry`、`admit` 或新增公理代替證明。
- [ ] 有反例就回到計畫，將反例轉成回歸測試。證明成立仍須用 Vitest 對照實際 TypeScript 的運算、浮點誤差和邊界；模型證明不等於遊戲實作已驗證。純視覺偏好或實機效能則寫明不適用的原因，改用截圖或量測。

### 4. 實作並開 PR

- [ ] 只實作本輪計畫，補測試和受影響的文件。需要發布的變更依 [AGENTS.md](AGENTS.md) 執行 `npm run changeset -- --patch tiananmen-tank-simulator -m "$summary"`。`summary` 說明玩家可見的改變；新功能改用 `--minor`。
- [ ] 依第 2 節的條件驗收，若實作改變模型假設，回到第 3 節重新驗證。每輪執行 `bash -n .github/scripts/select-pages-preview.sh` 和 `npm run ci`。涉及操作、介面或畫面時另跑 `npm run test:browser`，並實際檢查變更場景。Lean 和瀏覽器測試都不在 `npm run ci` 內。
- [ ] 只暫存本輪檔案，檢查 `git diff --cached`，以 Conventional Commits 提交。用 `git diff "origin/$base...HEAD"` 確認 PR 只有本輪差異；未達驗收條件就繼續修正，不開空 PR。
- [ ] 準備符合 Conventional Commits 的 `title` 和 PR 說明檔 `body`。寫明本輪主題、上一個 PR 連結、玩家可見的結果、計畫審查結論、前後證據、測試結果和限制。美術輪用 `--attach` 附上前後截圖，不把比較圖提交到遊戲資產。

```sh
git push -u origin "$head" &&
  gh pr create --base "$base" --head "$head" --title "$title" --body-file "$body"
```

### 5. 等待 CI，失敗就修同一個 PR

[CI 設定](.github/workflows/ci.yml)只會自動檢查目標為 `main` 的 PR。**堆疊第二層起，沒有檢查不代表通過。** 每次開 PR 或推送修正後，都按實際 `base` 選擇事件：

1. `base` 是 `main`：設 `event=pull_request`，等待自動建立的 CI。不要用手動執行取代 PR 檢查。
2. `base` 是上一輪分支：設 `event=workflow_dispatch`，對本輪 **head** 執行 `gh workflow run ci.yml --ref "$head"`。這會測試整疊程式碼，不是 GitHub 的 PR 合併測試。續跑時先查該 SHA 是否已有對應執行，避免重複觸發。

將 `pr` 設為本輪 PR 編號。只追蹤與本機 `HEAD` 一致的遠端版本：

```sh
sha=$(gh pr view "$pr" --json headRefOid --jq .headRefOid) &&
  test "$sha" = "$(git rev-parse HEAD)" &&
  gh run list --workflow ci.yml --event "$event" --branch "$head" --commit "$sha" \
    --limit 1 --json databaseId,status,conclusion,url
```

- [ ] SHA 不符時先釐清分支變動。查詢成功但結果為空時，每 15 秒再查，兩分鐘後仍為空就檢查觸發條件、合併衝突和權限。不要一直空等。
- [ ] 將 `databaseId` 記為 `run`，執行 `gh run watch "$run" --exit-status`。若檢查被取消，找出接替的執行；沒有接替時查明原因再重跑。
- [ ] 失敗時用 `gh run view "$run" --log-failed` 找出原因。本機重現、修正、重跑驗收與本機檢查，再提交並推送至**原分支**，從本節開頭追蹤新 SHA。只有確認為暫時性基礎設施問題時才重跑原檢查。不要停用測試、放寬門檻或跳到下一輪。
- [ ] 完成後重新查詢 `gh pr view "$pr" --json state,baseRefName,headRefOid` 和最新 CI。只有 PR 仍開啟、目標分支與 SHA 未變、對應 CI 為 `completed` / `success`，且其他必要檢查都通過，才能記錄成功。將 SHA 和 CI 連結補到 PR。

## Completion Checklist（只判定本輪）

- [ ] 本輪只有一個主題、一個 PR，目標分支正確，前後證據符合事先寫下的驗收條件。
- [ ] 本機驗證與最新遠端 CI 均通過。記錄輪次、主題、`base`、`head`、SHA、PR 和 CI 連結，簡短回報結果。
- [ ] **立即回到第 1 節**，以剛通過的分支為下一輪起點。不要自動合併、刪除分支或等待人工 review。

## 等待、續跑與停止

- **外部受阻 → 留在原步驟。** 權限不足、服務中斷或堆疊衝突時，記下原因與恢復條件。可重試的錯誤逐步延長重試間隔；需要使用者處理時，說明所需操作並等待。恢復後自動續做，不跳輪、不宣告完成。
- **執行環境意外中斷 → 從紀錄恢復。** 執行器重新啟動後，先核對本機紀錄、分支、PR 和最新 CI，再從未完成的步驟繼續。不重複開 PR 或觸發同一次 CI。
- **堆疊有變動 → 重新核對。** 整疊已合併就從最新 `origin/main` 開新一疊。若只有部分合併、上游分支改寫或 PR 改了目標，先核對剩餘 PR 的依賴、差異和 CI。不要擅自強制推送或覆寫他人的工作。
- **使用者主動中斷 → 立即停止。** 不必等本輪或 CI 結束。保留現有工作，不再推送、開 PR、重試或開始下一輪。只有使用者再次要求啟動才恢復。

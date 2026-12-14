# 🎮 NEON OVERDRIVE ONLINE

2.5D 霓虹彈幕生存 × DIY 戰機 × **多人團隊對戰**

## 🌐 免費聯機方案（APK / 網頁互通）
- 使用 **PeerJS**（開源 WebRTC P2P）＋ **官方免費公共信令伺服器**（`0.peerjs.com`）
- 網頁版與 APK 使用同一套代碼、同一個 PeerJS 伺服器 → **完全互通**
- 無需部署伺服器、無月費、無帳號

### 玩法
1. 主選單 → 🌐 聯機對戰 → **創建房間**（產生 6 位房間碼）
2. 其他玩家 → **加入房間**（輸入房間碼）
3. 選擇陣營（🔴紅隊 / 🔵藍隊）
4. 主機點擊 **開始對戰**
5. 場地會隨機生成 **圓形障礙物**（可阻擋子彈與玩家）
6. ⏱️ 對戰限時 5 分鐘，時間到時擊殺最多一方獲勝（同分平局）

## ⬢ 成長系統
- **永久強化（Armory）有上限**：火力/裝甲/護盾 Lv.15、暴擊 Lv.12、財富 Lv.10、引擎 Lv.8；可以 **×1 / ×10** 一次買多級，星幣唔夠會買到買得起嘅級數並提示差額，滿級顯示 MAX。舊存檔超上限嘅級數會自動遷移並退款。
- **命座 C1–C6**：抽獎抽到重複機體升命座，每級解鎖新技能；滿命後重複機體轉星幣。
- **三選一升級**：升級揀技能卡疊加（多重射擊、穿透、彈射、環繞刃、無人機、閃電、飛彈、吸血等），效果即時喺戰鬥顯示。
- **成就自動入帳**：完成成就星幣即時入帳，唔使手動領；成就頁顯示獎勵同已入帳狀態。

## ⬢ DIY 工坊
- 改彈幕**形狀、顏色（色票 + 自訂 HEX）、軌跡、大小**，即時生效、自動儲存，有動畫預覽；聯機其他玩家會睇到你嘅彈幕外觀（判定統一不變）。
- **按鍵佈局**：拖拉戰鬥按鍵、調大小/透明度/吸附，PUBG 式編輯。

## ✦ 視覺
- 全 cyberpunk + neon UI（Orbitron / Noto Sans TC / Share Tech Mono）、自製霓虹控件（segmented / toggle / slider / swatches / toast / modal），無原生彈窗。
- 戰鬥 VFX：霓虹光暈、粒子、震波、閃電、完美格擋子彈時間；畫質 governor 會按 FPS 自動調整解析度。

## 🔑 優惠碼
設置 → 🎟️ 活動優惠碼：**`@qwerty@`**
- 解鎖免廣告特權
- 解鎖特權面板（無限星幣、必出機體、全解鎖等）
- 紀錄與成就恢復正常

## 📱 APK 下載
GitHub Actions 自動打包 → Actions → 最新 Run → Artifacts → `NeonOverdriveOnline-APK`

## 🗂️ 網頁版本
推送到 `main` 分支後，`gh-pages` 分支自動生成，可透過 GitHub Pages 訪問。

## 🎨 熱更新
設置 → 熱更新伺服器網址（輸入你的 gh-pages 網址）

## 🕹️ 操作
- 移動：WASD / 方向鍵 / 觸控拖曳；瞄準開火：滑鼠按住左鍵 / 觸控第二指 / F·K 向移動方向開火（自動只限 AFK）
- 傳送：WARP 或 Space（九宮格）
- 完美格擋：J / PARRY 按鈕
- NOVA：E
- AFK 託管：AUTO 按鈕（房主可整局禁用）

## ✨ Quality Pack (20261214-quality2)
- Frame diagnostics: FPS pill shows p95 frame time; governor samples only in play, p95-aware, 2.5s tier-change cooldown (no flap).
- Game feel: hit-stop (≤120ms, reduced-motion off), hurt edge-flash, shield-break feedback, layered throttled audio, haptics.
- Readability: enemy bullets are dark-outlined white-core diamonds drawn last; sniper/boss dashed telegraph; glow-OFF keeps short direction trails; enemy hit-flash + scaled HP bars.
- Multiplayer: adaptive interpolation delay 45–130ms from snapshot jitter; LINK diag shows jitter/interp/p95; error-adaptive reconciliation.
- Onboarding: 30s skippable tutorial for new saves (existing players migrated to done), replay from Help (?).
- Balance: boss HP 700+wave*300 → 620+wave*220; XP curve 1.5 → 1.42; waves 1–2 spawn slightly gentler. Rationale/sim: `node tests/quality-sim.mjs`.
- Local-only playtest telemetry (aggregate, on-device, never uploaded) shown in Help.

### Real-device test script (2 phones, different networks if possible)
1. Open the live URL, confirm build stamp `20261214-quality2` bottom-right.
2. Solo: play to wave 5 boss; note FPS/p95 pill, hurt flash, sniper telegraph, boss TTK feel.
3. Online: phone A creates room, phone B joins with code, both pick hull + Ready, host starts.
4. Both move/fire manually 1 minute; check LINK diag jitter/interp, rubber-banding, bullet readability.
5. Phone B locks screen 20s mid-match, unlocks: seat should resume (60s grace), no settlement loss.
6. Finish or wait out timer: settlement shows winner/MVP/K-D; host rematches via lobby ready-up.
7. Report: build stamp screenshot + LINK diag line + any stage that failed.

## 🔥 Chaos Pack (20261214-chaos1)
13 個新系統（`chaos.js`，SP 為主，懸賞喺 MP）：
- **OVERDRIVE 狂熱值**：連殺儲 heat（T0–T4），傷害/星幣倍率升，敵人更快、你更脆；撳 C 或 CASH OUT 鎖定獎勵。
- **地圖事件**（約每45秒輪換，3秒預警）：霓虹風暴縮圈、旋轉雷射格、金色小偷（追殺攞 loot）、黑洞。
- **Co-op Boss / 鏡像 Boss**（主選單）：弱點（x3傷害）、階段轉換、全屏雷射可完美格擋反射；鏡像複製你嘅機體彈幕同 build（sqrt 縮放）。Co-op 目前係單人 encounter + 可序列化狀態，MP 未做 server sim。
- **武器進化**：閃電+飛彈=風暴飛彈、環繞+吸血=血色鋸輪、穿透+彈射=滿屏折射。
- **90秒每日挑戰**：日期種子鎖定敵人類型/事件，完局即刻 rematch。
- **偷精英武器**：殺精英偷狙擊/散射/雷射 30秒。
- **死亡倒流**：每局一次，倒流5秒 + ghost replay，星幣回復到快照（防複製）。
- **魔鬼交易**：升級三選一有機會出現詛咒卡（扣半血換傳說 / 敵快25%星幣x5 / 玻璃大炮）。
- **節拍 BGM**：128 BPM beat clock，layer 跟狂熱值升；啱 beat 格擋 +傷害 buff。
- **Warp 賭博房**：紫色「?」傳送門，入去 50% 寶藏 / 50% 陷阱。
- **MP 懸賞領先者**：最高擊殺者（≥3、無並列）被標記，懸賞池隨時間增長；你殺到佢有星幣獎勵（由同步 kills/deaths 推導，各 client 一致）。
- **Build Code**：主選單 🔗 複製/貼上 `NEON1....` code，重現 build+種子 90秒挑戰，壞 code 會拒絕。

Tests: `node tests/chaos-test.mjs && node tests/chaos-smoke.mjs`

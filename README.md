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
- **永久升級（一個）Lv0–100**：核心、引擎/噴口、火力、裝甲、財富、暴擊、護盾、幽靈艦隊、狂熱引擎、改裝威力全部合併，一級同時升全部；可以 **×1 / ×10** 買，滿級等於舊合併滿級。舊存檔按進度換算等級，多出嘅花費一次性退款。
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
- 傳送：長按雷達小地圖放大地圖，拖曳揀位、鬆手傳送（Space 開圖、方向鍵揀位、Enter 確認、Esc 取消）
- 狂熱加速：C（消耗全部狂熱短暫加速）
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
- **OVERDRIVE 狂熱值**：連殺儲 heat（T0–T4），傷害/星幣倍率升，敵人更快、你更脆；撳 C 或「狂熱加速」消耗全部狂熱短暫加速（uifix11 起唔再派星幣）。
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

## ⏰ Chaos Pack 2 (20261215-chaos2)
6 個系統（`chaos.js` chaos2 section + MP server/host；原 8 個，時空拍賣同維度錨點已於 uifix4 取消）：
- **鬧鐘彈幕 ALARM BARRAGE**：約每30秒（wave2+）敵彈凍結一拍，再跟 128 BPM 節奏波爆發；凍結時啱 beat 格擋可震碎全場敵彈換星幣，啱 beat Warp 有 buff。
- **靈魂互換 SOUL SWAP**：MP PvP 擊殺即刻同對手交換機體/命座/狂熱/技能冷卻/飛行中子彈歸屬，殺手 3 秒無敵（server sim + PeerJS host 雙邊權威）。SP 殺鏡像 Boss 換佢個 build。
- **子彈改裝系統 BULLET MOD SYSTEM**：喺永久升級面板預先揀最多 5 個改裝（追蹤/分裂/穿透/彈射/連鎖/吸血/環繞/無人機）合成第三代子彈行為，戰鬥自動生效，唔使戰鬥中途揀。
- **霓虹塗鴉牆 NEON GRAFFITI**：擊殺/完美格擋留低發光塗鴉，企喺上面 +傷害；充能 100% 觸發 GRAFFITI NOVA。
- **幽靈艦隊 GHOST FLEET**：主選單 👻 貼 Build Code 打佢嘅幽靈機體（90秒），擊破跌 build 碎片 + 升級；經典模式 wave6+ 每3波幽靈突襲。
- **病毒感染戰 VIRAL INFECTION**：SP 病毒載體近距離擊殺/接觸令你感染，15秒內殺敵傳染出去兼解毒攞獎，唔係就爆。MP 首殺播毒，殺人傳染/解毒，過期爆炸（server/host 權威）。

Tests: `node tests/chaos-test.mjs && node tests/chaos-smoke.mjs && node --test server/test.mjs`

## 📱 UI Friendly (20261215-uifix1)
手機 UI 大修（參考 Genshin 嘅乾淨 HUD + Brawl Stars 嘅大掣/稀有度色，NEON 自己配色，冇用任何原作素材）：
- 修 bug：chaos status 每 tick append 導致重複堆疊成高柱——改 replace-only，icon+timer 最多 4 個。
- 公告 toast / Boss bar / GOD banner 移到 HUD 下面，唔再遮 HP/SHD/AFK/GOD/小地圖。
- HEAT / BOOST / status 搬左下，唔再同 AUTO/WARP/NOVA/PARRY 重疊或出界；觸控版唔顯示鍵盤提示。
- 塗鴉改淡色細圈（alpha ≤0.16 + 幼邊），唔再遮敵人/子彈。
- 圓形小地圖、PARRY 大圓「爆發掣」、技能圓掣 + 冷卻掃描；直屏隱藏 FPS/DIY/設置/全屏（暫停選單入面有），減少文字。
- Build/loadout：機體卡 chunky 化 + UR/SSR 稀有度色邊、選中機體放大做 hero card、升級卡大圓角 + 稀有度色、改裝大卡揀選。

Tests: `node tests/chaos-test.mjs && node tests/chaos-smoke.mjs && node tests/client-harness.mjs && node tests/quality-sim.mjs && node --test server/test.mjs`

## 🛩️ Lobby Overhaul (20261215-uifix2)
開始界面大改（Cyberpunk 2077 切角 panel + 危害黃點綴、Genshin 乾淨層次、PUBG 大廳佈局，全部原創 NEON 設計，冇用原作素材）：
- 大廳：飛機做主角（即時動畫預覽 + 名稱/稀有度/命座/數值）、一個大 PLAY、模式改做單一 selector（經典/90秒每日/Co-op/鏡像/幽靈/聯機）、Build Code 收做細工具掣、抽獎/強化/命座/成就做底部 dock。
- 系統強化：SPLICE / HEAT / GHOST 用星幣強化（Lv.0-10，效果真接 chaos 系統）。
- 新皮膚：飛機 +3（浪人/魔鬼魚/神盾，星幣解鎖，新剪影）、核心皮膚 x6（脈衝/光環/蜂巢/星芒/深淵之眼/日冕）、噴射皮膚 x6（雙子/太陽/紫焰/緋紅/翡翠/虛空），開始界面 🎨 皮膚三 tab 即時預覽，戰鬥入面反映。
- AI 圖（只用 NVIDIA flux.2-klein-4b）：大廳背景 WebP 壓縮內嵌，載入失敗自動 fallback 程序繪圖。
- 戰鬥 HUD 再 declutter：切角 panel、直屏隱藏 LV/星幣 pill。

Tests: `node tests/chaos-test.mjs && node tests/chaos-smoke.mjs && node tests/client-harness.mjs && node tests/quality-sim.mjs && node tests/lobby-test.mjs && node --test server/test.mjs`

## 🛩️ Armory Systems + Splice Pre-pick + Skin Art (20261215-uifix3)
- 取消大廳正面系統四格，大廳更乾淨（飛機主角、PLAY、模式 selector、底部 dock、ARMORY）。
- 系統強化搬入 ARMORY，與永久強化同款卡片（Lv.0-10、×1/×10、目前→下一級效果）；已買等級保留，summary 分開顯示「系統 x/30」，唔影響原本 ΣLv 75/75。
- 改裝改為開始界面預選：喺 ARMORY 改裝系統卡揀定最多 5 個改裝，戰鬥自動生效；戰鬥入面冇 splice 掣、冇 G 鍵彈窗、冇 status 顯示。強化改為改裝傷害 potency（+3%/級至 Lv10、之後 +2%/級、Lv20 上限 x1.50）。
- 皮膚選擇圖：簡約霓虹線條圖，每款不同形狀（程序 SVG，唔用 AI 相）。

Tests: `node tests/chaos-test.mjs && node tests/chaos-smoke.mjs && node tests/client-harness.mjs && node tests/quality-sim.mjs && node tests/lobby-test.mjs && node --test server/test.mjs`

## ✂️ 系統精簡 + 線條皮膚 (20261215-uifix4)
- 取消維度錨點同時空拍賣兩個系統（戰鬥掣/鍵盤/ARMORY 卡/overlay 全部移除）；已買錨點強化等級按原成本曲線一次性退款入星幣，唔會重複退。
- 皮膚同選擇圖改簡約線條：12 機體各有不同剪影、6 核心不同形狀、6 噴射不同火焰線形；戰鬥同大廳渲染都係薄霓虹線 + 淡底，唔再用 AI 相/機身 pattern。剩低 AI 資產只有大廳背景圖。
- 修「突然 system offline」：通關顯示「🏆 通關 // 勝利」、90 秒模式時間到顯示「⏱️ 時間到」，只有真死亡先係「系統離線 // 戰敗」；限時模式最後 10 秒有倒數警告；舊局延遲結算唔會誤殺新局；REMATCH 保持同一模式（經典唔會變 90 秒每日）。

Tests: `node tests/chaos-test.mjs && node tests/chaos-smoke.mjs && node tests/client-harness.mjs && node tests/quality-sim.mjs && node tests/lobby-test.mjs && node --test server/test.mjs`

## ◎🔥 每隻機核心/引擎升級 + 畫質增強 (20261215-uifix5)
- 取消核心皮膚同噴射皮膚：唔再分開揀 pattern/顏色。已買解鎖一次性全額退星幣（唔會重複退）。
- 每隻機有自己嘅核心 Lv0–10 同引擎 Lv0–10（🎨 飛機 · 升級入面升，×1/×10，顏色同形狀跟機體，等級愈高核心愈大/多環、尾焰愈長、雙噴口拖尾愈長（噴口永遠保持兩個））。成本 ₵800 起每級 ×1.55，每條 track 滿級約 ₵115k。
- 核心：每級傷害 +2%、護盾 +6、暴擊 +0.5%、射擊間隔 -1%；Lv3 護盾回復 x1.5、Lv6 NOVA 冷卻 -15%/範圍 +15%、Lv10 每 5 秒核心脈衝範圍傷害。
- 引擎：每級速度 +1.5%、WARP 冷卻 -3%、拾取範圍 +6；Lv3 後燃尾焰傷害、Lv6 WARP 衝擊波、Lv10 WARP 重置格擋 + 短暫守護。
- 核心/引擎加成只喺單人模式生效；聯機模式停用（唔同步等級，伺服器權威唔受 client 數值影響），聯機機體顯示基礎核心/引擎。
- 畫質：機體漸變機身 + 面板線/座艙、核心光暈、引擎分層尾焰；敵人內層裝甲、子彈深色描邊、寶石菱形、粒子拖尾、衝擊波回聲環、背景星塵/格點、電影暗角。全部跟 qualityMode（hd/auto/smooth）同 VFX tier：Smooth 同高 tier 自動減效果保流暢，子彈/敵人永遠最清楚。

## 🔥 雙噴口拖尾 + 高像素 (20261215-uifix6)
- 引擎噴口永遠保持兩個（Lv0–10、所有機體、大廳/戰鬥/聯機都係雙噴口），升級只令尾焰同拖尾更長更光，唔會變三噴口；Lv10 排氣環係圍住兩個噴口嘅雙環。
- 加雙拖尾：兩個噴口各一條機體顏色嘅漸淡拖尾，長度跟引擎等級同移動速度；戰鬥有粒子拖尾（Smooth 模式/VFX 高 tier 自動關閉保流暢），大廳 hero 同聯機機體都有雙拖尾。
- 拉高像素：HD 畫質 DPR 上限 2.5→3.0（下限 2.0→2.5）、Auto 2.0→2.5（下限 1.5→2.0），Smooth 不變；大廳 hero 畫布改用真 DPR 解像度、機體放大，線條更銳利。效能 governor 照舊先減特效、後減 DPR。
- 修大廳重疊：底部 dock 唔再 sticky 浮喺地圖卡上面，矮螢幕（瀏覽器工具列可見）自動壓縮 hero/間距，地圖、PLAY、dock 全部唔重疊唔裁切。

## 透明玻璃 UI + 改裝系統 (20261215-uifix9/uifix10)

- 改裝系統：ARMORY 預選最多 5 個改裝（舊存檔 2 個照用），混合有上限（最強一對組合 + 其餘改裝效果，組合傷害上限 x1.30）；改裝強化上限 Lv10→Lv20（改裝傷害上限 x1.30→x1.50，系統總上限 x/40）。

- 所有界面同按鈕變透明（玻璃面板，alpha 約 0.24–0.46），背景圖保持全強度顯示；霓虹邊框、圖示同文字保持清晰。
- 選中狀態改半透明高亮 tint；進度條/pip/圓點等填充保持實色方便睇數值。唔用 backdrop-filter blur，保手機效能。

## 主題線條圖示 + 大廳精簡 (20261215-uifix8)
- 全 UI 改用主題線條圖示（`icons.js`，60+ 個手繪 SVG：反應爐核心、雷達掃描、星圖命座、機庫強化、準星、齒輪等），跟設置齒輪同一描邊風格，盡量唔用 emoji；機體名唔再有 emoji 前綴（id 不變，存檔/聯機/Build Code 不受影響）。
- 取消底部 dock：強化同命座按鈕移除（強化經永久強化 bar、命座經飛機·升級 sheet 照樣入到）；抽獎同成就搬上頂部工具列，喺設置同 [?] 說明隔離。
- 光效唔再強制：Neon Glow 恢復開關，預設關閉（舊存檔升級時自動關一次，之後跟玩家選擇）；開啟後回復全部霓虹光暈同特效光。雷達小地圖強制 ON 同 HD/HDR 強制照舊。

## 強制開啟：雷達地圖 + HD/HDR (20261215-uifix7)
- 取消雷達小地圖開關：顯示雷達小地圖強制 ON，設定入面鎖定顯示，舊存檔關閉咗都會自動開返。（大廳戰場地圖選擇照舊，唔受影響。）
- 強制 HD/HDR：畫面清晰度鎖定清晰 HD/HDR（DPR 上限 3.0、下限 2.5），冇得切換 Auto/流暢；舊存檔設定自動覆寫。緊急效能 governor 只會喺 FPS 跌嗰陣先減特效、再減 DPR 至 2.5 下限（唔會低過、唔會轉模式），係最後保底。

## 狂熱加速 + 雷達傳送 (20261215-uifix11)
- CASH OUT 改為「狂熱加速 BOOST」：T1+ 消耗全部狂熱，速度 +25%~+60%（T1–T4）、2.0–4.0 秒、射速 +8%/級，唔再派星幣（持有狂熱時星幣倍率照舊）；之後 5 秒儲熱減半。ARMORY 狂熱引擎改為加速威力/時間。
- WARP 按鈕取消，融入雷達：長按雷達小地圖（~400ms）放大地圖，拖曳揀位、鬆手傳送；短撳無效，拖到取消區/Esc/右鍵取消唔扣冷卻。Space 開圖、方向鍵揀位、Enter 確認。SP 開圖暫停；MP 地圖即時、目標由 server/host 驗證 clamp。
- 狂熱 chip 標明「狂熱 HEAT」+ tier/DMG/星幣，說明頁加狂熱條目。

## 透明度可調 + 橫向捲動飛機 + 六隻機隊平衡 (20261215-uifix12)
- 界面透明度可調：設定「畫面與方向」加滑桿 0–100%（預設 65% = 玻璃 UI 原樣；0% 近實心、100% 最透明），拖動即時預覽成個界面（包括設定頁同戰鬥 HUD/雷達），邊框/文字/圖示唔淡，背景圖永遠原圖。
- 更換飛機改橫向捲動：大廳飛機做橫向捲動條，中央大隻、兩邊飛機細隻半透明露出；左右 swipe/拖曳/滾輪/箭嘴/鍵盤捲動，snap 停低即揀已解鎖機體；未解鎖只預覽（顯示鎖 + 解鎖價/抽獎入口），唔會換走已裝備機體。飛機·升級 sheet 照舊升核心/引擎同睇命座。
- 機隊精簡 12 → 6：保留先鋒（全能）、幻影（疾風）、新星（爆發）、魔鬼魚（續航）、星輝（貫穿清場）、虛空（控場）；移除緋紅/黃金/翡翠/暴風/浪人/神盾。移除機體一次性退款：解鎖費全退（浪人 ₵12000、神盾 ₵45000、暴風補償 ₵2000）+ 命座補償（BASE ₵80/級、SSR ₵250/級、UR ₵500/級）+ 核心/引擎升級費全退，flag 喺存檔外防重複刷；已裝備移除機體自動返先鋒。
- 狂熱加速再快：速度 +45%/+65%/+85%/+110%（T1–T4，時間不變，ARMORY 滿級最高 +143%），雙拖尾跟住拉長。
- 平衡六隻（速度/傷害加成）：先鋒 +12%/+10%、幻影 +24%/+12%、新星 +14%/+22%、魔鬼魚 +15%/+12%、星輝 +17%/+21%、虛空 +22%/+18%；彈幕身份同步微調。有效戰力代理（DPS×機動×生存，唔計招牌機制）C0 差距約 13%、C6 約 12%，UR 稍強但唔碾壓，冇陷阱機。聯機 server 用同一套數值。
- 噴口位每隻機不同（永遠兩個）：先鋒近中、幻影窄後掠、新星中寬、魔鬼魚翼尖寬、星輝纖細、虛空寬低；火焰/雙拖尾/粒子/Lv10 環跟噴口位出。
- 刪除震動按鈕（震動預設開、冇開關）同戰鬥中 DIY 按鈕（DIY 入口留喺設定/暫停）。

## 永久升級合併 + 噴口角度/長火焰 (20261215-uifix15)
- 刪除大廳「飛機 · 升級」按鈕（遮住橫向捲動飛機）；命座圖表直接顯示喺大廳飛機下面（C 等級 + 六節點，冇介紹文字）。
- 核心、噴口/引擎升級同八個永久強化（火力強化、裝甲強化、引擎強化、財富增幅、暴擊瞄準、護盾核心、幽靈艦隊、狂熱引擎）連改裝威力，融合成一個「永久升級」Lv0–100：一級同時升全部，×1/×10 購買，總成本約 ₵5.64M；Lv100 效果等於舊合併滿級（火力 +225%、裝甲 +375 生命、護盾 +360、暴擊 +65%、財富 +200%、改裝傷害 x1.50 等），階段 Lv30/60/90/100 解鎖護盾回復/後燃尾焰、NOVA 強化/WARP 衝擊波、幽靈碎片、核心脈衝/WARP 重置格擋。改裝預選 5 個留喺同一面板。
- 舊存檔換算：永久強化進度 50% + 系統（改裝/狂熱/幽靈）30% + 最強一隻機核心/引擎 20%，全滿 = Lv100；舊總花費高過新等級成本嘅差額一次性退款（flag 喺存檔外，re-import 唔會重複退）。
- 噴口角度更分明（永遠兩個）：先鋒約 5°、幻影 12°、新星 8°、魔鬼魚 21°、星輝 -6°（向內）、虛空 16°；火焰同雙拖尾沿噴口角度噴出，火焰/拖尾整體加長，跟永久升級階段同加速拉長。
- 事件「狂熱召喚」：經典模式第 3 波起第一次上到 HEAT T4，幽靈艦隊被狂熱吸引（3 秒警告後突襲，碎片獎勵照舊跟永久升級），之後每 90 秒最多一次，唔同現有幽靈/警告重疊；單機限定，聯機唔受影響。原本第 6/9/12 波幽靈突襲同幽靈模式保留。
- 地圖事件「毒圈收縮」(20261215-uifix15c)：事件輪換新增（wire code 5，MP server authoritative）。安全圈中心偏近玩家（可達），3 秒警告唔扣血，之後 20 秒由半徑 1500 收縮到 650 再維持至 30 秒完結；圈外中毒 DPS 4→20/秒遞增（護盾先扣），敵人圈外受 3 倍傷害（Boss 免疫，毒圈唔喺 Boss 波開始）；世界/雷達/傳送放大地圖都顯示綠圈，AFK 會自動走入圈，WARP 可以傳送入圈。
- 移除寶箱事件 (20261215-uifix15d)：事件輪換 = 流星雨/黑洞/雙倍金幣/精英突襲/毒圈 + 幽靈艦隊突襲/狂熱召喚。Wire code 3 保留標記 retired，舊 snapshot/client 解碼唔會 crash，但永遠唔會再抽中。

## 模式精簡 + Co-op Boss 入聯機 + 透明度預設 0 (20261215-uifix16)
- 刪除鏡像Boss同幽靈艦隊獨立模式卡（幽靈艦隊事件突襲 + 狂熱召喚保留）；大廳模式得返經典波次 / 90秒每日 / 聯機三張。
- Co-op Boss 搬入聯機：房主喺聯機大廳揀模式（經典 / 純PVP / Co-op Boss），全員打一隻 server authoritative Boss，HP 跟人數 scaling（6000 + 每多一人 +4000），小怪定期增援（上限 9），打死全員共享勝利（雙方 +10 分）即完場。PeerJS 房主路徑同樣支援。
- 界面透明度預設改為 0（完全透明，文字/圖示/邊框照顯示，背景圖原圖）；現有玩家一次性遷移去 0，之後滑桿 0–100 自己調會保留（0 = 全透明，100 = 實心）。
- 開 app 更新檢查 (20261215-uifix17)：只喺開 app/載入頁面嗰陣檢查新版本，有新版就 reload 一次入最新版（防 loop，1.5 秒 timeout，離線/慢網唔會阻開機）；唔會定期檢查，唔會喺大廳/戰鬥中途自動 reload。

## 透明度預設實心 (20261215-uifix18)
- 界面透明度預設改為實心（滑桿 100，取代 uifix16 預設 0 全透明）；現有玩家一次性遷移去實心（即使 uifix16 後自己調過都一樣），之後滑桿 0–100 自己調會保留（0 = 全透明玻璃，100 = 實心）。背景圖保持原圖。

## 聯機大廳取消選機 (20261215-uifix19)
- 聯機大廳移除戰機選擇格（我嘅戰機卡片）；出戰戰機直接跟主大廳橫向捲動選擇，聯機大廳只顯示唯讀一行「出戰戰機：X（大廳捲動選擇）」。創建/加入/Ready/開始照舊帶入已裝備戰機同命座，房主模式選擇（經典/純PVP/Co-op Boss）保留。

## 大廳刪除命座面板 (20261215-uifix20)
- 大廳「命座 CONSTELLATION」面板刪除；命座等級 C x/6 + 菱形照舊顯示喺捲動飛機名下面。命座機制同抽獎不變。

## Warp 修復 + 開 app 熱更新修復 + 聯機刪戰機行 (20261215-uifix21)
- **Warp bug 根源**：開雷達地圖會暫停單機（state=PAUSE），但 inBattle 只認 PLAY，200ms 輪詢隨即當「唔喺戰鬥」取消地圖，鬆手確認亦被拒 — 單機 warp 開唔到/留唔住。修復：warp 暫停狀態計入戰鬥。另加固長按：手指漂移唔再殺死嗰次長按（重新錨定）、座標後備偵測（HUD 層食咗按鈕事件都得）、Android 長按 pointercancel 夠 250ms 照開圖、雷達 hit area 擴大兼置頂、長按進度圈顯示撳緊。
- **熱更新根源**：舊檢查 fetch index.html，GitHub Pages CDN 會派舊版（max-age=600，cache:no-store 只繞瀏覽器 cache），永遠見到自己版本唔 reload；reload 又可能落返舊 CDN 版，之後 loop guard 擋住重試。修復：version.txt（index/sw/version.txt 三處 stamp 必須一致，測試把關）+ raw.githubusercontent 後備來源、SW 對 version.txt network-only、更新時清 SW cache 再用 ?v=<新stamp> reload、3 秒 timeout、顯示「檢查更新中…」。仍然只喺開 app 檢查，冇定期輪詢/中途 reload。build.yml 兩個 www 步驟（deploy-web + build-apk）都 cp version.txt，否則佢永遠去唔到 gh-pages/APK（.yml 本身存在，部署一直正常）。
- **聯機大廳**：「出戰戰機」唯讀行都刪除，完全唔顯示；出戰戰機照舊靜靜跟主大廳捲動選擇，join/loadout 照帶已裝備戰機同命座。

## GOD 聯機修復 + 熱更新加速 (20261215-uifix22)
- **GOD 聯機**：之前客機開 GOD 會俾房主 allowGod gate 靜靜食咗（面板顯示 ON 但完全唔生效，好似打唔到聯機）。修復：房主自己、房主允許客機 GOD、或者得一個真人打 AI 嘅房，GOD（無敵/一擊必殺/零冷卻）照常生效，AFK 託管都識移動開火；真人 PvP 房主未允許嗰陣會彈提示講明 GOD 唔生效，正常戰鬥唔受影響。GOD flags 每 ~2 秒自動重發，唔見咗嘅訊息會自己補返。
- **熱更新加速**：開 app 版本檢查改為兩個來源（Pages + raw）平行競速，第一個新版答案即刻用，總上限 2 秒（之前逐個等最長 ~6-10 秒）；已經係最新版就即刻入 game，唔清 cache 唔 reload。仍然只喺開 app 檢查。

## GOD 聯機全機凍結修復 (20261215-uifix23)
- **根源**：GOD 零冷卻下，AFK/bot brain 每 tick（60Hz）狂放 nova/parry/warp，擊退將所有飛機釘死 + fx 洪流；手動三技能連撳達 20 msg/s 爆 server other-bucket（10/s），socket 被 4008 斷開而且唔會自動重連 — 全場飛機凍結。另 tick loop 一有 exception 就死，永不 reschedule。
- **修復**：brain 技能節奏同 GOD 零冷卻脫鈎（nova 700ms/parry 500ms/warp 1000ms，server sim + PeerJS host 一致，手動 GOD 零冷卻不變）；client 技能全域節流 130ms；server rate-limit 改為 drop 多餘訊息唔斷線（持續洪水 600+ drops 先斷）；server DO / host / input tick loop 全部 try/catch 永遠 reschedule，單一 entity 出錯唔凍全場；NaN 座標/血量自動修正。GOD gate 語意不變（房主/打 AI 生效，真人 PvP 客機未獲允許彈提示）。
- **注意**：server-auth 房要用新 sim 需要 `npx wrangler deploy`（client + PeerJS 路徑即時生效）。

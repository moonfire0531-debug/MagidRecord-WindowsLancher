# 上游 Android 客户端（ProgettoMagius-1 / MAGIA）项目架构与全目录模块分析

> **归档定位**：本文件收归于 Windows 重制版主开发仓 `docs/` 目录，作为跨版本研发与逆向的统一上游参考文档。  
> **项目来源**：[HiiragiNemu/ProgettoMagius-1](https://github.com/HiiragiNemu/ProgettoMagius-1)（《魔法纪录：魔法少女小圆外传》中文复兴与离线/在线双模客户端）  
> **文档结构**：正文第 1–9 节基于 **`1.7.4`（`b1713001065`，8,772 文件 / 772.05 MB）** 完成全目录详析；**第 0 节已完整补记 `1.7.4 → 1.7.7`（`b1713001071`，8,888 文件）与 `1.7.7 → 1.8.2`（`b1713001080`，8,976 文件）全部源码、APK 与 Release 增量差异**。

---

## 目录

0. [版本增量附注：`1.7.4` → `1.7.7` → `1.8.2` 变更总览](#0-版本增量附注174-b1713001065--177-b1713001071-变更总览)
   - [0.1–0.2 `1.7.4` → `1.7.7` 变更总览](#01-规模变化与不变底盘)
   - [0.3–0.4 `1.7.7` → `1.8.2` 变更总览](#03-177-b1713001071--182-b1713001080-规模变化与不变底盘)
1. [项目总览与核心架构](#1-项目总览与核心架构)
2. [根目录许可文件与 `docs/` 目录](#2-根目录许可文件与-docs-目录)
3. [`assets/` 目录：更新历史、历史签名凭据与跨版本溯源基线](#3-assets-目录更新历史历史签名凭据与跨版本溯源基线)
4. [`magia-native/` 目录：原生 C++ ShadowHook 补丁层与 libarchive JNI](#4-magia-native-目录原生-c-shadowhook-补丁层与-libarchive-jni)
5. [`patch/` 目录：Android Java 补丁与双模运行层（1.7.4 共 195 类；1.7.7 增至 208 类）](#5-patch-目录android-java-补丁与双模运行层全-195-类)
6. [`offline/` 目录：离线核心服务端、存档编辑器、全量数据与专项修复](#6-offline-目录离线核心服务端存档编辑器全量数据与专项修复)
7. [`native-resource-supplement/` 目录：原生资源缺口补充包](#7-native-resource-supplement-目录原生资源缺口补充包)
8. [`third-party/` 目录：第三方开源许可归档与 GPL 对应源码](#8-third-party-目录第三方开源许可归档与-gpl-对应源码)
9. [`tools/` 目录：端到端构建、DEX 字节码手术、策展与测试工具链](#9-tools-目录端到端构建dex-字节码手术策展与测试工具链)

---

## 0. 版本增量附注：`1.7.4 (b1713001065)` → `1.7.7 (b1713001071)` 变更总览

> 核对日期：`2026-12-09`｜涵盖上游 `v1.7.5`、`v1.7.6`、`v1.7.7` 三个正式版本（对应参考仓 `E:\Users\moonfire\OtherProjects\MAGIA_android_1.7.7`）。

### 0.1 规模变化与不变底盘
- **源码树**（不含 `.git`/`.vscode`/APK）：`8,773` → **`8,888`** 文件（**+115 新增、0 删除、169 修改、8,604 未变**）。
- **解包 APK**（`197.67 MB → 198.61 MB`）：`5,966` → **`6,023`** 文件（**+57 新增、0 删除、159 修改、5,807 未变**）。
- **零破坏性底盘**：双 ABI `libmadomagi_native.so`、`libMagiaOffline.so`、`libarchive.so`、`libaria2c_*.so`、`libshadowhook.so` 均逐字节未变；`magia-native/src/MagiaLegacy.cpp` 仅改版本号 `"1.7.4" → "1.7.7"`；存档容器协议（`MagiaOfflineSlotArchive/v1`）、第 1–15 项基础大包与第 17 项 `v10` 保持不变。
- **固定资源对升级**：`fixed-resource-pair-v1.json` 从 `JS95 / Pack63` 升至 **`JS97 / Pack65`**（`source_commit: 4ad9f2e8...`）；APK 内 `catalog.json` 增至 `62.19 MB`（`+821 KB`），`calendar.json` 增至 `1.28 MB`（`+23 KB`）。

### 0.2 分模块核心增量明细

| 模块目录 | 增量规模 | 核心功能与技术变更 |
| :--- | :--- | :--- |
| **`offline/src/`** | 修改 13 文件 | ① `activity-override.js` 输出 `unclearedGachaDetails` 标量支撑抽卡明细清理提醒；<br>② `offline-service.js`/`profiles.js` 冷启动单次读档复用、`gacha-discovery.js`/`session.js`/`gacha.js`/`support-observed.js` 抽卡与支援抽只读借用及分页延迟克隆；<br>③ `ordinary-gacha.js` 新增 2022 泳装单人池 `[1062, 1071]` 独立百抽保底；`ap.js`/`battle.js`/`daily-tower.js`/`settlement.js` 补齐活动 `1081`/`1107`/`1124` 门票、收尾与 EX 任务；<br>④ `settlement.js` 新增 **`storyAwardHistory()`**，存档编辑器重开已通主线/支线时不重发首通奖励。 |
| **`offline/data/` & `offline/tools/`** | 新增 10 / 修改 8 | 新增 `part2-ch12-hard.json`（二部终章挑战）+ `mirror-hard-catalog.js`、`christmas-1120-memory-stock.json`，以及 `dated-selector-draw-44.js`（44 期历史卡池）、`dated-memoria-selections.js`、`swimsuit-solo-2022.js`、`may-2024-paid-swimsuits.js` 等。 |
| **`offline/save-editor-src/` & `offline/save-editor/`** | 新增 70 / 修改 115 | 正式同步独立上游 `qwerty-a11y/MagiaSaveEditor` 至 commit **`06782732`**：新增 `magiasave/boards/` 9 子模块及 `chapterdeps`/`chaptergraph`/`depgraph`/`progress`/`store.py`；`model.py` `+93 KB`；`server.py` 新增 `/api/view/{arena,events,event}` 并统一先验后入撤销栈；`assets/` 新增 56 张 `branch-items/` 图标、更新 109 张 `items/` 图标；保留游戏内引用中角色防误删保护。 |
| **`offline/overlay/`** | 修改 3 文件 | 移除“其他”筛选，新增独立 **「商店」目录视图（`#filterShop`）**，区分可兑换/部分还原/仅收录，支持不改日期直接选商店。 |
| **`offline/frontend-supplement/`、`memoria-compose-original/`、`localization/`** | 新增 4 / 修改 5 | `StoryCollection.js` 移除额外的 `RetainedSelectionEntry` 选区按钮（且同步进入 APK `offline/frontend/`），`RetainedSelectionEntry.js` 退化为 164 B 空桩；`EventAccomplishTop.js` 移除 `"战斗未接入"` 覆盖遮罩；通过 `eight_original_css.py`、`shop_original_css.py`、`memoria_compose_original.py` 还原 9 组页面原版 CSS/HTML 载体。 |
| **`patch/`（195 → 208 类）** | 新增 13 / 修改 16 | **Web 中间件/体验（需同步至 Windows）**：`CNInGameDataGuard` 禁用设置页 3 项批量下载（`CN_CONFIG_BULK_BUTTONS_V1`）；`CNOfflineTemplateCompat` 新增 `mainQuestPage`（跨槽位章节重置+分组加速）、`materialQuestEntry`（素材跳关转 Scene0）、`dailyTowerShopLink`（无商店隐藏入口）、`archivePanelCompat`（退役空桩）；`CNOfflineCharaResultCompat` 新增 `CharaCommon.js`（`trainingMini()` 消除 SD 竞态）；`CNOfflineRemainingDisplay` 补新版 `ShopTop.html` 缺图占位；新增 `CNHistoryReminder` + `CNHistoryReminderPolicy`（800/1000/1500 抽卡清理提醒）。<br>**Android 专有（Windows 无需移植）**：`CNLastMedia` + `CNMediaPreimage`（高清/自定义资源导入与 `ADV-PAIR.tsv` 差分还原、同版本校验豁免）；`CN175/176/177Origin`；未启用的后量子双签 Android 安装候选 `CNOrdinaryUpdateV2`/`CNOrdinaryKeyGrant`/`CNOrdinaryRootStore`/`CNOrdinarySessionAndroid`/`CNOrdinaryV2Android`/`CNOrdinaryV2Floor`（配套说明见 `offline/ordinary-update-v2.md`）。 |
| **`tools/` & `offline/tests/`** | 新增 17 / 修改 6 | 新增 10 项离线回归测试（含 `mirror-hard`、`material-main-entry`、`story-editor-reopen/replay`、`history-reminder`、`startup-load`）、3 项 `Ordinary*Test.java` 及 4 项原版样式/按钮装配脚本。 |

### 0.3 `1.7.7 (b1713001071)` → `1.8.2 (b1713001080)` 规模变化与不变底盘

> 核对日期：`2026-12-16`｜涵盖上游 `v1.7.8`、`v1.7.9`、`v1.8.0`、`v1.8.1`、`v1.8.2` 五个正式版本（对应参考仓 `E:\Users\moonfire\OtherProjects\MAGIA_android_1.8.2` 与 GitHub Releases）。

- **源码树**（不含 `.git`/`.vscode`/APK）：`8,888` → **`8,976`** 文件（**+88 新增、0 删除、101 修改、8,787 未变**）。
- **解包 APK**（`208.25 MB → 209.42 MB`）：`6,023` → **`6,058`** 文件（**+36 新增〔全部为 `assets/magia/story-studio/`〕、-1 删除〔移出 `assets/magia/offline/frontend/js/event/branch/LostRecordMap.js`〕、31 修改、5,991 未变**）。
- **零破坏性底盘**：双 ABI `libmadomagi_native.so`、`libMagiaOffline.so`、`libarchive.so`、`libaria2c_*.so`、`libshadowhook.so` 均**100% 逐字节未变**（`reverse` 工作区 T0–T5 全部规格保持有效）；仅 `libMagiaLegacy.so` 更新；存档容器协议（`MagiaOfflineSlotArchive/v1`）、`off3_*` 分片及第 1/3–15/17 项大包保持不变。
- **固定资源对与完整脚本包升级**：
  - `assets/magia/release/fixed-resource-pair-v1.json` 从 `JS97 / Pack65` 升至 **`JS101 / Pack68`**（`source_commit: ae285d079da19f8b33e476016a864762b8b36766`，源自 `v1.8.0`，`v1.8.1`/`v1.8.2` 均沿用同对）：
    - 第 16 项内层 `cn_js_delta_v2.zip`：`224,519,195` B（SHA-256 `f4c88901ec1ac41c38a7ef104a690834841f213f6d9a9ced094821dee4e05455`，外层 `magia-1.8.0-b1713001077-JS101-import.zip` SHA-256 `b2f3dba8...`）；
    - 第 18 项内层 `cn_offline_delta.zip`：`103,976,572` B（SHA-256 `c2ee87b438673b9e898f479d87adee9e2c56d506bc58ec40e604d724d1acfa26`，外层 `magia-1.8.0-b1713001077-Pack68-import.zip` SHA-256 `78a1d191...`）；
  - 第 2 项 `cn_js_update_v2.zip`：上游 `latest` 通道现为 **`完整脚本 105`（`full105`）**（`311,866,748` B，SHA-256 `26a5c951bcda0261ef4211888abdd7a2d719fe12cd77fb523ae293e7a2a641ec`），与历史 `full104`（`278,345,913` B）均受 `CNOfflineTemplateCompat` 哈希门控兼容；
  - APK 内 `catalog.json` 增至 `62,196,606` B（`+6.8 KB`），`shared-localization/files/magica/js/libs/jquery-3.7.1.min.js` 等同步刷新商店与活动文案。

### 0.4 `1.7.7` → `1.8.2` 分模块核心增量明细

| 模块目录 | 增量规模 | 核心功能与技术变更 |
| :--- | :--- | :--- |
| **`offline/src/`**（83 → 84 模块） | 新增 1 / 修改 34 | ① 新增 **`group-battle-missions.js`**（常规活动 2039 心魔战特别篇 MissionTop group 256 三条任务链，加入 `modules.json`）；<br>② **五人队移动支援 409 修复与旧编队校正**（`battle.js`、`session.js`、`settlement.js`）；<br>③ **大存档启动/巡逻/记忆强化突破/任务读取优化**（`profiles.js` `+20.9 KB`、`session.js` `+36.8 KB`、`offline-service.js`、`patrol.js`、`piece-operations.js`）；<br>④ `offline-bootstrap.js` 新增对 `GET /magica/api/page/EventAccomplishTop` 响应 `JSON.parse` reviver 捕获 `cnSelectionOriginals` 原文字段；<br>⑤ 恢复「和美」复刻（1109）首区剧情与第二区助战查看、修正「钟声」（1015/1061）两期旧档回看进度归属、补齐 `daily-tower.js`/`event-tower.js`/`event-singleraid-known-points.js`/`arena-mission.js`/`museum-missions.js`/`shop-selector.js`/`growth.js` 历史数据与容错。 |
| **`offline/story-studio/`**（新子系统） | 新增 37（APK +36） | **`1.8.2` 新增「映写台 · 剧情编辑器」独立离线 Web 应用**（~3.1 MB）：含 `story-editor/`（`studio.js` 521 KB / `fields.js` / `io.js` / `fflate.js`）、`player/`（内置 PixiJS 8.19 + `hca_wasm_bg.wasm` + `advEngine` 试播器，暂不含闭源 Live2D 模型试播）、`studio-boot/audio/se.mjs`；可打开本机 ADV JSON 或新建剧本、编辑台词/分镜/动作并导出替换包与还原包。 |
| **`offline/overlay/`** | 修改 3 | `index.html` / `app.js` / `app.css` 新增「剧情编辑器」按钮（`#storyStudio`），点击发送 `send('storyStudio', current.selectedPreset)`。 |
| **`offline/save-editor-src/` & `save-editor/`** | 修改 2 + 4 | 更新 `magiasave/model.py`（`+18.1 KB`）、`magiasave/boards/progress.py`（`+7.7 KB`）及 `static/{app.js,game.css,session.py}` + `core.zip`：修复新增角色默认衣装、旧档首登前编辑角色战力计算、部分旧编辑器存档无法进游戏。 |
| **`offline/data/` & `frontend-supplement/` & `memoria-archive-original/`** | 新增 6 / 修改 4 | 新增 4 份商店中文数据（`past-memoria-shop742-text-cn.json`、`reviewed-shop-display-cn.json`、`shop-card-present-cn.json`、`shop-recorded-locale-cn.json`）；新增 `offline/memoria-archive-original/PieceArchivePartsView.js`（替换 APK 内原文件）；更新 `LostRecordMap.js`（`5.9 KB → 18.7 KB`，同步移出 APK 改为仅走补丁）与 `EventSelectionAtoms.js`。 |
| **`magia-native/src/MagiaLegacy.cpp`** | 修改 1（`+28 KB`） | ① `CLIENT_VERSION` 升至 `"1.8.2"`；<br>② 新增 **`addBattleMissionFallbacks()`**（250+ 条战斗菜单任务条件日→中精确兜底翻译）；<br>③ 新增 **`story_background` 命名空间**（1.7.8「高清 ADV 适配」开关：对宽度 `>1024px` 的 `bg_adv_*` 背景及 `camera_pan` 左右骨骼挂 `scale = 1024.0f / width` 等比适配）。 |
| **`patch/`（208 → 215 类）** | 新增 7 / 修改 38 | **面向 WebView / 桌面端需同步的核心新增与修改**：<br>• 新增 **`CNAccomplishOriginal`**（百祸 `1027/1042/1085/1106` 源字段校验 + 1106 原图恢复）；<br>• 新增 **`CNGalleryVoice`** + **`CNOfflineHost.galleryVoices(int owner)`**（1.7.8 角色档案 32 名默认装 655 句战斗语音原列表逐条试听与字幕，详见 `docs/gallery-battle.md`）；<br>• 新增 **`CNStoryStudio`**（356 行，独立全屏 WebView 宿主，映射 `https://studio.magia.invalid/` 本地路由、图集切图、安装目录分页检索与 `StudioDocument` 导出桥）；<br>• 更新 **`CNOfflineSoloPartyView`**（五人队移动支援位随动同步 `questPositionId*` 修复 409）；<br>• 更新 **`CNOfflineEventBanners`**（停用 9 个无离线路由的侧边横幅防点进死页、6 条中文 alt、`SELECTION_WINDOW` 窗外点击拦截、停用已退役 `RegularEventTop` 链接）；<br>• 更新 **`CNOfflineTemplateCompat`**（`dailyTowerShopLink` 正则化、失落记录 `1049/1058/1083` 与夏活双篇切换、`ArenaMission 1006` 结算恢复、`GlobalMenuView` 1035 日记角标窗与百祸标签去遮挡、心魔战空 challenge 防御、`ajaxControl.js` 记忆强化/巡逻 500/504「结果未确认」弹窗）；<br>• 更新 **`CNOfflineFiles`**（`StoryCollection.js` 解锁文案修正、`1109` 币图标回落 `1008`、分支图集白名单、`EventSingleRaidSelect.html` 与 `EventAccomplishTop.js` 路由）；<br>• 更新 **`CNOfflineAmbientClock`**（`PatrolTop.js` 精确巡逻倒计时 `offlinePatrolDeadlines` 与 `remove` 空指针保护）；<br>• 更新 **`CNOfflineActivitySimulationTemplates`**（更新 655 句战斗语音 `cnHourglassCaptions` 规则与日常塔挑战字幕规则）；<br>• 更新 **`CNRaid1129Opening`**（大幅扩充 `+512` 行：还原 `1008/1015/1023/1061/1065/1072/1075/1096/1101/1109/1122` 多期历史 SingleRaid 选关原版任务栏、战斗按钮、奖励图标与台词，及 `EventSingleRaidSelect.html` 原版官中用词修正）；<br>• 微调 **`CNOfflineRemainingDisplay`**（移除已有原图的 `set_shop_2011_m.png` 占位）及 **`CNOfflineSlotArchive`/`CNOfflineSlotManager`**（导出失败时使用不可变 `freshEntry` 快照）。<br>**Android 专有（Windows 无需移植）**：`CN178/179/180Origin`、`CNOnlineGalleryVoice` 及下载器/安装中断修复类。 |
| **`docs/`、`tools/` & `offline/tests/`** | 新增 37 / 修改 12 | 新增 `docs/gallery-battle.md`、`docs/shop-card-present-cn.md`；新增 22 套离线/编辑器回归测试（含 6 套 Python `test_*_scope.py` 与 `group-battle-missions`、`accomplish-original-fields`、`daze-point-identity`、`piece-commit-footer` 等）；新增 7 个构建/采集工具脚本。 |

---

## 1. 项目总览与核心架构

### 1.1 项目定位与技术特征

本项目是在原版《魔法纪录》Android 客户端（基于 **Cocos2d-x 3.1.9** 引擎 + 内嵌 **WebView / Backbone.js / RequireJS** 混合架构，基础包名 `io.kamihama.totentanz`）之上构建的**中文复兴与本地离线双模客户端源码工程**。它在不替换原游戏原生引擎（`libmadomagi_native.so`）的前提下，通过**原生 Inline Hook + DEX 字节码定向挂钩 + 内嵌 Rhino 离线服务端 + 分层静态/前端/原生资源修复体系**，同时支持：

- **离线游玩模式**：内置完整的历史运营时间线（`2017.08.22 — 2024.07.31`），支持多存档槽位管理、全量剧情/活动/扭蛋/商店/养成/镜层/巡逻/Scene0/魔法少女史等本地模拟，**战斗交由原生游戏引擎真实执行**、结算由本地服务端原子提交，并内置基于 Pyodide（WebAssembly Python）的图形化存档编辑器。
- **在线兼容模式**：提供多源镜像竞速下载（自建分块校验下载器 + 双 TLS 后端独立进程 `aria2c`）、RSA-SHA256 签名热更新与 APK 应用内更新、WebView 本地资源安全拦截、`/stream/` 代理加速、无状态服务端编队本地持久化及在线前端兼容性修复。

### 1.2 顶层目录统计总表

| 目录 / 文件 | 文件数 | 体积 | 核心定位 |
| :--- | ---: | ---: | :--- |
| 根目录文件 | 3 | 0.07 MB | GPLv3 许可证、GPLv3 §7 附加条款、第三方开源组件声明 |
| `assets/` | 13 | 7.71 MB | 更新日志、历史版本只读签名凭据（1.6.3–1.6.5）及跨版本首次写入前像溯源表（1.6.6–1.7.0） |
| `docs/` | 1 | <0.01 MB | 中文成品与贡献来源分层署名说明 |
| `magia-native/` | 15 | 0.30 MB | 原生 C++ 补丁库 `libMagiaLegacy.so`（ShadowHook）与加固版 `libarchive.so` JNI 源码 |
| `native-resource-supplement/` | 331 | 52.12 MB | 源码托管的原生资源缺口补充包（动画骨架、背景特效、活动/选关剧情 JSON） |
| `offline/` | 8,046 | 674.81 MB | 离线核心 JS 服务端（83 模块）、离线 Native 桥、启动器 UI、Pyodide 存档编辑器、243 份核心数据、本地化、前端增补、24 个专项修复目录、测试套件与数据构建工具 |
| `patch/` | 195 | 3.45 MB | Android Java 补丁与运行层（全部位于 `io.kamihama.magianative` 包，共 52,979 行） |
| `third-party/` | 5 | 32.36 MB | `libarchive 3.7.4` 源码许可全集与 `aria2 1.37.0` GPL 对应源码压缩包及校验清单 |
| `tools/` | 163 | 1.30 MB | APK 端到端装配器、Java/D8/NDK 编译脚本、dexlib2 字节码修补工具、在线/离线补丁生成器、剧情字幕策展流水线与宿主机回归测试 |
| **总计（不含 `.git`/`.vscode`）** | **8,772** | **772.05 MB** | 完整双模客户端补丁、离线引擎、资产与构建验证体系 |

### 1.3 总体分层架构

```mermaid
flowchart TD
    subgraph UI["前端与交互层（WebView / Overlay）"]
        GameWeb["原游戏 WebView 前端<br/>(Backbone / RequireJS / frontend-supplement / localization)"]
        Overlay["独立离线启动器 UI<br/>(offline/overlay: 历史日历 / 多槽位管理)"]
        SaveEd["内嵌存档编辑器<br/>(offline/save-editor: Pyodide WASM + magiasave)"]
        DlUI["Android 原生下载/调试浮层<br/>(CNCNDownloadUI / CNDebugOverlay)"]
    end

    subgraph JavaPatch["Android Java 补丁与运行层 (patch/: io.kamihama.magianative)"]
        Entry["启动分流与重启跳板<br/>(CNApplication / CNOfflineEntry / CNRestart)"]
        OfflineSvc["离线服务宿主<br/>(CNOfflineServer / CNOfflineExecutor[Rhino 1.7.15] / CNOfflineHost / CNOfflineFiles)"]
        Slots["多槽位存档与导入导出<br/>(CNOfflineSlots / CNOfflineSlotLibrary / CNLocalStore / CNProfileJSON)"]
        Updater["下载器 / 热更 / 验签 / 溯源<br/>(CNDownloaderFix / CNChunkedDownload / CNAria2 / CNHotUpdateTx / CNSigned* / CN17xOrigin)"]
        OnlineWeb["在线增强与安全边界<br/>(CNWebLocalFiles / CNWebProxy / CNDeckState / CNInGameDataGuard)"]
    end

    subgraph OfflineCore["离线业务逻辑与主数据 (offline/)"]
        ServiceJS["service.js (76 模块) & runtime.js<br/>(session / battle / settlement / gacha / arena / shops / 21 活动引擎)"]
        Catalog["紧致只读主数据 DAG<br/>(CNCompactCatalog / MCATBIN1 + offline/data 243 JSON)"]
    end

    subgraph NativeLayer["原生引擎与双 C++ Hook 层"]
        Engine["原版游戏引擎<br/>(libmadomagi_native.so / Cocos2d-x 3.1.9 / CRIWARE)"]
        MagiaLegacy["libMagiaLegacy.so (magia-native/)<br/>ShadowHook: 下载劫持 / 强制序章 / 文本热更 / 剧情与图鉴排版 / CRI 诊断"]
        MagiaOffline["libMagiaOffline.so (offline/native/)<br/>ShadowHook: HTTP/2 拦截转 JNI / 战斗存档隔离 / 战斗卡面 / 视频防卡死"]
        LibArchive["libarchive.so (magia-native/src/archive_*)<br/>加固版进程内 ZIP 校验与原子解压"]
        Aria2Worker["独立进程 :cnaria2worker<br/>(libaria2c_ossl.so / libaria2c_gnutls.so)"]
    end

    GameWeb <--> OfflineSvc
    GameWeb <--> OnlineWeb
    Overlay <--> Slots
    SaveEd <--> Slots
    DlUI <--> Updater
    Entry --> OfflineSvc
    Entry --> Updater
    OfflineSvc --> ServiceJS
    ServiceJS --> Catalog
    ServiceJS <--> Slots
    OfflineSvc <--> MagiaOffline
    MagiaOffline -.ShadowHook.-> Engine
    MagiaLegacy -.ShadowHook.-> Engine
    Updater --> LibArchive
    Updater --> Aria2Worker
```

### 1.4 五大核心工程设计原则

1. **进程级冷隔离（无进程内热切换）**：在线模式与离线模式按进程生命周期严格隔离，通过一次性启动票据与独立 `:cnrestart` 前台跳板进程完成冷切换；`aria2c` 同样隔离在 `:cnaria2worker` 独立工作进程中，防止原生崩溃污染主进程。
2. **单写者（Single Writer）串行事务 + 不伪造战斗**：离线服务在单线程队列中运行 Rhino 解释器，所有存档读写经过双 Bank（A/B）32 分片 + 乐观锁 `revision` CAS 与幂等回执保护；战斗逻辑完全交由原生 Cocos 引擎实打，结算按开战前冻结的计划原子核销。
3. **明文构建与字节级预像锚定（Preimage Pinning）**：已全面废弃旧版 MGP 运行时加密与 R8 混淆；所有 DEX 手术、`AndroidManifest.xml` 改写、共享本地化覆盖与专项资源修复均对改前/改后字节做精确 SHA-256 校验，未知文件一律保留不盲目覆盖。
4. **密码学验签与跨版本溯源取证**：官方 APK 更新、热更资源与回滚索引全部通过内嵌 3072-bit 公钥的 RSA-SHA256 信封验签；1.6.6 至 1.7.4 历代更新维护完整的首次写入前像账本（`return-166` ~ `return-170`、`CN172Origin` ~ `CN174Origin`）。
5. **三层资源通道与单一所有权门禁**：清晰切分 APK 内置兜底、冻结第四层离线基础包 **Pack17**（`cn_offline_update.zip`）、累计离线增量 **Pack18**（`cn_offline_delta.zip`）与 JS 增量包（`cn_js_delta_v2.zip`），并在出包前经 `resource_owner_build_gate.py` 强制杜绝多写者分歧。

---

## 2. 根目录许可文件与 `docs/` 目录

### 2.1 根目录文件（3 个）

| 文件 | 规模 | 核心内容与法律边界 |
| :--- | :--- | :--- |
| `LICENSE` | 674 行 | 标准 **GNU General Public License Version 3 (GPLv3)** 原文。 |
| `LICENSE.additional-terms` | 240 行 | 版权声明（`MagirecoCN-Revival-Project` 与 `HiiragiNemu / MadeInMagius`）及基于 GPLv3 第 7 条的 6 项补充条款：<br>① §7(c) 禁止歪曲来源；② §7(d) 限制未经授权使用项目与贡献者名义作商业/衍生宣传（刻意省略 §7(e) 商标条且不增设自定义终止条款）；③ 划定 GPLv3 **仅覆盖原创补丁层与工具链**（`patch/`、`tools/`、`magia-native/`、`offline/` 自创代码），原游戏引擎、素材、外部译文归原权利人所有；④ 保留上游 Rayshift / MagiaTranslate 的 MIT 声明；⑤ 声明打包的自由软件义务（4 份 `libaria2c_*.so` 的 GPL 对应源码义务与 OFL-1.1 补字字体）；⑥ **GPLv3 §7 附加组合许可**：`HiiragiNemu / MadeInMagius` 与 `CyberNova2333` 就各自原创贡献允许与原版/修改版魔法纪录 Android 游戏引擎组合分发，不强迫游戏引擎开源（该例外不扩展至 aria2 等第三方组件）。 |
| `THIRD-PARTY-NOTICES.md` | 255 行 | 登记全部由本项目引入的第三方自由软件及其精确构建指纹（CI 由校验脚本核对）：<br>1. **libaria2c v1.37.0**（4 个 `.so`：`{arm64-v8a,armeabi-v7a}/libaria2c_{ossl,gnutls}.so`，GPLv2-or-later 按 GPLv3 分发，NDK r25c 构建，16KB 页对齐，仅导出 4 个 JNI 符号，静态链入 `libxml2 2.9.14`、`zlib 1.3.1`、`sqlite3 3.44.2`、`libssh2 1.11.0` 及 `OpenSSL 1.1.1w` 或 `GnuTLS 3.8.3 + nettle 3.9.1 + GMP 6.3.0`）；<br>2. **libarchive 3.7.4**（双 ABI `libarchive.so`，BSD-2-Clause，静态链入 `zlib 1.3.1`）；<br>3. **ShadowHook v2.0.1**（双 ABI `libshadowhook.so`，ByteDance MIT，含 3 处构建期本地补丁）；<br>4. **原生补字字体 Magius Round Symbols Bold**（基于 ChillRoundF Bold 3.200，SIL OFL-1.1，附 Apache-2.0 Droid 与 OFL-1.1 Noto 补字）；<br>5. **Mozilla Rhino 1.7.15**（MPL-2.0，移除桌面 Swing 调试器，仅留解释器）；<br>同时明确列出非第三方自由软件的边界清单（原包图片、自制 GPLv3 资产、新增 BGM/背景等非 GPL 素材）。 |

### 2.2 `docs/` 目录（1 个文件）

- **`docs/distribution-rights.md`**（32 行，《中文成品与贡献来源说明》）：确立**四类分层署名原则**——（1）项目主导者 MadeInMagius 及实际参与者（如水银等）成果按实际贡献记录；（2）圆环记录 Wiki、官方中文等第三方译文保留原署名，校订与原译文分记；（3）原游戏角色、剧情、图像、音频、引擎归原权利人；（4）软件与字体按各自开源协议履行。明确不替第三方授权、不将非代码素材统一转授 GPL，且 GPL 代码对应源码交付义务与维护仓私有化相互独立。

---

## 3. `assets/` 目录：更新历史、历史签名凭据与跨版本溯源基线

`assets/` 下全部 **13 个文件**位于 `assets/magia/`，除 `update-history.json` 外，其余 12 个均在 `tools/assemble-offline-apk.py` 中以硬编码 SHA-256 严格钉死并打入 APK。

| 路径 | 文件数 | 消费方与用途详析 |
| :--- | ---: | :--- |
| `assets/magia/update-history.json` | 1 | 67,850 字节，含 **63 条**版本更新说明（61 条 `apk` 记录倒序覆盖 `1.7.4` 至 `1.1.5`，2 条 `delta` 记录 `37`/`36`）。构建期由 `tools/client_version.py` 校验首条版本与 `CLIENT_VERSION` 一致；运行期由 `CNUpdateHistory.java` 读取供更新弹窗展示最近 16 条。<br>*注：实测 `CNUpdateHistory.java` 读取流上限为 65,536 字节（64 KiB），当前文件已略超此阈值，运行期读取会捕获异常并降级回退至 `SharedPreferences` 缓存。* |
| `assets/magia/prior-installed/{1.6.3,1.6.4,1.6.5}/version_offline_delta.json` | 3 | 历史版本（1.6.3 `v16`、1.6.4 `v50`、1.6.5 `v54`）的**只读官方签名元数据凭据**（含 `key_id="release-manifest-v1"` 及 RSA 签名）。由 `CNSignedPrivateImport.java` 用于老版本在线升级且缺失磁盘 sidecar 时的离线缓存包合法性鉴权，不作为下载源。 |
| `assets/magia/return-166/1041-origin-set.tsv` | 1 | 1.41 MB / 9,301 行 3 列 TSV（`<路径>\t<默认SHA256>\t<允许变体/SEED_ONLY>`）。由 `CNReturnOwned166.java` 消费，用于在 1.6.5（build 1041）升级至 `hot-resources-166-v1` 前扫描受管路径并打包稀疏原件快照 `.cn_origin_1041_166_owned_v1.zip`。 |
| `assets/magia/return167/1045-fixed-resource-pair-v1.json` | 1 | 记录 1.6.6（build 1045）固定资源对（`cn_js_delta_v2.zip` v87 + `cn_offline_delta.zip` v57）。由 `CN1045MediaOrigin.java` 用于 1047 升级前采集状态快照 `.cn_1045_167_media.v1.bin`。 |
| `assets/magia/return-167/{stable.tsv,base-write.tsv}` | 2 | 1.6.7 世代资源原状表：`stable.tsv`（9,384 行，标明 `hard`/`seed`/`font` 类型与允许 SHA-256）；`base-write.tsv`（2,232 行，覆盖 `full105` 与 `scenario` 写入清单）。由 `CN167Stable.java` 维护 `.cn_1045_167_sparse.v1.json` 稀疏前像库。 |
| `assets/magia/return-168/{1047-fixed-resource-pair-v1.json,stable.tsv,base-write.tsv}` | 3 | 1.6.8+ 世代资源原状表：`1047-fixed-resource-pair-v1.json`（v88/v58，供 `CN1047MediaOrigin.java`）；`stable.tsv`（9,403 行，目标与允许原件 SHA-256 集合，供 `CN168Stable.java`）；`base-write.tsv`（2,647 行，含 `full104`/`full105`/`scenario`，同时被 `CNFullWeb105.java` 提取为 `image_web` 白名单）。 |
| `assets/magia/return-170/{previous-pair.json,targets.tsv}` | 2 | 1.7.0 世代独立只读观察表：`previous-pair.json`（1.6.9 build 1051 的 v91/v60，供 `CN170Media.java`）；`targets.tsv`（16,494 行，供 `CN170Origin.java` 记录 1051→1.7.0 首次写入基线与例外，不干预安装器决策）。 |

---

## 4. `magia-native/` 目录：原生 C++ ShadowHook 补丁层与 libarchive JNI

`magia-native/` 包含 **15 个文件**（1 个 `CMakeLists.txt` + `src/` 下 14 个 C++/头文件），承载两套独立构建的原生库：**`libMagiaLegacy.so`**（取代历史上无源码的 `libuwasa.so` 与 `libcn_hook.so`）与加固版 **`libarchive.so`** JNI 源码。

### 4.1 构建系统（`magia-native/CMakeLists.txt`）

- **构建目标**：将 `MagiaLegacy.cpp`、`CriThreadFailureObserver.cpp`、`CriThreadFailureAndroid.cpp` 编译为 `libMagiaLegacy.so`（其余布局与字幕头文件/ `.inc` 由 `MagiaLegacy.cpp` 直接 `#include`）；`archive_core.{h,cpp}` 与 `archive_jni.cpp` 独立编译打包为 `libarchive.so`。
- **可复现与安全加固**：C++17、PIC、全路径 `-ffile/debug/macro-prefix-map` 归一为 `.` 保证跨机逐字节可复现；启用 `-fvisibility=hidden`、`-fstack-protector-strong`、`-D_FORTIFY_SOURCE=2`、`relro`/`now`/`noexecstack` 及 **`-Wl,-z,max-page-size=16384`**（满足 Android 15+ 16KB 页对齐要求）。
- **ShadowHook v2.0.1 源码集成与补丁**：通过 `FetchContent` 钉死 `bytedance/android-inline-hook` commit `854c775c...`（v2.0.1），并执行三项 `sed` 补丁：（1）移除 `-Weverything -Werror`；（2）将 `shadowhook.c` 的 `GOTO_END(SHADOWHOOK_ERRNO_INIT_LINKER)` 置为空操作以兼容 Android 16 私有 linker 符号变化（保留对已加载 `libmadomagi_native.so` 的同步 hook）；（3）放宽 CMake 最低版本要求并加 `-Wl,--undefined-version`。
- **编译期注入宏**：`MAGIA_ROOT_DOMAIN`（防代理自环）与 `MAGIA_DEBUG_OVERLAY`（0/1，编译期烧死的调试总闸）。

### 4.2 `magia-native/src/` 全部 14 个文件模块详析

| 文件 | 规模 | 核心职责与关键实现 |
| :--- | :--- | :--- |
| `MagiaLegacy.cpp` | 3,535 行 | **`libMagiaLegacy.so` 主入口与核心 Hook 宿主**，涵盖七大机制：<br>1. **私有目录与调试开关**：通过 `/proc/self/cmdline`（剥离 `:suffix`）与 `uid/100000` 探测私有目录（与 Java `CNPaths` 同口径）；`MAGIA_DEBUG_OVERLAY=1` 时读取 `<priv>/debug/` 下 17 个 native 调试开关并导出表给 Java。<br>2. **下载流水线劫持（14 个 Hook）**：以 `<files>/madomagi/magica/cn_base_done.flag`（校验 `schema>=1` 且 `archives ∈ {15..18}`）为状态机，拦截 `DownloadAssetJsonState`、`SelectURLGetResourceListState`、`QbSceneJsonGetServer`、`QuestStoredDataSceneLayer`、`MainScene::onError` 及 `DownloadSceneLayer` 构造/入场流程——未就绪时独立线程回调 `RestClient.startCNDownload()` 拉起 Java 安装器；就绪后关闭 `asset_optimize` 并直接 `popSceneLayer(33)` 跳过原版下载 UI。<br>3. **下载浮层闸门与强制序章（v4/v6）**：监测 `cn_overlay_active.flag`（mtime < 10s）暂存 `pushSceneTop` 与 `playBgmDirect`，待浮层隐藏后由 `nativeReleaseDeferredTop()` 补放；消费一次性 `cn_force_tutorial.flag` 将主页跳转原地替换为 `pushScenePrologue(OP020)`，后台 250ms 看门狗隐藏 WebView，序章结束触发 `CNTutorialPrompt.restartAfterPrologue()`。<br>4. **性能/音频 Hook（移植自 libuwasa）**：强制 `criNcv_GetHardwareSamplingRate_ANDROID` 返回 `48000` 防变调；将 `Http2Session::setMaxConnectionNum` 并发从 4 提至 10。<br>5. **版本混淆**：将唯一权威版本 `CLIENT_VERSION = "1.7.4"` 编译期 XOR 混淆，由 `nativeClientVersion()` 运行时栈内解密并擦除。<br>6. **端点重定向与只读观测**：调用 `CNDownloaderFix.getEndpoint(0)` 填充 `UrlConfig::resource` 3 槽位；对 `UrlConfig::{api,chat,web}` 做 FNV-1a 指纹去重只读观测（历史代理改写钩子已停用，仅留逆向记录）。<br>7. **引擎硬编码文本热更翻译**：加载 `<files>/madomagi/engine_i18n.tsv`（支持精确与 `^` 前缀）为不可变 `shared_ptr` 快照，按 `fstat` 指纹 3 秒节流热重载；Hook `Label::setString`、`LabelAtlas`、`MenuItemLabel`、`LoadingSceneLayerInfo`、`LbUtility::initLabel*`、`QbArtUnit::setParam`（上下文区分同名日文技能）及 `Label::createWithTTF`，跨 ABI 兼容 libc++ `std::string` 布局。 |
| `StoryNameLayout.h` | 129 行 | **剧情对话框姓名栏布局适配**：在 `StoryMessageUnit::createMessageArea` 作用域内捕获 16px 姓名标签，安全拷贝并修改 `_ttfConfig` 恢复国服 20px 渲染字号（失败自动回滚），结合 FreeType ascender/em-body 度量与 `rasterScale` 动态校准 Y 基线（基准 63px，限幅 ±10px）。 |
| `StoryBodyLayout.h` | 87 行 | **剧情对话框正文区布局适配**：在构造期直接将 27px 剧情正文降为国服 26px，校验锚点后严格按 `setLineHeight(38) → setDimensions(0,114) → setMaxLineWidth(450) → setAlignment(LEFT,CENTER) → setAnchorPoint(0,0.9)` 顺序调用公共 Cocos API。 |
| `SkillCutinFontLayout.h` | 24 行 | **战斗技能 Cut-in 标题溢出适配**：仅当调用者为 `QbUiCutinWindow::createItem` 且字体族为官方腾讯体（`Tensentype ZhiHei/JiaLiDaYuan`）时，设为 `Label::setOverflow(RESIZE_HEIGHT)` 解决纵向裁切。 |
| `StoryLogLayoutRuntime.inc` | 110 行 | **剧情回放（StoryLog）气泡与实测换行**：带双 ABI RVA 钉死校验 Hook `StoryLogUnit::{addMessage,parseText}`，跳过 `[textColor:...]` 内联样式后调用实测宽度换行（410px 宽），将正文行高改为国服 30px 并撤销左右对话框日服 `-18` 纵偏移。 |
| `ArchiveCaption.h` | 416 行 | **图鉴/主页完整台词中文排版引擎**：提供严格 UTF-8 解码与中文避头尾规则（行首禁闭标点、行尾禁开标点、不拆拉丁词与破折号），实现基于真实渲染宽度回调的三大排版器：`measured_wrap()`（多目标动态规划参考）、`runtime_wrap()`（二分搜索+孤行修正+双行均衡）及 `voice_panel()`（突破引擎 3 行限制的 `@` 段落合并与标点切分）。 |
| `ArchiveCaptionRuntime.inc` | 146 行 | **图鉴/主页字幕 Hook 适配器**：带双 ABI RVA 与虚表校验 Hook `StoryCharaUnit::onTextHome` 与 `LbUtility::initLabelCenterWidthOutline`，按约定框高（`550x318` 标记主页超 3 行长台词、`200..560 x 259/260` 图鉴语音框）路由至 `ArchiveCaption.h` 实测排版并整体等比居中缩放。 |
| `CriThreadFailureObserver.{h,cpp}` | 54 / 92 行 | **CRIWARE 线程创建失败观察器（平台无关）**：维护双 ABI 偏移布局，在 `criThread_CreateByStackSize` 内部 `pthread_create` 返回非零时识别 `crivpd_server` 视频解码线程并做无锁限流日志记录，不改控制流。 |
| `CriThreadFailureAndroid.cpp` | 217 行 | **CRIWARE 指令级拦截适配器**：仅在离线模式（查询 `CNOfflineEntry.offline()`）下安装；对引擎目标地址做 68 字节机器码逐字节校验后，通过 `shadowhook_intercept_instr_addr`（带 `FPSIMD_READ_WRITE`）挂入指令级只读探针，采集 `pthread_attr_t`、`RLIMIT_AS`/`NPROC` 及 `/proc/self/status` 快照。 |
| `shadowhook-2.0.1.h` | 278 行 | ByteDance ShadowHook v2.0.1 官方头文件副本，供 `CriThreadFailureAndroid.cpp` 定义上下文结构与拦截标志。 |
| `archive_core.{h,cpp}` | 654 行 | **加固版 libarchive 3.7.4 ZIP 核心**：解决老设备 `ZipFile` 不兼容冗余 ZIP64 及 Android 10+ W^X 禁止执行 `bsdtar` 的问题。实现 EOCD/ZIP64 容器校验、路径穿越与符号链接拒收、两遍预扫防 TOCTOU（上限 100 万条目）、全程 `openat`/`O_NOFOLLOW` 目录句柄操作、临时文件写盘核验字节 + `fsync` + `renameat` 原子替换以及写前即时取消回调。 |
| `archive_jni.cpp` | 122 行 | **`libarchive.so` JNI 静态导出桥**：向 `io.kamihama.magianative.CNZipTool` 暴露 `cnList`、`cnIsValid`、`cnExtract`（回调 `onProgress(IJ)Z` 联动 Java ZIP 炸弹闸门），并嵌入构建标识 `"libarchive-cn-jni-hardened-20260819"` 供打包脚本审计。 |

### 4.3 与 Java 补丁层的双向交互

- **Java → Native（JNI）**：`CNDownloaderFix.{nativeReleaseDeferredTop, nativeTutorialRestartFailed}`、`CNVersionCheck.nativeClientVersion`、`CNMirrors.nativeSetProxyConfig`、`CNDebugBridge.{nativeDebugOverlayEnabled, nativeDebugFlagTable}` 及 `CNZipTool.{cnList, cnIsValid, cnExtract}`。
- **Native → Java（`JNI_OnLoad` 预缓存 `GlobalRef`）**：回调 `RestClient.startCNDownload`、`CNDownloaderFix.getEndpoint`、`CNTutorialPrompt.{setGameUiVisible, restartAfterPrologue}`、`CNOfflineEntry.offline` 及 `CNZipTool$JniProgress.onProgress`。
- **共享文件系统契约**：通过 `CNPaths` / `resolvePrivDir()` 统一路径，共享 `cn_base_done.flag`、`cn_force_tutorial.flag`、`cn_overlay_active.flag`、`engine_i18n.tsv` 及 `<priv>/debug/*`。

---

## 5. `patch/` 目录：Android Java 补丁与双模运行层（全 195 类）

`patch/` 全部 **195 个 `.java` 文件**（共 52,979 行）均位于 `patch/src/main/java/io/kamihama/magianative/` 包下，编译后拆分打包进 `classes2.dex`（下载 UI 家族）与 `classes3.dex`（其余补丁类与 Rhino 解释器），并由 `tools/java/OfflineEntryPatch.java` 与 `CameraFailurePatch.java` 精确挂钩到原游戏 `classes.dex`。

### 5.1 子系统 1：应用入口、进程生命周期、重启跳板与全局基础设施（16 类）

| 类名 | 核心职责 |
| :--- | :--- |
| `CNApplication` | 自定义 `Application` 入口：识别 `:cnaria2worker` 子进程直接返回；主进程先加载原 `libLoader`，顺序执行 `CN174/173/172Origin` 只读首次观测，再反射触发 `CNDownloaderFix.triggerInstaller()`。 |
| `CNBuildConfig` | 构建期常量：`MAIN_ENGINE`（`"self"` 或 `"aria2c"`）与 `ALL_FILES_ACCESS`（默认 `false`）。 |
| `CNEndpoints` | 全部对外主机名与传输 URL 唯一权威（`ROOT_DOMAIN`、`PAGES_HOSTS`、`ASSETS_BASE` 规范前缀、`MIRRORS_URL`、`PRIMARY/SECONDARY_BASE` 及已退役主机识别）。 |
| `CNEndpointInjectionGuard` | 构建期由 `tools/inject-endpoints.py` 生成的编译守卫类，防止未注入域名直接编译。 |
| `CNPaths` | 无 `Context` 私有目录解析器，经 `/proc/self/{cmdline,status}` 支持多用户/应用分身，与 `MagiaLegacy.cpp` 同口径。 |
| `CNIo` | 轻量流静默关闭工具。 |
| `CNAtomicReplace` | 同目录原子替换原语：唯一临时文件 → `fsync` → `Os.rename` 覆盖 → `syncDir`，严禁先删后写。 |
| `CNDiskSpace` | 磁盘剩余空间检查、防溢出饱和运算与 `ENOSPC` 识别提示。 |
| `CNStorageAccess` | Android 11+ 全文件访问权限状态检测与手动跳转设置页（不阻断常规私有目录下载）。 |
| `CNRestClientActivity` | 反射 `ActivityThread.mActivities` 获取当前前台可见游戏 Activity 及缓存 `appContext()`。 |
| `CNRestart` | Android 14/15 安全进程内重启调度器：生成随机 `nonce` 拉起独立 `:cnrestart` 进程，轮询确认就绪标记后刷新日志并 `killProcess`。 |
| `CNRestartActivity` | 运行于 `:cnrestart` 进程的透明跳板 Activity，写回带 `nonce` 标记后重启主游戏 Activity。 |
| `CNOfflineLauncherActivity` | 废弃组件入口兼容壳，直接重定向至 `jp.f4samurai.AppActivity`。 |
| `CNBootWatchdog` | 下载浮层关闭后 2s 周期观测 WebView 可见性（210s 窗口，跳过序章与非主页），异常时通知 `CNWebRecovery` 而不打断游玩。 |
| `CNStartupProbe` | 在线启动失败后的辅助网络探测（不阻塞离线或启动）。 |
| `CNUpstreamStatus` | 公开上游监控状态的只读诊断拉取（仅故障时补充线索）。 |

### 5.2 子系统 2：嵌入式离线服务引擎、WebView 代理与 JS/Native 桥接层（18 类）

| 类名 | 核心职责 |
| :--- | :--- |
| `CNOfflineEntry` | 双模启动分流总入口（DEX 挂钩注入 `AppActivity`/`Cocos2dxActivity`）。消费一次性启动票据，离线模式获取槽位写者租约、初始化共享本地化、返回虚拟端点 `https://offline.magireco.invalid` 并启动 `CNOfflineNativeBridge`；在线模式透传原下载器并挂载 `CNWebProxy`/`CNDeckState`。 |
| `CNOfflineBootPolicy` | 纯内存生命周期状态机，锁定本进程 online/offline 决策与选定槽位，禁止进程内热切。 |
| `CNOfflineServer` | 应用级离线服务门面，加载 `service.js` 与 `CNCompactCatalog`，统一分发 Native 与 WebView 请求并做脱敏追踪。 |
| `CNOfflineExecutor` | 单线程队列驱动的 **Mozilla Rhino 1.7.15 ES6 解释器**（带 `ClassShutter` 沙箱与 120s 指令看门狗），内置零多余分配的分段 `ResponseJSON` 编码与 `largeRoster` 快速路径防大名单 OOM。 |
| `CNOfflineEarly` | WebView 创建前的只读早期引导/恢复路由处理器，直读 `off3` 已提交存档。 |
| `CNOfflineHost` | 离线模式 WebView 宿主与 `@JavascriptInterface`，拦截静态请求交由 `CNOfflineFiles`，透传 `game:` 原生指令并剥离在线凭据，支持 `patrolPage` 分段传输与许可弹窗调用。 |
| `CNOfflineNativeBridge` | `libMagiaOffline.so` JNI 桥。挂钩前对 APK 内 `libmadomagi_native.so` 做 **SHA-256 精确指纹核验**；离线接管引擎 HTTP/2 与槽位原生存储，在线仅挂连接错误观察器。 |
| `CNOfflineFiles` | 离线 WebView 资源响应器（源 `https://offline.magireco.invalid`）。严格“本地已安装优先、APK 兜底其次”，实施 CSP 头、有效视图墓碑检查、流式公告合并、日记横幅无写盘替换与前端模板兼容转换。 |
| `CNOfflinePath` | 离线 URL 到相对路径的纯函数安全归一化。 |
| `CNOfflineNavigation` | 离线 WebView 导航 URL 映射，保留 `#` 路由同时剥离在线凭据。 |
| `CNPatrolPageParts` | 巡逻页大响应的 WebView 独占瞬态分片传输容器（上限 16 段 × 8 KiB）。 |
| `CNOfflineTrace` | 离线路由与资源失败的有界诊断格式化器。 |
| `CNWebProxy` | 在线 WebView `shouldInterceptRequest` 代理加速层（API 26+，1,273 行）。支持 `off`/`measure`（配对测速对比 TTFB）/`on`（GET 走 `/stream/` 代理、失败自动退直连，POST 透传），维护独立线路权重与冷却期。 |
| `CNWebLocalFiles` | 在线 WebView 本地资源拦截四道安全闸：仅限 http/https、白名单游戏域、路径以 `/magica/` 开头、`canonicalPath` 复核；受保护的 7 个数据管理文件必经 `CNInGameDataGuard`。 |
| `CNWebStateBridge` | 在线模式 `@JavascriptInterface`（名 `CNLocalState`），前端访问 `CNLocalStore` 的唯一入口，含 10s 40 次写限速。 |
| `CNWebRecovery` | 在线主文档 4xx/5xx、传输失败、WAF 拦截与渲染进程退出（`onRenderProcessGone`）的可见恢复控制器。 |
| `CNWebErrorDiagnostics` | 轻量只读页面诊断探针脚本与票据校验。 |
| `CNDeckState` | 在线无状态服务端编队本地持久化装配方，按需注入 `assets/magia/localstate.js` 拦截 XHR 持久化并回注 `userDeckList`。 |

### 5.3 子系统 3：离线存档、多槽位管理、档案导入导出与编辑维护（24 类）

| 类名 | 核心职责 |
| :--- | :--- |
| `CNLocalStore` | `<privDir>/cn-state`（与 WebView 供给区物理隔离）命名空间 JSON 原子存储：通用空间白名单上限 64 槽×512KB，另提供 390 个固定 `off3_*` 分片 bank 槽位与 256KB 写穿缓存。 |
| `CNProfileJSON` | 暴露给 Rhino 的 `MagiaNativeProfileJSON` 原生函数集，提供受限内存分段 JSON 序列化/深拷贝及 `json-shapes-v1` 压缩编解码与字节测算。 |
| `CNOfflineSlots` | 多槽位运行时单例，初始化 `magia_offline_slots/v1` 与 `magia_offline_native/v1`，封装 `Cocos2dxPrefsFile` 偏好同步与熔断。 |
| `CNOfflineSlotLibrary` | 命名槽位存储引擎（`MagiaLocalSlots/v1`），实现代际目录（`g[0-9a-f]{16}`）、唯一运行时写者租约、冷态 fork/rename/reset/delete、备份恢复与孤儿代际清理。 |
| `CNOfflineSlotManager` | 仅限冷态执行的槽位管理业务层（含预检批删 `deleteMany`、损坏档案诊断与恢复）。 |
| `CNOfflineSlotRuntime` | 将物理槽位或旧版 legacy 后端适配到统一逻辑存档协议的运行时 `Lease`。 |
| `CNOfflineSlotActions` | 面向 UI 层构建 `CNOfflineSlotManager` 回调的胶水层。 |
| `CNOfflineSlotArchive` | 便携冷态槽位 ZIP 归档（纯数据+偏好，不含代码），提供导出、指纹计算、验签与隔离暂存原子导入。 |
| `CNOfflineSlotTransfer` | 基于系统 SAF 文档选择器的存档流式导入导出封装，不申请宽泛存储权限。 |
| `CNOfflineVerifiedExport` | 强一致“已验证完整备份”机制：导出闭流后重开验证 SHA-256 并签发内存级不可伪造 `Receipt`，作为破坏性维护操作的前置凭证。 |
| `CNOfflineBundledPreset` | 随 APK 内置的一次性进度预设（`bundled-progress.zip`）安装器，写 `ready.json` 持久化消费记录，玩家删除后永不重复发放。 |
| `CNOfflineNativeState` | 槽位关联的原生 Cocos 偏好捕获与首次启动注入器。 |
| `CNOfflineProfileReader` | 只读已提交 `off3` 双 bank 存档读取器。 |
| `CNOfflineProfileManagement` | 旧版内置档案重置/恢复的只读预检与目标存储 ID 计算。 |
| `CNOfflineEditorBank` | 冷态档案编辑器的对侧 bank 暂存写入器与副本命名辅助。 |
| `CNOfflineEditorDialog` | 按需打开的内嵌存档编辑器 WebView 对话框（严禁任意路径与外网导航）。 |
| `CNOfflineHistoryMaintenance` | 显式冷态历史记录裁剪维护引擎（强制校验 `CNOfflineVerifiedExport.Receipt`）。 |
| `CNOfflineHistoryDialog` | 历史维护交互弹窗（显式单次操作）。 |
| `CNOfflineImport` | 玩家手动离线资源 ZIP 导入逻辑（槽位识别、Archive Lock 互斥、候选目录管理）。 |
| `CNOfflineImportActivity` | 透明跳板 Activity，拉起系统文件选择器导入普通离线包或签名私有包（带独占锁）。 |
| `CNManualArchive` | 手动 ZIP 覆盖解压器（支持自定义目录、字体导入及 `CommitGuard` 钩子）。 |
| `CNManualResourceImport` | 手动导入路径安全分类与 `CommitGuard` 实现，覆盖字体/受管资源前执行保护校验。 |
| `CNSignedPrivateImport` | 显式签名私有资源容器解析器，校验官方签名并结合 `prior-installed/` 管理已安装发现行。 |
| `CNPickedOfflineBase` | 玩家手动选取的离线基础包（`base-v10`）非活动副本保留与遗忘管理。 |

### 5.4 子系统 4：下载器、Aria2 独立进程引擎、镜像选路、热更新、APK 更新与验签体系（51 类）

#### (1) 核心安装器与自建分片下载调度（13 类）
- `CNDownloaderFix`（3,375 行）：资源安装器总控，编排 SNAA 引导、13 个基础大包 + 5 个热更槽位流水线、规范完成标记、引擎切换、导入让锁与首次安装完成序章联动。
- `CNChunkedDownload`（1,310 行）：自建 HTTP Range 分块下载引擎，按 `ChunkManifest` 以 16MiB 校验块为最小事务单元（独立临时块 MD5 通过才入主 `.part` 并持久化 `CNVTX5-HASH`），防坏块污染与跨镜像错拼。
- `ChunkManifest`：基础大包固定分块 MD5 清单解析。
- `CNDownloadConcurrency`：全局长连接并发闸门（上限 8，等待不计停滞）。
- `CNDownloadMode`：“单线程可靠模式”开关（支持云端强制或手动启用）。
- `CNDownloadRoute`：玩家首选线路偏好、当前实际线路与重试轮次追踪。
- `CNDownloadRestart`：单包强制重下代际号与手动传输租约让位协调。
- `CNDownloadSlowNotice`：持续低速提醒判定（仅提示，不丢字节）。
- `CNDownloadPresentation`：无 Android 依赖的下载速率/进度与署名统计计算。
- `CNManualRedownload`：单 ZIP 手动强制重下协调（不撤销总完成标记）。
- `CNBaseScope`：界定固定的 13 个基础大包集合。
- `CNHttp`：统一加固的 `HttpURLConnection` 工厂（UA、超时、系统代理直连及 Aria2 代理导出）。
- `CNUserAgent`：补丁侧统一 `User-Agent` 生成器。

#### (2) Aria2 双 TLS 独立工作进程引擎（5 类）
- `CNAria2`：通过 loopback JSON-RPC 驱动单会话常驻 `aria2c`（规避二次 `execute()` 的 `OptionParser` UAF 崩溃）。
- `CNAria2Lib`：`libaria2c_{ossl,gnutls}.so` 双 TLS 后端 JNI 封装，仅在工作进程加载。
- `CNAria2Process`：识别当前是否处于独立下载工作进程。
- `CNAria2WorkerProvider`：独立下载进程的私有 IPC `ContentProvider` 宿主。
- `Aria2EngineFailover`：双后端“死人开关”持久化故障切换状态机（原生崩死自动 `OSSL ↔ GNUTLS`，连续 4 次崩溃回退自建引擎，版本升级清零）。

#### (3) 镜像目录与多源传输发现（6 类）
- `CNMirrors`（1,143 行）：解析 `config.json` 镜像与动态参数，实现前两条健康镜像 256KB 并发测速竞速与失败冷却换线。
- `CNTransportMirrors`：签名客户端更新扩展传输镜像解析与去重。
- `CNUpdateSources`：并行多源元数据发现器（不因单个陈旧源提前中止）。
- `CNR2Resources`：Cloudflare R2 内容寻址层（`/release-mirrors/sha256/<sha256>/<file>`），内嵌 13 基础包精确指纹。
- `CNPublicResources`：独立公开资源仓的固定信任锚。
- `CNResourceChannel`：逻辑资源名与远程分发通道文件名映射。

#### (4) 事务化解压与 ZIP 工具（4 类）
- `CNArchiveInstallTx`：优先调内置 `libarchive.so` 解压基础大包（含 50x ZIP 炸弹闸门与磁盘预检），不可用时降级带 checkpoint 断点续解的 `ZipFile`。
- `CNArchiveValidate`：基础 ZIP 结构与分块哈希完整性校验。
- `CNZipTool`：`libarchive.so` JNI 串行化封装及 64 位整数溢出防护。
- `CNZipPlan`：下载前解析中央目录预估真实解压空间。

#### (5) 热更新、增量脚本与修复状态机（8 类）
- `CNHotUpdate`：热更 ZIP 镜像下载执行器。
- `CNHotUpdateCheck`（2,126 行）：并行检查台词/全量 JS/JS 增量/离线基础/离线增量 5 槽位（共用 45s 预算），管理浮层停留窗口与自愈提交。
- `CNHotUpdateTx`（958 行）：四阶段原子事务引擎（预检 → 解压暂存 → `journal` + `fsync` → 原子换入 + 孤儿文件清理），支持开机 `recover()` 自动前滚/回滚。
- `CNHotUpdateValidate`：热更 `VerMeta` 模型及大小/MD5/SHA-256/签名验收。
- `CNHotUpdateQueryFailure`：热更查询异常与可读摘要封装。
- `CNJsDelta`：累计式 `cn_js_delta.zip` 基线校验、缓存与全量包刷新后自动重放。
- `CNResourceRepairState`：官方五阶段修复链（`base → scenario → full JS → js_delta → offline_delta`）持久化断点状态机（Schema v3 + SHA-256 自校验）。
- `CNPackageReceipt`：验收提交后的安装来源回执持久化记录。

#### (6) 客户端 APK 更新、签名验真、版本检查与回滚配置（15 类）
- `CNVersionCheck`：客户端版本自动/手动检查协调器。
- `CNApkUpdateActivity`：应用内 APK 更新下载进度与系统安装器拉起 Activity。
- `CNApkDownload`：绑定精确大小与 SHA-256 身份的 APK 下载器。
- `CNApkIdentity`：安装前核验已下载 APK 的包名、版本号、目标证书及轮换链。
- `CNApkProvider`：仅向系统包安装器授一次性只读权限的专用 `ContentProvider`。
- `CNClientChannel`：发布线身份、语义版本与 URL/重定向白名单。
- `CNClientUpdateHttp`：支持断点续传与重定向宿主校验的 APK 专用 HTTP 封装。
- `CNSignedClientUpdate`：内嵌 3072-bit RSA 公钥的 `MAGIACN-APK-UPDATE-V1` 签名信封验证器。
- `CNSignedResourceUpdate`：`MAGIACN-RESOURCE-UPDATE-V1` 官方热更资源签名验真器。
- `CNReleaseTrust`：钉死的 `LEGACY`/`RELEASE` 发布者证书指纹与历史链规则。
- `CNRollbackProfiles`：`MAGIACN-ROLLBACK-INDEX-V1` 签名回滚索引验证器，支持回滚最近最多 3 个历史兼容壳版本且保留最新资源与存档。
- `CNOptionalUpdates`：“更新发现与用户同意分离”协调器，锁定展示快照防止后台静默追装。
- `CNUpdateSelection`：显式同意状态机、旧版交接窗口预留与排他锁。
- `CNUpdatePreference`：持久化用户跳过/稍后提醒偏好（绝不混淆为已安装）。
- `CNUpdateHistory`：内置及缓存更新历史只读展示缓冲区。

### 5.5 子系统 5：资源分层、代际溯源取证与精确资源/字体/本地化修复（38 类）

#### (1) 跨版本溯源取证与固定发行对（15 类）
- `CNReturnOrigins166` / `CNReturnOwned166`：1.6.6（1041）叶子资源账本与 9,301 路径首次写入稀疏快照归档。
- `CN167Origins` / `CN167Stable` / `CN1045MediaOrigin`：1.6.7（1045）关键原件封存、稀疏预像库与媒体/XML 严密取证（`Os.lstat` 防链接欺骗）。
- `CN168Stable` / `CN1047MediaOrigin` / `CNFullWeb105`：1.6.8（1047/1049+）稀疏预像账本、媒体取证与全量 JS 105 目标权威集。
- `CN170Origin` / `CN170Media`：1.7.0 首次写入独立只读观测器及通用媒体/清单校验原语。
- `CN172Origin` / `CN173Origin` / `CN174Origin`：1.7.2–1.7.4 主进程启动首次观测器，在 `noBackupFilesDir` 封存上一代证人与当前固定资源对摘要。
- `FixedReleaseDeltaPair` / `FixedResourceJson`：严格解析并锁定 APK 内置配套增量对 `fixed-resource-pair-v1.json`（禁止注释/重复键/尾随垃圾）。

#### (2) 离线资源包、紧致主数据目录与视图投影（9 类）
- `CNOfflineAssets` / `CNOfflineCatalog`：APK 内置离线脚本与主数据有界解码入口。
- `CNCompactCatalog`：不可变二进制 DAG（`MCATBIN1`）的 Rhino 懒加载只读视图（按需经 `WeakReference` 实例化容器，大幅压低低端机堆内存峰值）。
- `CNOfflinePack` / `CNOfflineDelta` / `CNOfflineBaseMedia`：第四层冻结包 Pack17、累计增量 Pack18 与基础包 v10 校验及分层读取接口。
- `CNOfflineEffectiveView` / `CNOfflineResourceView`：安装期有效视图合并与删除墓碑（`deleted`）校验；回滚档案只读历史资源视图选择。
- `CNMovieInventory`：固定视频包（`movie.zip`/`movie2.zip`）真实文件存在性核验。

#### (3) 共享本地化与定点资源/字体/图集/音频修复（14 类）
- `CNSharedLocalization` / `CNSharedLocalizationStore`：共享中文本地化调度器与原子事务库（强制 `acceptedBefore` 校验、留存 `.cn-localization/<bundle>/before-sha256/` 原件支持回滚）。
- `CNOfflineRecoveredResources` / `CNOfflineMissingFile`：排他创建无硬链接的 `missing-only` 缺件补全器（不覆盖已有汉化）。
- `CNOfflineAtlasRepair` / `CNOfflinePrologueRepair` / `CNOfflinePrologueLogoRepair` / `CNOfflineSpfxRepair` / `CNMatsuriMotion`：分别负责美游图集对、序章第 3 话 6 敌人血量、序章 Logo、`610200` SPFX 特效对、茉莉 0 号动作别名的精确原子修复。
- `CNFontCharRepair` / `CNFontImportPlan` / `CNFontPrune`：输入法字表 10 字补全、手动字体 ZIP 导入规划与两份冗余发行字体精准清理。
- `CNOfflineMemoriaImages`：记忆结晶缩略图按需视口虚拟化加载适配（内嵌 `memoria-image-window.js`）。
- `CNBgm`：下载浮层专用无缝循环 BGM 播放器（`MediaExtractor` + `MediaCodec` 解码 OGG 至 `AudioTrack` PCM 流，按 `bgm.json` 精确采样帧回绕消除编码器 padding 缝隙）。

### 5.6 子系统 6：离线玩法兼容、活动/抽卡/公告/日历模拟与页面文本适配（19 类）

均坚持**仅内存响应转换、精确源哈希/锚点门控、不覆写磁盘原文件**：

- **时钟、日历与公告**：`CNOfflineCalendar`（每档独立历史日期偏好）、`CNOfflineCalendarModel`（纯函数展示预览模型）、`CNOfflineAmbientClock`（主页/巡逻昼夜氛围解耦读物理时钟）、`CNOfflineAnnouncements`（缺正文补全）、`CNOfflineAnnouncementHistory`（经临时 spool 文件流式合并 3,591 条历史公告防 OOM）、`CNOfflineEventBanners`（历史活动横幅排期与弹性容错）。
- **前端模板与模拟适配**：`CNOfflineTextLocalization`（审阅文本叠加）、`CNOfflineOfficialUi`（官方 UI 字节优先）、`CNOfflineTemplateCompat`（1,100 行，含编队属性战力、强化防抖、镜层恢复、空助战槽等兼容）、`CNOfflineActivitySimulationTemplates`（117KB，按偏移/哈希精准绑定图鉴语音与活动模拟守卫）、`CNOfflineGachaSimulationTemplates`（抽卡模板模拟分支）、`CNOfflineRemainingDisplay`（88KB，缺失原图的文本降级占位与箭头重定向）、`CNOfflineCharaResultCompat`（角色结算官中字面量）、`CNRaid1129Opening`（特定单人讨伐首关拦截与标签适配）。
- **本地好友/助战/单人视图与双端安全守卫**：`CNOfflineLocalFriendUi`、`CNOfflineQuestSupportPeers`（跨冷态槽位只读读取本地助战）、`CNOfflineSoloPartyView`、`CNGalleryCaptionMarkup`（双端共用图鉴标记流式转换）、**`CNInGameDataGuard`**（双端拦截 7 个前端核心文件，从 UI/JS/AJAX/Native 四层锁定“清缓存/引继/删号”，防玩家游戏内误毁数据）。

### 5.7 子系统 7：下载与离线启动 UI 浮层、调试系统、日志/崩溃记录、相机保护与安全合规（29 类）

- **UI 浮层与序章控制（12 类）**：`CNCNDownloadUI`（6,015 行，挂于 `decorView` 的毛玻璃双栏主下载与启动浮层）、`CNDownloadUiAssist`（1,455 行，DPI 缩放与停留状态辅助）、`CNOverlayLayout`（平板/手机多断点算术布局）、`CNCompactMetadataRow` / `CNLogoHeaderLayout` / `CNDownloadTouchFrame`（自定义布局与触摸观察包装器）、`CNOfflineDownloadUi` / `CNOfflineDownloadGate` / `CNOfflineDownloadPolicy` / `CNOfflineOverlayModel` / `CNOfflineWebModal`（离线启动模态、资源门检与私有 WebView 弹窗）、`CNTutorialPrompt`（序章重播 flag 与重启联动）。
- **免 Root 调试工具链（4 类）**：`CNDebugFlags`（`<privDir>/debug/` 排障与故障注入开关，严守不放开安全校验红线）、`CNDebugBridge`（双侧开关同步接线）、`CNDebugHud`（顶部调试提示条）、`CNDebugOverlay`（2,343 行应用内图形化调试悬浮窗）。
- **双轨日志与崩溃取证（8 类）**：`CNLog`（1,017 行，logcat + 3,000 条内存环 + 滚动文件三路去重日志）、`CNLogFormat`、`CNLogRetention`（双诊断目录 50 MiB 共享上限与导出租约保护）、`CNLogBundle`、`CNLogShareProvider`、`CNGameplayLog`（默认开启的游玩日志，带正则凭据脱敏管线）、`CNGameplayLogUi`、`CNCrashHistory`（开机异步采集 Android 11+ 上次进程异常死亡原因）。
- **相机故障收敛、安全外链与开源许可（5 类）**：`CNCameraFailureGuard` / `CNCameraImageStore`（收敛 `jp.f4samurai.camera` Camera2 异常与竞态至主线程，10s/15s 超时防黑屏死锁，同步校验 JPEG 写入）、`CNSafeLink`（云端外链强制 HTTPS + 硬编码域名白名单防钓鱼）、`CNLicenseDialog` / `CNLicensePolicy`（应用内只读开源许可弹窗）。

### 5.8 双模运行时数据流概览

```mermaid
flowchart LR
    Start["CNApplication.onCreate"] -->|":cnaria2worker"| Worker["CNAria2WorkerProvider + libaria2c.so"]
    Start -->|"主进程"| Origin["CN174/173/172Origin 首观"]
    Origin --> Entry["CNOfflineEntry.beforeGame"]
    Entry -->|"消费一次性离线票据"| OffSlots["CNOfflineSlots 拿写者租约"]
    OffSlots --> OffBridge["CNOfflineNativeBridge<br/>校验 libmadomagi_native.so 指纹 + Hook"]
    OffBridge --> OffExec["CNOfflineServer / Rhino Executor<br/>+ CNCompactCatalog + CNProfileJSON"]
    OffExec <--> OffWeb["WebView: CNOfflineHost + CNOfflineFiles<br/>+ 兼容模板 + CNInGameDataGuard"]

    Entry -->|"默认在线模式"| Ver["CNVersionCheck<br/>(RSA 验签 / CNRollbackProfiles)"]
    Ver --> DL["CNDownloaderFix + CNHotUpdateCheck<br/>(自建分块 / Aria2 + libarchive + CNHotUpdateTx)"]
    DL --> Loc["CNSharedLocalization 原子本地化"]
    Loc --> OnWeb["WebView: CNWebLocalFiles + CNWebProxy<br/>+ CNDeckState + CNBootWatchdog"]
```

---

## 6. `offline/` 目录：离线核心服务端、存档编辑器、全量数据与专项修复

`offline/` 是全仓体量最大的目录（**8,046 个文件**，**674.81 MB**），包含 3 个顶层配置文件与 **35 个功能子目录**，完整支撑了离线模式的后端业务逻辑、存档编辑、前端与本地化补齐、主数据表、原生桥接以及自动化测试与构建。

### 6.1 根目录配置文件（3 个）

- **`offline/package.json`**：宿主机测试入口（`magia-offline-host-tests`，零 npm 运行时依赖），提供 `npm test`（`node tools/test.js --portable` 可移植单测）与 `npm run test:integration`（外部全量 catalog 集成测试）。
- **`offline/modules.json`**：ES5 模块打包拓扑清单（`formatVersion: 1`，压缩器锚定 Terser `5.44.0`）：
  - `bundles["service.js"]`（76 模块）：运行于 Android Rhino 引擎或预编译 AOT 字节码中的无 UI 业务核心；
  - `bundles["runtime.js"]`（79 模块）：完整前端离线运行时（`--precompiled-core` 模式下裁剪为 5 个 WebView 薄壳转发至 `CNOfflineHost`）；
  - `entry`：`offline-entry.js`（打包为 `magia/offline/start.js`）。
- **`offline/LICENSE.scope.md`**：声明原创离线代码采用 GPL-3.0，明确第三方依赖、原游戏素材/剧情/翻译/字体维持各自权利边界。

### 6.2 `offline/src/` 核心离线业务逻辑与 API 服务（全部 83 个模块）

全部模块采用 **UMD + ES5 严格模式**编写，同时兼容 Node.js 宿主机测试、Android WebView 与 Rhino 1.7.15。核心机制为单写入队列、乐观锁 `revision` CAS、幂等回执（receipt）与请求级派生目录视图。

#### (1) 启动引导、传输拦截与宿主服务壳（6 个）
| 模块 | 大小 | 核心职责 |
| :--- | ---: | :--- |
| `offline-entry.js` | 14.7 KB | 打包为 `start.js` 在原游戏前端前注入：启动 Bootstrap、安装玩家名输入校验，并注入个人 ID 样式、主页历史日期 `+1` 推进控制、普通活动关闭拦截弹窗及商店过期自动刷新 4 个守护。 |
| `offline-bootstrap.js` | 4.5 KB | WebView 侧初始化器：校验宿主状态，常规模式下经 `CNOfflineHost` 同步代理（含 `PatrolTop` 分片拉取），宿主机模式下直连 `CNLocalState + Profiles + Session`。 |
| `offline-transport.js` | 10.6 KB | 完全接管 `XMLHttpRequest`/`fetch` 并封杀 `sendBeacon`/`WebSocket`/`EventSource`：同源 `/magica/*` 静态走本地拦截，`/magica/api/*` 与好友检索路由到 `session.dispatch`（自动注入抽卡/巡逻幂等令牌），其余外网请求一律拦截返 `403`。 |
| `offline-service.js` | 19.8 KB | Rhino 单线程服务入口：展开 `packedShapes`/`packedRecords`/`packedEnemies` 并 `Object.freeze`；支持选档期轻量 `activityOverrideOnly` 模式；管理存档加载/迁移/巡逻压缩、战斗期隔离时钟（`battleSession`）、活动覆写与存档编辑器稀疏面板覆写投影。 |
| `offline-state.js` | 18.6 KB | 轻量核心状态机：规范化持久化编队、剧情已读/跳过、道具消耗与状态表，含 `commit` 克隆回滚保护。 |
| `session.js` | 423.4 KB | **离线 API 总调度器（3,976 行）**：统一处理 `/magica/api/*` 全量页面读接口与业务写接口、主数据水合（`MASTERS`）、先持久化后响应事务保证以及多档本地助战聚合（`peerProfiles`）。 |

#### (2) 存档管理、时间系统与活动准入控制（6 个）
- `profiles.js`（49.9 KB）：`off3_<id>_head` + 双 Bank（A/B）最多 32×512KB 分片存储协议、乐观锁 CAS、`json-shapes-v1` 压缩编解码、多版本升级迁移与原生 `MagiaNativeProfileJSON` 零大串拷贝优化。
- `content-clock.js`（4.6 KB）：独立于设备时钟的 `system`/`historical` 历史内容时钟（`YYYY/MM/DD HH:MM:SS`，上限 `2024/07/31 14:59:59`，战斗/序章/Scene0 进行中锁定）。
- `activity-timeline.js`（3.0 KB）：依据内容时钟判定活动可见窗、入场条件与团队战预/决赛阶段。
- `activity-override.js`（35.0 KB）：逐档案活动覆写控制器（普通活动/镜层/特殊战/商店独立选“跟随日期/指定/关闭”），派生请求级目录视图而不污染主数据。
- `account-attendance.js`（3.4 KB） / `login-milestones.js`（5.5 KB）：统计真实访问天数（不随历史日历伪增）与累计登录里程碑推进。

#### (3) 角色养成、属性强化与记忆结晶（7 个）
- `growth.js`（17.8 KB）：还原原客户端 `CardUtil` 全量经验表、成长曲线、大成功/超大成功、羁绊与觉醒/魔力解放/突破计算计划。
- `mental-enhancement.js`（10.8 KB） / `attribute-enhancement.js`（7.0 KB）：精神强化树路径连通校验与面板/情感技能加成提交；六属性盘解锁与总战力更新。
- `full-unlock-growth.js`（6.2 KB）：全解锁预设档增量养成补齐（`indexed-full-growth-v1`）。
- `piece-compose.js`（10.2 KB） / `piece-operations.js`（13.6 KB）：记忆结晶强化/突破、锁定、卸下、出售与保管库存取事务。
- `native-display-aliases.js`（2.1 KB）：原生战斗技能/记忆名按 `[type, id, name]` 精确元组替换中文名。

#### (4) 战斗入场、AP/BP、续关与结算系统（5 个）
- `battle.js`（85.6 KB）：验证编队/助战/NPC/门票/AP，装配原生战斗报文（`playerList`/`waveList`/`scenario`/`artList`/`memoriaList`），交由原生引擎真实执行。
- `settlement.js`（215.7 KB）：开战前冻结奖励计划，战后核验原生结果并原子结算 Rank/EXP/羁绊/CC/掉落/首通/三星任务/剧情解锁/活动进度与不可变 `battleReceipts`。
- `ap.js`（14.9 KB）：纯函数 AP/BP 自然恢复投影、溢出保留与回体事务。
- `native-continue.js`（22.7 KB）：原生战斗魔法石续关协议（含中断恢复 `recoveryEpoch` 防重复扣石）。
- `mirror-finale.js`（4.5 KB）：第二部第 12 章第 5 话镜界 5 压制点永久计数与可逆占领控制。

#### (5) 扭蛋（抽卡）体系（9 个）
- `gacha.js`（19.5 KB）：扭蛋总控路由、概率展示与历史回查。
- `ordinary-gacha.js`（75.5 KB）：常驻/限定池事务核心（付费/免费石、各类券、每日免费、百抽/共享保底 `sharedPityState`、调整屋币、重复角色转魔力石/命运瓶、幂等收据）。
- `selectable-gacha.js`（21.7 KB）：角色/记忆自选 UP 与周年自选池。
- `gacha-odds.js`（5.8 KB）：两阶段公开概率分布编译与纯函数抽样。
- `support-gacha.js`（11.4 KB） / `support-observed.js`（4.3 KB）：友情点支援抽（含记忆自动出售换 CC）与观测支援池适配。
- `campaign-box.js`（16.3 KB）：有限箱子活动抽箱（单/十/全/最大抽与重置同事务）。
- `gacha-discovery.js`（1.4 KB）：扫描持有、保管库与全部抽卡回执维护图鉴 NEW 标记。
- `gacha-history-maintenance.js`（4.3 KB，未入默认 bundle）：需宿主校验完整导出哈希后才允许执行的抽卡历史明细瘦身原语。

#### (6) 商店、礼物箱、模拟课金与任务体系（7 个）
- `shops.js`（29.2 KB） / `shop-selector.js`（7.3 KB）：按内容时钟刷新与多货币限购商店事务；逐档案历史商店选择轴（固定首日限购基准）。
- `presents.js`（14.9 KB）：统一礼物箱入队与原子领取（含角色溢出转魔力石）。
- `stone-purchase.js`（4.7 KB）：本地免费模拟魔法石档位（25–5000）记账，不碰支付 SDK。
- `missions.js`（8.8 KB） / `mission-progress.js`（17.9 KB） / `doppel-missions.js`（10.9 KB）：每日/累计/限定/物语/魔女化身挑战进度推进与原子领奖。

#### (7) 剧情、图鉴、好友、个性化与巡逻（9 个）
- `story-only.js`（16.4 KB）：无战斗纯剧情关（含二部 12 章 6 话特殊回放）。
- `story-collection.js`（4.4 KB）：剧情回放投影与回想书签解锁活动剧情。
- `login-stories.js`（6.5 KB） / `side-story.js`（5.4 KB）：按日期触发的登录剧情队列；主线通关驱动的支线解锁。
- `collection-galleries.js`（5.3 KB）：角色/记忆/魔女图鉴投影与功能锁解除。
- `personalization.js`（28.6 KB）：改名、签名、看板娘/Live2D、主页背景、称号、公告已读与个人档案组装。
- `archived-friends.js`（14.6 KB）：归档好友快照本地关注持久化，融合多档本地助战（`save-support:peer:`）。
- `event-records.js`（4.5 KB）：活动战绩与排名战历史只读投影。
- `patrol.js`（33.7 KB）：巡逻单队/一键出发与收取、统计掉落模型、幂等代号与旧存档冗余压缩。

#### (8) 镜层 PVP / 排名战 / 镜层任务（7 个）
- `arena.js`（36.6 KB） / `arena-progress.js`（9.4 KB）：自由阶层原生 ARENA 匹配、开战、结算、中断恢复与战斗回放存取；阶层晋升与 BP 状态机。
- `arena-mission.js`（22.1 KB）：活动 1006 镜层特殊任务独立事务。
- `arena-ranking-local.js`（13.3 KB）：周期隔离的本地模拟排名战。
- `arena-ranking-original.js`（19.1 KB） / `arena-ranking-original-native.js`（5.4 KB） / `arena-ranking-original-rules.js`（4.7 KB）：2024 原版镜层排名战冻结对手库、预/决赛每日额度、BP 刷新与倍率计分规则。

#### (9) 定期与限时大型活动模块（24 个）
- **心魔/团队战**：`group-battle.js`（38.5 KB）、`group-battle-pages.js`、`group-battle-periods.js`。
- **百祸挑战与全系列限定任务**：`museum.js`（21.3 KB）、`museum-history.js`（多期隔离复用 2037 壳）、`museum-missions.js`（46.0 KB，覆盖百祸/日常塔/活动塔限定任务）。
- **歼灭战（五队轮战）**：`extermination.js`（22.4 KB）、`extermination-progress.js`。
- **日常塔 / 活动塔 / 分支 / 特训 / 魔女五感 / 魔女之夜**：`daily-tower.js`（49.5 KB）、`event-tower.js`（36.8 KB）、`event-branch.js`（15.1 KB）、`event-training.js`（18.4 KB）、`event-witch.js`（23.5 KB）、`walpurgis.js`（12.5 KB，含本地世界进度与羽毛贡献）。
- **Puella Historia & Scene0 & 愚人节相扑**：`puella-historia.js`、`puella-pillar.js`、`scene0-pages.js`、`scene0-flow.js`（18 章 135 DAY 观察链）、`scene0-login-gifts.js`、`sumo.js`（2021/2022/2024 愚人节相扑）。
- **大体积内嵌只读选关与据点活动模块**：`event-accomplish-selection.js`（336.6 KB，1027 号只读选关与编队预备）、`event-three-accomplish.js`（369.3 KB，3 期历史百祸只读选关）、`event-singleraid-known-points.js`（347.7 KB，仅 `service.js`，1023/1008/1109/1072/1096 奈叶联动等单人讨伐据点主数据与已验证据点开战准入）、`nanoha-point-story.js`（仅 `service.js`，奈叶联动据点剧情令牌安全登记）。

#### (10) WebView 专属 UI 适配模块（3 个，仅 `runtime.js`）
- `stone-purchase-ui.js`（复用 `PopupClass` 的本地免费领石弹窗）、`player-input-ui.js`（中文玩家名 1–8 字符/防 Bidi 校验与中文化错误提示）、`sumo-ui.js`（愚人节相扑选人与战斗界面绑定）。

---

### 6.3 `offline/native/` 离线 C++ 引擎桥接层（6 个文件）

编译为双 ABI **`libMagiaOffline.so`**（16KB 页对齐），在不修改原引擎 `libmadomagi_native.so` 二进制的前提下完成离线通信、存储、立绘与视频接管：

| 文件 | 大小 | 核心职责 |
| :--- | ---: | :--- |
| `OfflineNative.cpp` | 28.0 KB | 导出 8 个 `CNOfflineNativeBridge_*` JNI 函数。通过 ShadowHook 拦截 `Http2SessionManager::{connect,reconnect,close,update}` 将原生 GET/POST 请求经 JNI 转发给本地离线调度器并构造真实 `Http2Response` 回调（4 MiB 上限、20s 排队超时保护）；在线模式仅挂 `Http2Session::{onError,onResponse}` 观察器；同时挂载 `LbUtility` 存储、`QbUtility` 战斗卡面与 `CriMovieLayer` 视频 Hook。 |
| `NativeStorage.h` | 8.7 KB | 严格仅拦截 `madomagi/` 下 6 类战斗/剧情临时文件（`start.json`、`send.json`、`replay.bin`、`record.json`、`storyData.json`、`data*.bin`）与 `KEY_ENTRY_QUEST_ID`，重定向至进程锁定的槽位原生目录；将原生 HTTP 500 映射为 503 防止引擎误删待重试战斗。 |
| `BattleCardArt.h` | 2.6 KB | 线程局部 `Scope` 读取离线战斗构造器注入的 `_offlineDisplayCardId`，核验目标存在后仅替换战斗详情图（`_m`）与头像（`_s`），绝不篡改真实 `cardId`/稀有度/行动盘。 |
| `MovieErrorRecovery.h` | 3.6 KB | 双 ABI 固定偏移读取 `CriMovieLayer` 与 `criManaPlayer_GetStatus()`：离线模式下遇到解码 Error(7) 切至引擎完成态 state=4，或对跳步至 PlayEnd(6) 补回 `1→2` 边沿，防止过场/必杀视频卡死。 |
| `MoviePlaybackTrace.h` | 1.3 KB | 零堆分配 32 槽位追踪表，记录每次加载是否观测到 `Preparing(2)..Playing(5)`，防止上一段视频遗留 PlayEnd 误杀下一段。 |
| `OnlineStartupPolicy.h` | 0.8 KB | 仅将 `/magica/api/system/native/getDomainPath` 的 HTTP 403 归类为“联机启动失败”，防止普通请求错误误触发离线引导。 |

### 6.4 `offline/overlay/` 独立离线启动器与历史日历前端 UI（3 个文件）

打包至 `assets/magia/offline-overlay/v1/`，由 `CNOfflineWebModal` 在进入游戏前加载：
- `index.html`（9.0 KB）、`app.js`（54.5 KB）、`app.css`（40.4 KB）：提供字号缩放（25%–150%）、历史运营日期范围（`2017.08.22 — 2024.07.31`）按月/类型/可玩状态与中/日名称筛选、普通活动/镜层/心魔战/商店四轴独立覆写、多存档槽位全生命周期管理（新建/导入/继承/改名/导出/清理抽卡明细/备份恢复/批删）及拉起内置存档编辑器入口。

### 6.5 `offline/save-editor-src/`（15 文件）与 `offline/save-editor/`（3,568 文件）：内置存档编辑器

移植并深度适配自开源 `MagiaSaveEditor`（GPL-3.0），采用**零第三方前端框架（Vanilla HTML/CSS/JS）+ 纯 Python 3.10+ 标准库核心 `magiasave` + 双运行模式**：
- **Android 内嵌运行模式**：借助 `offline/save-editor/runtime/` 中的 **Pyodide 0.26.4（WebAssembly 版 CPython 3.12.1）** 在独立 Web Worker（`static/worker.js`）内解压 `core.zip` 并执行 `static/session.py`；保存时将新生成的 ZIP 按 24KB Base64 分块经 `SlotHost.begin/chunk/finish` 事务写回当前选中槽位。
- **桌面本地模式**：`magiasave/server.py` 启动 `127.0.0.1` HTTP 服务并复用同一套静态资源。

| `save-editor-src/` 模块 | 核心职责 |
| :--- | :--- |
| `magiasave/model.py`（243.7 KB） | **核心语义编辑引擎（`Editor`，4,940+ 行）**：内置只读白名单防越界 diff 保护（任何非法改动整批回滚），提供全部 10 大标签页（概览、资源状态、道具、魔法少女/精神树/属性盘/面板覆写/Doppel/服装、记忆结晶/面板覆写、队伍/阵型、剧情关卡拓扑、挑战任务、养成素材、白名单原始 JSON）查询与 50+ 项编辑操作。 |
| `magiasave/slot.py` & `archive.py` & `zipfmt.py` | 完整复刻客户端 `profiles.js` 与 `CNOfflineSlotArchive` 的窄子集 ZIP 规范、UTF-16 切片、`json-shapes-v1` 编解码、双 bank 轮换、`revision+1` 及 `manifest.json` SHA-256 自检。 |
| `magiasave/jsjson.py` & `protocol.py` & `errors.py` | 与 JS `JSON.stringify` 逐字节等价的序列化器、客户端路径/上限白名单协议及 `save_*` 错误码。 |
| `magiasave/growth.py` & `masters.py` & `catalog.py` | 移植自 `growth.js` 的 100% 一致数值公式、525 张卡片与 1,041 枚记忆基础表、官方中文主数据索引。 |
| `magiasave/server.py` & `paths.py` & `dialogs.py` & `__init__.py` & `README.md` | 本地 HTTP/API 服务、跨环境路径解析、桌面可选 `tkinter` 文件框与源码/ZIP 同步规范（由 `tools/sync_mobile_editor.py` 校验同步）。 |

`offline/save-editor/` 另含 `core.zip`（2.20 MB，内含 `magiasave/*.py` 与 24 份主数据 JSON）、`runtime/`（Pyodide 7 文件）、`static/`（`app.js` 4,475 行等 6 文件）及 `assets/` 下 **3,550 张 PNG 图标**（角色卡/头像/记忆/道具/素材/魂石/属性/精神图标）。

### 6.6 `offline/data/` 全量游戏数据与内置存档（243 个文件，243.07 MB）

由 242 个 `.json` 与 1 个 `.zip` 组成，分别由 `offline/tools/build-runtime.js` 编入运行时 catalog，或由 `tools/assemble-offline-apk.py` 直接打包为 APK 资产：

| 数据类别 | 文件数 | 代表性核心文件与内容 |
| :--- | ---: | :--- |
| 历史日历、横幅与命名 | 8 | `activity-calendar-history.json`、`gacha-calendar-history.json`、`calendar-display-names.json`、`calendar-user-name-overrides.json`、`event-banner-history.json`、`login-stories.json`、`historical-event-login.json`、`activity-timeline.json` |
| 公告归档与文本本地化 | 5 | `announcements-history.bundle.json`（19.46 MB，3,591 条历史公告）、`announcements-localized.json`（74 条审阅中文正文）、`text-localization.json`（602 条横幅精确译文等） |
| 内置进度存档预设 | 2 | `bundled-progress.json`（`MagiaBundledPreset/v1`：`小叶 · 国服存档`）与 `bundled-progress.zip`（含 `off3_progress_a_0..5.json` 6 分片） |
| 扭蛋契约、概率与奖励依赖 | ~42 | `reconstructed-gacha-batch.json`（3.09 MB）、`history-completion-rewards.json`（4.17 MB）、`history-standard-reward-batch2.json`（3.34 MB）、`support-observed-subset.json`（3.08 MB）、`gacha-approx-rates.json`、`gacha-special-385.json`、`paid-attribute-gacha.json`、`announced-selectable-pickup.json` 等 |
| 各类活动全量复原数据 | ~115 | **日常塔**：`daily-tower-instances.json`（41.80 MB）等 16 份；**特训**：`event-training-periods.json`（31.86 MB）、`event-training-shops.json`（4.36 MB）等；**活动塔/百祸**：`event-tower-1035.json`、`event-tower-challenge-c1..c10.json`、`tower1003/1007/1036-*`；**分支/失落记录**、**歼灭战（2009–2024 及溯源）**、**团体战**、**魔女之夜**、**博物馆**、**Puella Historia**（5.75 MB）、**Scene0**、**奈叶联动（1063/1096）**、**MagiRepo** |
| 镜层与排名战 | 11 | `arena-ranking-original-opponents-1220.json`（10.80 MB）、`arena-opponents.json`、`arena-practice-opponents.json`、`arena-mission-1006.json`、`arena-free-rank.json`、`observed-rank-rows.json` 等 |
| 角色/主线/支线/Doppel 剧情与战斗参数 | ~34 | `indexed-character-episodes.json`（43.32 MB，全目录最大文件）、`doppel-trial-completion.json`（8.82 MB）、`main-ch6..10-hard-recovered.json`、`side-story.json`（4.64 MB）、`archived-friends.json`（3.05 MB）、`enemy-doppel-assets-exact.json`、`patrol-observed-rewards.json` 等 |
| 商店、记忆、称号、阵容与语音索引 | ~26 | `recovered-piece-master-fields.json`（3.54 MB，435 枚记忆缺字段恢复）、`activity-shops-restored.json`、`selectable-memoria*.json`、`roster-completion.json`、`win-voice-index.json`、`title-master-completion.json` 等 |

### 6.7 `offline/localization/` 审阅本地化与验收资源（120 个文件）

构建期合并进 `assets/magia/shared-localization/manifest.json`，由 `CNSharedLocalizationStore` 按 `acceptedBefore` 原子部署：
- **顶层 6 份核心补丁清单**：`extermination-2038.json`（5.73 MB，累计 18 个前端/jQuery 汉化运行时文件）、`event-training-cn.json`（特训 4 个原版中文前端）、`tower1036-mission-css.json`（隐藏多余按钮 CSS）、`engine-aliases.json`（原生 `engine_i18n.tsv` 战斗胜利台词补录）、`caption-resource54.json`（修正 54 版字幕译名如统一“纪里香”）、`home-bridge-localizer.json`（jQuery 桥接响应快速查表优化）。
- **5 个子目录**：
  - `accepted-images/`（86 文件）：39 张人工验收通过的中文 UI/横幅/魔女/歼灭图 + 45 张按 SHA-256 命名的原图留档 + 验收清单；
  - `calendar-names/`（3 文件）：中/日双语日历 UI 契约、9 常驻池考证标题及 935 KB 全部活动命名溯源；
  - `event-training-images/`（12 文件）：11 张特训活动官方中文图 + manifest；
  - `login-story-titles/`（11 文件）：登录剧情标题翻译、候选/原图与来源记录；
  - `recording-missing-eight/`（2 文件）：补全 8 处缺失录制的 `candidate-resources.zip` 与 manifest。

### 6.8 `offline/frontend-supplement/` 前端增补库（3,289 个文件）

以**仅追加（append-only，已有 APK 资源优先）**原则补齐原包缺失的活动、公告、卡池与 Puella Historia 前端资产：
- 顶层 2 份清单：`manifest.json`（索引 3,286 文件）与 `training-periods-manifest.json`（44 张特训期原版中文图）。
- `files/` 下共 3,287 文件：`.png` **3,243 张**（`event/` 1,371、`announcement_archive/` 1,091、`banner/` 302、`announce/` 284、`regularEvent/` 82、其余图标/卡池/道具图）、`.js` **23 个**（含 12 个 `puellaHistoria` 模块、`EventSelectionAtoms.js`、`EventAccomplishTop.js` 等）、`.html` **15 个**、`.css` **5 个**、`.json` **1 个**（`puellaHistoria/overview.json`）。

### 6.9 专项前端补丁、审核交付与 UI 策略（14 个目录逐一详析）

| 目录 | 文件数 | 解决的具体问题与接入方式 |
| :--- | ---: | :--- |
| `arena-ranking-frontend/` | 1 | `EventArenaRankingResult.js`：实现 1220 期原版镜层排名战结果页经完整字段校验的冷启动恢复，防结算报错或伪造升段。 |
| `frontend-patches/` | 2 | ① `login-story-transition/MyPage.js`：修复登录剧情跳过连播、双人/小丘比长字幕右溢、首页问候延迟防串台及缺失 `live2dIndex` 崩溃；② `material-search/SearchQuest.js`：修复离线素材反查关卡章节缓存。 |
| `gallery-unused-225/` | 2 | `CollectionDetailView.js` + `CharaCollectionDetail.html`：开放 **225 名角色**包内未使用语音（`_00_12`）与 **12 名角色**未实装觉醒语音（`_00_22`），并增加按面板真实左边界计算原生字幕框宽高的 `cnCollectionCaptionV1`。 |
| `group-formation/` | 1 | `DeckFormation.js`（58.2 KB）：源码托管的完整编队页，支持团体战继承 Charge/MP、歼灭战租借记忆、二部终战、魔女之夜、Scene0 与排名战全模式。 |
| `hyakka2-ui-supply/` | 5 | `paths.json` + 4 个角色列表/排序前端文件（`CardSortView.js`、`CharaList*`），按显式 `--hyakka2-list-parent-sha256` 可选开关仅在缺失时暴露给已安装路径。 |
| `memoria1491-display/` | 2 | `MemoriaEquipInfo.html` + `MemoriaPopup.html`：为 1491 号记忆结晶在装备预览与详情弹窗优先展示 `ordinaryDisplayText`。 |
| `patrol-frontend/` | 3 | `PatrolTop.js` / `PatrolResult.js` / `PatrolLumpResult.js`：植入 `CN_PATROL_COUNT_TERMINAL_V1` 视图局部计数器生命周期管理，修复离线巡逻单次/一键结算动画卡死或跨页泄漏。 |
| `quest-support-frontend/` | 1 | `SupportSelect.js`：离线文档下附加 `_offlineSupportQuestId` 向本地服务传递关卡 ID，并兼容 1008/1109 等特定活动助战预览。 |
| `section-clear-reward/` | 5 | `QuestUtil.js`、`ClearAnimationsView.js` 及 `Main/Sub/CharaQuest.html`：离线门控下安全处理可选章节无通关宝箱奖励码的空值渲染与防崩。 |
| `ui-native-delivery/` | 1 | `manifest.json` 源码片段精确合并：修复 `nativeCommand.js` / `CollectionTop.js` / `ShopTopView.js` 面板字幕避让（`cnPanelCaption159`）、`BossPageView.js` 缺攻略图时自动弹窗展示 Boss 参数、以及 `PieceArchiveView.js` 仅实例化可见标签页以缓解记忆保管库卡顿。 |
| `reviewed-delivery/` | 9 | 终审汇总交付（`manifest.json` + payloads）：包含 363 处字幕/译文修订、`ajaxControl.js` 图鉴入口 429/5xx 白屏恢复，以及 5 个原生记忆/觉醒/多人群体战 `.ExportJson`/图集文件。 |
| `original-ui-policy/` | 10 | 执行 `original-ui-no-redraw-v1` 策略：将 9 张结算/通关/巡逻装饰字样 PNG 严格还原为日服归档原图字节，并在 Pack18 切分后强制留存 APK 兜底。 |
| `diary-banners/` | 2 | `banner_{0008,0137}_m.png`：两张官方国服原版日记横幅，由 `CNOfflineFiles.java` 在读取期按日服图哈希实时透传替换，不覆写磁盘。 |
| `home-costume-captions/` | 2 | `apply.py` + `source.json`：独立资源预处理工具，通过 JSON 词法跨度定位与 `controlSHA` 校验，为 40 个换装 Live2D 共 **254 条**已有真实日配录音的通用语音无损回填中文 `textHome` 字幕。 |

### 6.10 专项原生资源修复与缺件补全包（10 个目录逐一详析）

均接入 `assemble-offline-apk.py` 并在 Android 端由对应 `CN*` 修复类以“精确 preimage 校验 + 原子事务（未知文件保留）”方式部署：

| 目录 | 文件数 | 修复目标与技术策略 |
| :--- | ---: | :--- |
| `atlas-repair/` | 4 | 成对修复角色 `301200`（美游）小人动画图集 `mini_301200_r0.{png,plist}`（66 帧），解决日服 plist 与国服 png 混装碎图。 |
| `card10052/` | 1 | `manifest.json` 锚定留存归档，精准将 `card_10052_c.png` 替换为官方国服原立绘。 |
| `font-char-repair/` | 3 | 向原生输入/渲染字表 `font_char.txt`（7,037 → 7,047 字）精准补入 10 个缺失常用汉字：`剧、队、动、协、圆、对、战、线、编、镜`。 |
| `matsuri-motion0/` | 2 | 解决角色 `403200`（茉莉）0 号动作原名带多余下划线导致索引失败问题：保留原文件、纯 APK 渠道补充标准名副本 `motion_000.motion3.json` 并更新 `model.model3.json`。 |
| `nanoha-native/` | 1 | `manifest.json` 索引奈叶联动菲特（405200）与疾风（405300）14 个原生战斗资源（替换空白图、补齐小人骨架与行动盘图标，构建期解压 `.ExportJson.gz`）。 |
| `native-menu/` | 2 | `qb_auto_settings0.{plist,png}`：校验 carrier 原哈希后直接成对覆写 APK 内战斗自动设置中文图集。 |
| `native-oneshot-faces/` | 15 | 精准修正 7 个单句剧情 `oneShot/*.json` 中表情名漏前导零问题（`mtn_ex_0/1` → `mtn_ex_000/001`），附改前改后对照文件。 |
| `prologue-repair/` | 6 | ① 修正国服历史序章第 3 话 `prologueBattle3.json` 中 6 个敌人 `hpStart` 错填为 `0` 的缺陷（恢复为 `10000`/`150000`）；② 精准还原序章结尾错图 `scenario/img/logo.png`。 |
| `recovered-resources/` | 203 | `missing-only` 缺件补全包（202 文件 + manifest）：含 163 个原生资源（关卡/活动背景特效、72 个小人动画、10 个 Puella Historia 动画、12 个活动剧情 JSON）与 39 个 Web 图标/按钮/门票图。 |
| `spfx-repair/` | 3 | 保留在 APK 内的 `mini_610200_l_ef00.{mobile.vfxt,vfxb}` 成对 SPFX 特效修复，消除 610200 渲染崩溃。 |

### 6.11 `offline/tests/` 自动化测试套件（96 个文件）

由 `offline/tools/test.js` 统一调度：
- **可移植宿主机单测（43 套，默认 `npm test`）**：无需外部大 catalog，覆盖通用构建、MCATBIN1 读取、战斗/BP 外观、Rank 表审计恢复、抽卡概率与保底、商店/命运瓶、日常塔/活动塔掉落、主线 12 章与支线、Scene0、巡逻幂等、账户真实签到与 169 批玩家反馈回归。
- **注册集成测试（14 套，`tests/integration-suites.json`）**：针对外部全量 catalog 与 `MCATBIN1` 基线执行重量级回归（按套件配置 1.5–8 GiB 堆内存，强制输出至源码树外新目录），覆盖胜利语音、跨模式抽卡、历史商店、435 枚记忆结晶恢复、日常塔真实目录、服装剧情等。
- **独立集成脚本（12 套 `*.integration.js`）+ 顶层辅助/C++ 单测（6 个，含直接验证 `BattleCardArt.h` 的 `battle-card-art-native-m372.cpp`）+ 测试夹具（`tests/fixtures/` 21 个）**。

### 6.12 `offline/third_party/` 第三方依赖与字体改造记录（12 个文件）

- **`fonts/`（8 文件）**：记录 1.0.194 客户端字体替换策略（`TTDaYuanGB3` → `ChillRoundF Bold 3.200` 补字版；`TTZhiHeiGB3-W4`/`mbm_20160902` → `MiSans Semibold 4.009` 补字版，零改动原度量、不盗用腾祥轮廓），含机器校验清单 `font194-manifest.json` 及 SIL OFL 1.1 / Apache-2.0 / 自绘音乐符号声明。
- **`rhino/`（4 文件）**：`upstream.json` 钉死 Maven Central `rhino-1.7.15.jar` 及源码 SHA-256，附 MPL-2.0 与 V8/debugger 版权声明。

### 6.13 `offline/tools/` 运行时构建、目录编码与归档提取工具链（322 个文件）

由 **302 个 `.js`** + **3 个顶层 `.py`** + **8 个 `.json`** + **`archive-master/` 子目录（9 文件）** 构成：
- **核心运行时构建与目录编码器（7 个 `.js`）**：
  - `build-runtime.js`（37.3 KB）：总构建编排器，按 `modules.json` 打包/压缩 `service.js`/`runtime.js`/`start.js`（带 `vm.Script` 语法校验），按严格依赖顺序挂载全部数据生产者并运行 `calendar-capabilities.js` 推导可玩能力，输出 `build-manifest.json`。
  - `pack-catalog.js`（形状+记录去重 JSON 压缩）、`compact-catalog.js`（编码为 ≤64MiB 的后序二进制 DAG **`MCATBIN1`**，大对象附排序键索引供 Android 端 $O(\log N)$ 懒查）、`read-compact-catalog.js`（独立只读验证解码器）、`stream-catalog.js`（逐行流式格式 `MAGIA-CATALOG-STREAM-1`）、`bundled-preset-assets.js`（内置进度预设打包）、`test.js`（测试运行器）。
- **审计与一致性校验工具（5 个 `.js`）**：`audit-continuation-scope.js`、`audit-frontend-contracts.js`、`audit-rank-table.js`、`audit-selection-bindings.js`、`verify-side-story-projection.js`。
- **领域主数据生产者（~290 个 `*-catalog.js` 及专项补完脚本 + 8 份战斗配置 `.json` + 3 个顶层 `.py`）**：将 `offline/data/` 中各期活动（如 `anniv1142-*`、`newyear1082-*`、`rerun1117-*`、`tower1003/1007/1036-*`、`extermination-2009..2024-*`）、卡池、商店、主线高难、剧情、角色语音与记忆主数据无冲突地合入最终 catalog；顶层 3 个 Python 脚本为 `build-character-replays.py`、`build-progress-preset.py`、`build-win-voice-index.py`。
- **`offline/tools/archive-master/`（9 文件，纯 Python 3.10+ 标准库）**：有界历史抓包归档主数据提取管线（`indexed-master-batch.py` 单次限 20 条/256 MiB 防全扫、`query-indexed-masters.py` 外键关联、`analyze-supplement.py` 基线比对、`close-piece-dependencies.py` 记忆依赖闭合、`emit-reviewed-pieces.py` 冻结审阅集输出、`projection.py` 投影辅助、`test-index-tool.py` 自测），严禁导出任何账号归属/会话/库存隐私信息。

---

## 7. `native-resource-supplement/` 目录：原生资源缺口补充包

`native-resource-supplement/` 包含 **331 个文件**（2 份清单 + `files/resource/` 下 329 个资源文件，总计 **52.12 MB**），存放源码托管的原生资源缺口补充包。在构建期由 `tools/offline_recovered_resources.py` 按 `missing-only` 策略合并到 APK 的 `assets/magia/offline/recovered-resources/`（路径前加 `madomagi/`），并逐文件校验字节大小与 SHA-256。

### 7.1 清单文件（2 个）

- **`manifest.json`**（148.7 KB，`format: native-resource-supplement/v1`）：完整索引 `files/` 下全部 **329 个**文件（零遗漏、零多余），逐条登记 `path`、`bytes`、`sha256`、`sourceSha256`、`sourceLocale`、`operation`、`cnAssetIndexMD5` 等溯源字段。按来源/处理方式分布：
  - 日服 `.ExportJson.gz` 直接解压原件：94 条；解压并剥除末尾 NUL 字节：55 条；仅 gzip 解码：3 条；原样拷贝 plist/PNG：2 条；
  - 国服原版/复刻剧情 JSON 原样拷贝（零字段/编码修改）：169 条（`scenario_5` 167 条 + `oneShot` 2 条）；
  - **项目自制/重建选关适配脚本（6 条，均在 `oneShot/`）**：情人节 2nd 与目标模式选关适配（`505099.json`、`510898.json`），以及活动 1003 初始选关站姿重建（`19010030.json`、`19010031.json`、`190100315.json`、`190100316.json`，在 `offline_recovered_resources.py` 中硬编码 SHA-256 校验）。
- **`training-periods-manifest.json`**（13.3 KB）：包含 27 条特训期次相关角色/敌人 SD 动画骨架（`mini/anime_v2/*.ExportJson`），是 `manifest.json` 的严格零差异子集。

### 7.2 `files/resource/` 目录层级与资产构成（329 文件）

```text
native-resource-supplement/files/resource/
├── image_native/                                  (154 文件)
│   ├── bg/quest/                                  (5 个关卡背景特效 .ExportJson)
│   ├── bg/web/                                    (65 .ExportJson + 1 .plist + 1 .png = 67 文件)
│   ├── mini/anime_v2/                             (72 个角色/魔女 SD 动画骨架 .ExportJson，含 27 个特训期条目)
│   └── scene/puellaHistoria/anime/                (10 个魔法少女史镜面/灵魂容器动画 .ExportJson)
└── scenario/json/                                 (175 文件)
    ├── adv/scenario_5/                            (167 个活动剧情 ADV 脚本 .json)
    └── oneShot/                                   (8 个单句选关脚本 .json：2 原版 + 2 自制适配 + 4 初始站姿重建)
```

---

## 8. `third-party/` 目录：第三方开源许可归档与 GPL 对应源码

`third-party/` 包含 **5 个文件**（**32.36 MB**），在构建期由 `tools/package_license_notices.py` 执行交叉 SHA-256 校验，提取上游原版许可打入 APK `assets/magia/offline/licenses/`，确保严格履行 BSD 与 GPLv3 §6 对应源码交付义务。

### 8.1 `third-party/licenses/`（3 文件，libarchive 3.7.4 版权全集）
- **`libarchive-COPYING.txt`**（3.1 KB）：libarchive v3.7.4 上游根 `COPYING` 原文（主体 BSD-2-Clause，含少量 BSD-3-Clause、公有领域与 CC0/OpenSSL/Apache-2.0 三重许可文件说明）。
- **`libarchive-source-notices.txt`**（240.2 KB）：汇总保存全部 **172 个**上游 `libarchive/*.{c,h}` 及 `mtree.5` 文件的头部版权注释原文。
- **`libarchive-source-notices.json`**（53.8 KB，`schema: magireco.libarchive-source-notices.v1`）：机器可验证的 172 文件逐项哈希与字节清单。

### 8.2 `third-party/source/`（2 文件，aria2 1.37.0 对应源码）
- **`aria2-source-manifest.json`**（3.1 KB，`kind: ACTUAL_REBUILT_ARIA2_SOURCE`）：绑定 Android NDK r25c、全部 22 个构建输入文件哈希及 4 份产出 `libaria2c_{ossl,gnutls}.so` 的精确 SHA-256。
- **`aria2-corresponding-source.tar.gz`**（32.08 MB）：包含 9 个上游源码压缩包（`aria2 1.37.0`、`openssl 1.1.1w`、`gnutls 3.8.3`、`sqlite 3.44.2`、`libxml2 2.9.14`、`nettle 3.9.1`、`gmp 6.3.0`、`zlib 1.3.1`、`libssh2 1.11.0`）、7 个项目构建脚本/JNI/arm 兼容桩与 `0001-console-android-log-sink.patch` 补丁、以及 7 份顶层校验与许可文档。

---

## 9. `tools/` 目录：端到端构建、DEX 字节码手术、策展与测试工具链

`tools/` 包含 **163 个文件**（顶层脚本/测试/配方 + 5 个子目录 `java/`、`android-tests/`、`fixtures/`、`resource_inputs/`、`teststubs/`），是整个项目的编译、DEX 字节码修补、APK 装配、资源分层分包、线上兼容补丁、剧情字幕策展与回归验证中枢。

### 9.1 核心构建、编译、APK 装配与合规治理脚本

| 脚本 / 文件 | 核心职责 |
| :--- | :--- |
| `inject-endpoints.py` | 唯一端点注入入口：写入 `CNEndpoints.java` 并生成 `CNEndpointInjectionGuard.java`；对规范前缀 `https://assets.<ROOT_DOMAIN>/` 做 SHA-256 钉死校验，防止域名写错导致老设备 15 个完成标记失效重下数 GB；拒绝退役 CDN 域名。 |
| `compile-patch.py` | 验证端点与 Rhino 哈希 →（可选调 `CompileOfflineService.java` 将 `service.js` AOT 预编译为 Rhino 字节码）→ `javac -source 8 -target 8` 编译全部补丁类 → `check-d8-pitfalls.py` 静态扫描 → 拆分为 `program-ui.jar`、`program-other.jar` 与裁剪掉桌面 Swing 的 `rhino-interpreter.jar` → D8 生成 `dexui/classes.dex` 与 `dexother/classes.dex`（严禁 DEX 溢出）并输出 `compile-manifest.json`。 |
| `check-d8-pitfalls.py` | 针对 build-tools 34.0.0 / R8 8.2.2-dev 内部 NPE 陷阱的字节码扫描：拦截含 `this$0` 合成字段的非静态内部/局部类，及含泛型参数 `implements Comparator<T>` 的类。 |
| `build-offline-native.py` | 从原引擎 APK 提取双 ABI `libmadomagi_native.so` 验哈希、`llvm-readelf` 核验目标导出符号，调用 NDK `clang++` 编译 16KB 对齐的 `libMagiaOffline.so` 并验证仅依赖 `{libc,libm,libdl,liblog}` 及 8 个 JNI 符号。 |
| `bind-offline-entries.py` | 校验 `dexlib2-2.5.2.jar` 与 `guava` 哈希，执行 `OfflineEntryPatch.java` 精确改写 15 方法 / 16 调用点并执行 `check-disjoint` / `check-complete` / `check-download-ui-contract` 三道校验。 |
| `patch-camera-failure.py` | 调用 `CameraFailurePatch.java` 精确修补原游戏 `classes.dex` 中 31 个相机方法并验证 `classes3.dex` 辅助类绑定。 |
| `package-java-resources.py` | 将 Rhino `.properties` 与许可证注入未签名 APK，校验零重复项、无既有签名且原条目逐字节不变。 |
| `assemble-offline-apk.py` | **端到端 APK 装配总控（1,390 行）**：串起输入锁死、三 DEX 合成、数十个前端/原生/日历模块合并、Pack17/18 外置切分、所有权门禁、16KB zipalign 及全量回读审计（见 9.7 节流水线）。 |
| `client_version.py` | 以 `MagiaLegacy.cpp` 的 `CLIENT_VERSION` 为唯一公网版本源，校验 `CNClientChannel`、检测双 ABI `.so` 混淆版本串与 `update-history.json`。 |
| `current_release_profile.py` | 校验构建契约（`magia.local-assembly-contract/v1`）并生成打入 APK 的 `release-profile.json` 与 `current-resource-binding.json`。 |
| `apk_fixed_resources.py` | 为 1.6.7+ 生产 APK 校验并嵌入固定资源对描述符 `fixed-resource-pair-v1.json`。 |
| `resource_owner_build_gate.py` | 最终打包门禁：同时读取最终 APK 的 `shared-localization/manifest.json` 与最终 `cn_offline_delta.zip`（Pack18），严厉拦截“同路径写删冲突”或“双写者最终字节分歧”。 |
| `package_license_notices.py` | 收集并交叉核验全部开源许可及 `aria2-corresponding-source.tar.gz` 内 9 个上游 tar 包的嵌套 LICENSE，打包并在出包后反向复验。 |
| `sync_mobile_editor.py` | 校验/同步 `offline/save-editor-src/magiasave/*.py` 与 `offline/save-editor/core.zip` 字节一致。 |
| `patch-protection.pro` / `test-protected-patch.py` | 声明已废弃 R8 混淆；执行明文补丁产物审查并在两套类路径下运行 13 个宿主 Java 回归测试。 |
| `run-host-update-tests.py` | 编译并运行 8 个核心热更/签名/修复事务宿主测试，输出 `HOST-TEST-RESULTS.json`。 |
| `build_167_resource_inputs.py` / `upgrade_pack18.py` | 基于父包投影构建本地 QA 资源包；在原样拷贝 payload 下仅升级 Pack18 manifest 的 preimage 祖先锚定。 |
| `analyze_magia_incidents.py` | 客户端导出日志离线分析器：去重解析 `OFFLINE_PHASE`、路由耗时中位数/最大值、资源失败与修复标记，脱敏不采敏感字段。 |

### 9.2 `tools/java/` 构建期 Java 工具（全部 5 个）

1. **`CompileOfflineService.java`**：用 Rhino `Parser` 校验离线 JS 顶层全为 UMD 调用，按 48,000 字符边界切块避开 JVM 64 KiB 方法上限，经 `ClassCompiler` 编译为 `ServicePart0..N.class` 并手写字节码入口类 `io.kamihama.magianative.compiledcore.Service`。
2. **`OfflineDexTool.java`**（dexlib2）：提供 5 种模式——`merge`（精确替换类家族并逐类规范化校验非目标类零改动）、`inventory`（多 DEX 查重与公开 API 无回归核验）、`config`（提取 `CNEndpoints` 静态常量）、`inspect`、`check-patch-surface`。
3. **`OfflineEntryPatch.java`**（dexlib2，400 行）：精确完成 14 条核心入口边（5 处游戏侧调用点 + 9 处下载器/代理/UI 重定向并保留 `offlineOriginal*` 原体）、`WebViewHelper$8.run` 两处空指针守卫（`lifecycle`），以及 `WebViewHelper$1/$2` 注入 4 个所有权令牌字段防异步误杀新 WebView（`reload-only`）。
4. **`CameraFailurePatch.java`**（dexlib2）：精确修补 `jp.f4samurai.camera.*` 下 31 个相机方法委派至 `CNCameraFailureGuard`（并在 `captureStillPicture` 插入 `JPEG_THUMBNAIL_SIZE = (0,0)` 修复特定机型拍照崩溃），回读校验其余类字节零变化。
5. **`VerifyPairedResource.java`**：装配期直接调用本次编译出的真实客户端类 `CNSignedResourceUpdate` 执行签名验真，避免 Python 重复实现密码学验签逻辑。

### 9.3 全部 `offline_*.py` 离线构建与资源脚本（51 个）

- **Manifest、分层分包与明文重建（6 个）**：`offline_manifest.py`（二进制 AXML 直接改写 `versionCode`、切换 `CNApplication` 并注入 `:cnaria2worker` 的 `CNAria2WorkerProvider`）、`offline_pack17.py`（冻结第四层 Pack17 切分与校验）、`offline_pack18.py`（累计增量层 Pack18 生成与 preimage 校验）、`offline_rebuild.py`（拒绝旧 MGP 加密信封与明文自签校验）、`offline_apk_banner_fallbacks.py`、`offline_bundled_progress.py`。
- **活动日历、卡池调度与模拟构建（15 个）**：`offline_calendar.py`（44 KB 日历总合并引擎）、`offline_calendar_names.py`、`offline_calendar_support.py`、`offline_daily_calendar_binding.py`、`offline_extermination_calendar_binding.py`、`offline_training_periods_calendar.py`、`offline_march_opening.py`、`offline_gacha_approx.py`、`offline_gacha_family.py`、`offline_gacha_special.py`、`offline_support_observed.py`、`offline_finite_box.py`、`offline_simulated_gacha.py`、`offline_arena_mission.py`、`offline_local_ranking.py`。
- **前端增补、本地化与审核交付（13 个）**：`offline_frontend.py`、`offline_localization.py`、`offline_accepted_images.py`、`offline_login_images.py`、`offline_training_resources.py`、`offline_training_periods_resources.py`、`offline_caption_resource54.py`、`offline_recording_missing.py`、`offline_home_bridge.py`、`offline_reviewed_delivery.py`、`offline_ui_native_delivery.py`、`offline_accomplish1027.py`、`offline_material_search.py`。
- **原生资产、图集、字库与特效定向修复（11 个）**：`offline_native.py`、`offline_engine_aliases.py`、`offline_recovered_resources.py`、`offline_atlas_repair.py`、`offline_evolution_repair.py`、`offline_nanoha_native.py`、`offline_card10052.py`、`offline_prologue_repair.py`、`offline_font_char_repair.py`、`offline_spfx_repair.py`、`offline_matsuri_motion.py`。
- **特定页面展示、结算路由与一次性人脸修复（6 个）**：`offline_native_oneshot_faces.py`、`offline_memoria1491_display.py`、`offline_section_clear_reward.py`、`offline_quest_recovery.py`、`offline_walpurgis_result.py`、`offline_witch_result.py`。

### 9.4 全部 `online_*.py` 在线模式兼容性脚本（7 个）

均在 Pack17/18 切分之后运行，按严格源哈希前置校验双写 APK 兜底与 `shared-localization`，绝不篡改在线服务端 API 或经济逻辑：
1. `online_frontend_compatibility.py`：修复 `EventTrainingTop.js` 空指针、`base.js` 弹窗出错不隐藏 `#baseContainer` 与重载恢复键锁、`ajaxControl.js` 补 `setWebView()`。
2. `online_alina_compatibility.py`：修复阿莉娜箱子页弹窗事件重复绑定/卸载错位与确认弹窗防连点重入。
3. `online_witch_return.py`：放宽在线 WITCH 战斗胜利后返回路由判定条件。
4. `online_training_isolation.py`：隔离离线特训 UI 定制，保持在线特训原样。
5. `online_training_tab_visual.py`：纯视觉修复本地化特训 JS 消费拉取到的标签页 CSS。
6. `online_walpurgis_context.py`：在 `EventWalpurgis/Utility.js` 与 `DeckFormationUtil.js` 建立一次性开战绑定上下文，解决在线魔女之夜战后路由丢失。
7. `online_js_first_error.py`（显式 opt-in）：向 `base.js` 注入 `v3` 无敏感信息的首错位置诊断记录器。

### 9.5 剧情/字幕/语音/UI 策展流水线（40 个文件）

通过“不可变父包 + 哈希钉死 JSON 配方 → 精确字节替换 + AST 等价/改后哈希核验”方式生产 `cn_js_delta_v2.zip` 或前端覆盖：
- **`ordinary_*.py` + `ordinary_*.json`（14 脚本 + 15 配方 = 29 文件）**：覆盖主线 7–12 章、情感战、灯花/音梦/森林/小丘比/玩家名、旁白着色标签、字幕顺序、语音重现、146 KB 服装剧情 `textHome` 精准偏移插入，以及外部 Reader 原生交接与窄幅校订。
- **载体与独立 UI 策展（11 文件）**：`close166_story_carrier.py` + `close166_story_recipe.json`（二部 54 篇剧情载体生成器，其 `emit()` 直接原样透传未变 ZIP 原始压缩块被多脚本复用）、`build_voiced_story_feedback.py` + `voiced_story_feedback.json`、`collect_voiced_costume_overrides.py`、`collect_attribute_shop_icons.py`（注入 8 张日服归档属性商店礼包原图）、`gallery_unused_voice.py`（两阶段投递图鉴/编队/记忆 1491）、`hyakka2_character_list_supply.py`、`official_ui_policy.py`、`patrol_timer_layout.py`（全局菜单巡逻倒计时等宽单行布局）以及 **`memoria-image-window.js`**（供 `CNOfflineMemoriaImages` 嵌入的 ES5 视口虚拟化加载脚本，每批最多 8 张按需加载并即时释放离屏 base64 缩略图，解决旧 WebView OOM）。

### 9.6 测试套件、夹具、资源输入与平台桩

- **宿主 Java 回归测试（15 个 `*Test.java`）**：覆盖热更新事务（`HotUpdateTxTest`）、APK 签名与下载（`SignedClientUpdateTest`、`ApkUpdateDownloadTest`、`ManualClientUpdateTest`、`OptionalClientUpdateTest`）、资源验签与修复（`SignedResourceUpdateTest`、`ResourceRepairStateTest`、`MultiSourceUpdateTest`）、本地存储/ZIP 规划/归档事务/多用户路径/离线导入/上游状态与日志追踪（`LocalStoreTest`、`ZipPlanTest`、`ArchiveInstallTxTest`、`PathsTest`、`OfflineImportTest`、`UpstreamStatusTest`、`OfflineTraceTest`）。
- **Python 与 Node.js 沙盒测试（6 个）**：`test_analyze_magia_incidents.py`、`test_memoria_ui_delivery.py`、`test_quest_recovery_delivery.py`、`test_upgrade_pack18_ancestry.py`、`test_witch_result.py` + `verify_witch_result.cjs`（在 `node:vm` 中直接运行保留 AMD 代码实证 WITCH 修复）。
- **4 个辅助子目录**：
  - `tools/android-tests/`：`DownloadTouchFrameTest.java`（6 场景真机触摸事件 Instrumentation 测试）；
  - `tools/fixtures/`：`online-witch/` 与 `quest-result-base/` 原版前端测试夹具与溯源；
  - `tools/resource_inputs/attribute_shop_icons/`：8 张日服归档属性礼包原图 PNG 与 GitLab commit 溯源 `source.json`；
  - `tools/teststubs/android/system/Os.java`：10 行 JVM 宿主机 `Os.rename` 桩（严禁进 APK）。

### 9.7 端到端构建与 APK 装配完整流水线

```mermaid
flowchart LR
    S1["1. 端点注入<br/>inject-endpoints.py"] --> S2["2. Java/Rhino/D8 编译<br/>compile-patch.py<br/>+ check-d8-pitfalls.py"]
    S2 --> S3["3. 宿主机回归测试<br/>test-protected-patch.py (13)<br/>run-host-update-tests.py (8)"]
    S4["4. 原生库双 ABI 编译<br/>CMake (libMagiaLegacy.so)<br/>build-offline-native.py (libMagiaOffline.so)"] --> S5
    S3 --> S5["5. 三 DEX 合成与字节码手术<br/>OfflineDexTool + OfflineEntryPatch<br/>+ CameraFailurePatch + reload-only"]
    S5 --> S6["6. 资产/前端/日历/本地化/原生修复装配<br/>assemble-offline-apk.py<br/>+ offline_manifest.py + license notices"]
    S6 --> S7["7. Pack17/Pack18 外置切分<br/>+ 在线兼容补丁叠加<br/>+ fixed-resource-pair / VerifyPairedResource"]
    S7 --> S8["8. 打包、所有权门禁与 16KB 对齐<br/>package-java-resources.py<br/>+ resource_owner_build_gate.py<br/>+ zipalign -P 16 & 全量回读审计"]
```

最终产出状态为 `UNSIGNED_ALIGNED_CANDIDATE_SIGNATURE_PENDING` 的未签名 16KB 对齐候选 APK 与完整 `assembly-manifest.json`，再移交独立外部签名链路完成签名发布。

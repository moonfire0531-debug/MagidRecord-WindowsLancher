# MAGIA-Windows（路线一：纯原生桌面重制版）架构设计文档

> **项目定位**：基于原 Android 离线客户端工程（最新上游参考基线 `E:\Users\moonfire\OtherProjects\MAGIA_android_1.8.2`，原对齐基线 `MAGIA_android_1.7.7`）的跨平台离线服务端、主数据、Web 前端与存档编辑器，在当前目录（`E:\Users\moonfire\OtherProjects\MAGIA-1.7.4`）从零构建**彻底脱离 Android 模拟器**的 **Windows 原生桌面版《魔法纪录》离线客户端**。  
> **参考基线**：ProgettoMagius-1 / MAGIA `1.8.2`（`b1713001080`，已纳入 `1.7.4 → 1.7.7 → 1.8.2` 全量业务、中间件与工具增量设计；上游 Android 客户端完整分析见 [docs/上游Android客户端架构分析.md](./docs/上游Android客户端架构分析.md)）。  
> **文档性质**：工程级总体架构、模块接口契约、资产与合规边界、核心替代引擎设计及分期里程碑蓝图。

---

## 目录

1. [设计目标、核心原则与边界约束](#1-设计目标核心原则与边界约束)
2. [技术栈选型与总体分层架构](#2-技术栈选型与总体分层架构)
3. [新仓库目录结构规划](#3-新仓库目录结构规划)
4. [核心子系统详细设计](#4-核心子系统详细设计)
   - [4.1 虚拟资产文件系统（VFS）与 Java 内存补丁迁移](#41-虚拟资产文件系统vfs与-java-内存补丁迁移)
   - [4.2 离线服务引擎与多槽位存档库](#42-离线服务引擎与多槽位存档库)
   - [4.3 `game:` 原生指令总线与双向回调协议](#43-game-原生指令总线与双向回调协议)
   - [4.4 CRIWARE 媒体子系统（音频与视频）](#44-criware-媒体子系统音频与视频)
   - [4.5 舞台渲染层、Live2D 与中文排版引擎](#45-舞台渲染层live2d-与中文排版引擎)
   - [4.6 ADV 剧情播放器](#46-adv-剧情播放器)
   - [4.7 回合制战斗引擎（`Qb*` 替代架构）](#47-回合制战斗引擎qb-替代架构)
   - [4.8 其他高频原生子场景替代方案](#48-其他高频原生子场景替代方案)
   - [4.9 内容拓展包体系（活服式活动与角色持续更新）](#49-内容拓展包体系活服式活动与角色持续更新)
   - [4.10 资源下载、验签与更新子系统（面向用户分发）](#410-资源下载验签与更新子系统面向用户分发)
5. [分期里程碑路线图（M0–M5）与验收标准](#5-分期里程碑路线图m0m5与验收标准)
6. [逆向参考策略、风险矩阵与首周开工清单](#6-逆向参考策略风险矩阵与首周开工清单)

---

## 1. 设计目标、核心原则与边界约束

### 1.1 核心目标

1. **零模拟器原生运行**：直接在 Windows 10/11 上运行桌面应用，彻底摆脱 Android 模拟器 / ARM 转译层、Mozilla Rhino 1.7.15 的 ES5/内存瓶颈及 Pyodide WASM 的数百 MB 内存开销。
2. **100% 复用既有离线业务资产**：原样复用 `offline/src/`（`1.8.2` 共 84 个核心业务模块，跑在 Node.js V8 上）、`MCATBIN1` 主数据、`offline/data/`、`offline/overlay/` 历史日历、`offline/save-editor-src/` 原生 Python 存档编辑器、`offline/story-studio/` 映写台剧情编辑器与原版 Backbone/RequireJS 游戏前端。
3. **100% 存档双向互通**：Windows 端多槽位存档库完整兼容 Android 版的 `MagiaOfflineSlotArchive/v1` ZIP 容器与 `off3_*` 分片协议，Android 玩家导出的存档可直接导入 Windows 游玩，反之亦然。
4. **渐进式可玩（每阶段皆可交付）**：不试图一步到位复刻 `SPFXCore`（6,093 符号）全部粒子特效，而是严格以 `game:` 指令协议与 `battle.js ↔ settlement.js` 契约为界，按 **非战斗全闭环 → 音视频与 Live2D → ADV 剧情 → 战斗核心与战术舞台 → SD 动画与演出升级** 逐期交付。
5. **活态内容拓展（DLC / Mod 热插拔）**：面向社区持续创作“新活动 + 新角色 + 新卡池 + 新剧情”的定期更新形态，在架构层原生预留**内容拓展包（Expansion Pack）**管线，实现零重编译导入，并与原版纯净槽位彻底隔离。

### 1.2 版权与仓库边界铁律

依据原项目 `LICENSE`（GPL-3.0）、`LICENSE.additional-terms` 与 `THIRD-PARTY-NOTICES.md`，本开发仓从第一天起执行**代码与闭源游戏资产严格物理隔离**：

| 区域 | 是否入 Git | 存放内容与许可属性 |
| :--- | :---: | :--- |
| **本仓库源码目录** (`apps/`, `packages/`, `tools/`) | 是 | Windows 桌面壳、VFS 与中间件、指令总线、媒体/Live2D/ADV/战斗替代引擎、迁移的 `offline/src/` 与 `save-editor-src/`（均遵循 GPL-3.0 及上游开源协议） |
| **外部运行资产目录** (`runtime-assets/`) | **否（`.gitignore`）** | 从 `MAGIA_android_1.7.7` APK 与外部 13 基础大包 / Pack17 / Pack18 导入的原版闭源游戏前端基准文件、`catalog.json`、立绘、Live2D 模型、CRIWARE 音视频、剧情 JSON、字体与原版引擎 `.so`（供逆向分析） |
| **用户运行数据目录** (`user-data/`) | **否（`.gitignore`）** | 玩家多槽位存档、配置偏好、按需音频/视频解码缓存、运行日志 |

### 1.3 明确抛弃的 Android 专有层

以下来自 `MAGIA_android_1.7.7` 的模块**完全不移植**，避免背负历史技术债：
- `magia-native/`（ShadowHook、`libMagiaLegacy.so`、`libarchive.so` JNI）与 `offline/native/`（`libMagiaOffline.so`）；
- `patch/` 中的 Android 专属底层设施：`aria2c` 独立工作进程与双 TLS 原生库 JNI（`libaria2c_{ossl,gnutls}.so`）、Android 1.6.3–1.7.7 历史跨代预像溯源账本（`CN166`~`CN177Origin`、`prior-installed/`、`return-*`）、未启用的后量子双签 Android 安装候选（`CNOrdinaryUpdateV2` / `CNOrdinaryKeyGrant` / `CNOrdinarySessionAndroid` 等）、Android 同目录热更媒体前像账本（`CNMediaPreimage`）、Camera2 故障守护、`CNRestart` 跳板与免 Root 悬浮调试窗；
- `tools/java/`（dexlib2 / D8 字节码手术与 Rhino AOT 编译器）；
- `offline/save-editor/runtime/` 中的 Pyodide WASM 运行时（Windows 直接用 `uv` 托管的原生 Python 运行 `save-editor-src`）。

> **明确保留并面向 Windows 重构的分发能力**：由于项目后续将分发给普通玩家（不可能在主程序安装包内直接打入十余 GB 的游戏大包），原 Android 端**多源镜像竞速、分块断点续传、SHA-256 与签名验真、本地资源导入及更新检查**的业务能力将**完整保留**，并借助 Node.js 原生 HTTP/2 + `node:crypto` + ZIP 虚拟挂载重构为极简的 `packages/resource-downloader/`（详见 [4.10 节](#410-资源下载验签与更新子系统面向用户分发)）。

---

## 2. 技术栈选型与总体分层架构

### 2.1 桌面宿主选型：为什么首选 Electron 而非 Tauri

| 评估维度 | Electron（**推荐首选**） | Tauri（WebView2 + Rust） |
| :--- | :--- | :--- |
| **直接运行 `offline/src/`（83 个 Node/ES5 模块）** | **原生零胶水**：主进程自带同构 Node.js V8，直接 `require` 83 模块与 `read-compact-catalog.js` | 需外挂 Node.js sidecar 进程或内嵌 JS 引擎，多一层进程管理与序列化开销 |
| **原版 2017 前端 WebKit CSS/JS 兼容性** | **版本完全锁死**：自带固定 Chromium，`-webkit-` 渐变/动画/滚动行为跨机 100% 一致 | 依赖用户系统安装的 Edge WebView2 版本，存在环境差异 |
| **`CNOfflineHost.dispatch` 同步桥语义** | `preload.js` 可通过 `ipcRenderer.sendSync` 直接提供**真同步调用**，与 Android `@JavascriptInterface` 语义完全一致 | 异步 IPC 为主，模拟同步接口必须退回同步 XHR |
| **自定义协议与透明双层合成** | `protocol.handle` 原生拦截自定义域/本地回环，双层 Canvas + 透明 Game Frame 成熟可控 | Windows WebView2 自定义协议和透明叠加坑较多 |
| **开发效率与生态** | TypeScript 统一全栈（主进程 + 舞台引擎 + 战斗内核 + 渲染层），可与 `offline/tests/` 共享测试运行器 | Rust + TS 双语言割裂，战斗逻辑联调成本高 |

**核心技术栈锁定**：
- **桌面框架**：Electron（TypeScript + Node.js LTS）
- **2D / Live2D / 舞台渲染**：PixiJS v8（WebGL2 后端）+ Live2D Cubism Web SDK（兼容 Cubism 2 与 Cubism 4）
- **战斗与剧情内核**：纯 TypeScript（零 DOM/浏览器依赖，可在 Node.js 中脱离 UI 独立跑全量确定性单测）
- **媒体解码**：`vgmstream` / `hca-decoder`（WASM 或轻量原生子进程处理 `.acb`/`.awb`/`.hca`）+ `FFmpeg` / 自定义解封装器处理 `.usm`，前端由 Web Audio API + `<video>` 播放
- **存档编辑器**：直接调用原生 Python 3.10+（由 `uv` 管理虚拟环境）启动 `magiasave/server.py` 并在独立 Electron 窗口中打开

### 2.2 与原版 Android 100% 同构的“双层舞台”渲染架构

原版 Android 客户端的核心视觉机制是：**底层为 `Cocos2dxGLSurfaceView`（渲染背景、Live2D、ADV 剧情、战斗、动画），顶层为透明背景的 `Cocos2dxWebView`（渲染全部 Backbone/HTML/CSS 菜单、按钮、弹窗），并通过 `DISPLAY_SET_WEBVIEW_VISIBLE (400)` 控制顶层显隐**。

Windows 版在 Electron 窗口内严格复刻这一**双层同构架构**，实现原版 Web UI 与新自研舞台引擎的无缝融合：

```mermaid
flowchart TD
    subgraph ElectronWindow["Electron 主窗口 (1024×576 基准等比缩放 / 居中黑边)"]
        subgraph TopLayer["顶层：透明 Game WebView Layer (原版前端 iframe / WebContents)"]
            GameUI["原版 Backbone + RequireJS + jQuery 前端<br/>(MyPage / Gacha / Shop / Chara / Memoria / Formation / Patrol)"]
            OfflineRuntime["offline/runtime.js + start.js + preload CNOfflineHost"]
            GameUI <--> OfflineRuntime
        end

        subgraph BottomLayer["底层：Windows Native Replacement Stage (始终位于下方，WebView 隐藏时独占交互)"]
            BgLayer["背景与 Cocos 动画层 (changeBg / .ExportJson)"]
            L2DLayer["Live2D 渲染层 (Cubism 2/4 看板 + 口型 + 触控)"]
            AdvLayer["ADV 剧情与字幕层 (scenario JSON + ArchiveCaption 中文避头尾排版)"]
            BattleLayer["回合制战斗舞台层 (battle-core 状态机 + 九宫格/SD 渲染)"]
            MediaLayer["音视频层 (WebAudio 四轨无缝循环 + USM Video)"]
        end
    end

    subgraph MainProcess["Electron 主进程 (Node.js V8)"]
        Proto["本地 HTTP / Protocol 资产服务<br/>(Asset VFS + web-middleware 15 项补丁)"]
        Bus["game: 原生指令总线 (command-bus)<br/>路由 110+ 指令码 & 回调 #commandDiv"]
        Core["MagiaOfflineService (offline/src 83 模块)<br/>+ MCATBIN1 主数据 DAG"]
        Slots["多槽位存档库 (slot-store)<br/>MagiaLocalSlots/v1 & SlotArchive/v1 ZIP"]
        Downloader["资源下载与更新器 (resource-downloader)<br/>多源分块续传 / 验签 / 免解压 ZIP 入库"]
        Launcher["独立窗口：历史日历启动器 (launcher-ui)<br/>+ 原生 Python 存档编辑器 (magiasave)"]
    end

    OfflineRuntime <-->|"ipcRenderer.sendSync / HTTP"| Core
    GameUI <-->|"静态资源 / 合并公告 / 补丁 JS"| Proto
    GameUI -->|"command.sendCommand(code, payload)"| Bus
    Bus -->|"驱动舞台/媒体/剧情/战斗"| BottomLayer
    BottomLayer -->|"nativeCallback / saveDataCallback / getBaseData"| GameUI
    BattleLayer <-->|"quest/native/get & result/send"| Core
    Core <--> Slots
    Launcher <--> Slots
    Launcher <--> Downloader
    Downloader -->|"原子入库至 external-packs/ & expansions/"| Proto
```

**双层叠加的关键交互细节**：
1. 宿主外壳页 `shell.html` 将底层 `NativeStage` 与顶层透明 `<iframe id="gameFrame">` 严格对齐在同一个 `1024×576` 逻辑坐标系内（通过统一 CSS `scale` 适配任意 1080p/2K/4K/超宽屏窗口，鼠标坐标映射零误差）。
2. 当游戏前端发送 `DISPLAY_SET_WEBVIEW_VISIBLE (400, false)`（进入剧情、战斗、全屏视频或扭蛋演出）时，顶层 `gameFrame` 切换为 `opacity: 0; pointer-events: none`，鼠标事件自动落入底层 `NativeStage`（如点击推进剧情、拖拽行动盘、点击 Live2D 看板）。
3. 当 `gameFrame` 可见时，对于需要转发给底层 Live2D 看板的空白区域触摸事件，通过原前端已内置的 `DATA_CALL_TOUCHES_BEGIN/MOVE/END (5–8)` 直接转发给底层 `L2DLayer`，行为与原版 Android 完全一致。

---

## 3. 新仓库目录结构规划

在当前干净目录 `E:\Users\moonfire\OtherProjects\MAGIA-1.7.4\` 下，规划为清晰的 npm Workspaces TypeScript Monorepo：

```text
E:\Users\moonfire\OtherProjects\MAGIA-1.7.4\
├── package.json                        # Workspaces 根配置、统一构建/测试/启动脚本
├── tsconfig.base.json                  # 共享 TypeScript 编译配置
├── .gitignore                          # 严格忽略 runtime-assets/、user-data/、dist/、*.apk
├── Windows原生重制架构设计文档.md         # 本设计文档
│
├── apps/
│   └── desktop/                        # Electron 主桌面应用
│       ├── src/
│       │   ├── main/                   # 主进程入口、窗口管理、协议/本地服务器、菜单快捷键
│       │   ├── preload/                # contextBridge：暴露同步 CNOfflineHost 与 CommandBus
│       │   └── renderer/               # shell.html 双层舞台宿主、窗口缩放与 HUD 调试栏
│       └── electron-builder.json       # Windows 便携包/安装包打包配置
│
├── packages/
│   ├── offline-core/                   # 离线业务核心（迁移自原 offline/src 83 模块）
│   │   ├── vendor-src/                 # 保持原样同步的 83 个 ES5 模块与 read-compact-catalog.js
│   │   ├── src/                        # TypeScript 强类型包装、单写者调度队列、事件钩子
│   │   └── tests/                      # 迁移原 offline/tests 可移植单测，确保上游零回归
│   │
│   ├── slot-store/                     # Windows 多槽位持久化与导入导出引擎
│   │   └── src/                        # MagiaLocalSlots/v1、双 Bank CAS、SlotArchive/v1 ZIP 互通
│   │
│   ├── web-middleware/                 # 静态 VFS + 迁移自 Android patch/ 的 15 项内存补丁
│   │   └── src/                        # 8 层 VFS 解析、ZIP 虚拟挂载、公告/横幅合并、模板转换与缓存
│   │
│   ├── command-bus/                    # game: 原生指令协议定义、解析器与回调派发器
│   │   └── src/                        # 110+ 指令码枚举、Schema 校验、Stub/Real 路由切换
│   │
│   ├── media-runtime/                  # CRIWARE 音视频解码与四轨播放器
│   │   └── src/                        # ACB/AWB/HCA 解码与缓存、WebAudio 无缝循环、USM 视频流
│   │
│   ├── stage-live2d/                   # 舞台背景、Live2D Cubism 2/4 渲染与中文排版引擎
│   │   └── src/                        # changeBg、Live2D 模型/动作/口型、ArchiveCaption TS 移植
│   │
│   ├── story-engine/                   # ADV 剧情与单句语音演出播放器
│   │   └── src/                        # scenario JSON 解析器、演出时间轴、分支选项、StoryLog 回看
│   │
│   ├── battle-engine/                  # 回合制战斗替代引擎（逻辑与表现彻底解耦）
│   │   ├── core/                       # 纯 TS 确定性战斗内核（盘面/连携/Magia/状态机/AI）
│   │   └── stage/                      # 九宫格战术 UI + 后续 .ExportJson SD 骨骼动画渲染器
│   │
│   ├── launcher-ui/                    # 桌面历史日历、多槽位管理与四轴活动覆写前端
│   │   └── src/                        # 基于原 offline/overlay 改造适配桌面宽屏与热切换
│   │
│   ├── expansion-loader/               # 内容拓展包（活服式活动/角色更新 Mod）加载与合并器
│   │   └── src/                        # expansion.json 校验、CatalogMerger、ID 冲突检査与槽位绑定
│   │
│   ├── resource-downloader/            # 面向用户分发的资源下载、验签、本地导入与更新子系统
│   │   └── src/                        # 多源镜像竞速、16MiB 分块续传、签名验真、ZIP 校验入库
│   │
│   └── save-editor/                    # 存档编辑器桥接（直接托管原 save-editor-src Python 核心）
│       ├── pyproject.toml              # uv 管理的 Python 环境声明
│       └── magiasave/                  # 迁移自原 offline/save-editor-src/magiasave/
│
├── tools/
│   ├── import-android-assets.mjs       # 一键从 MAGIA_android_1.7.7 提取并校验 runtime-assets/
│   ├── audit-native-symbols.mjs        # 从 libmadomagi_native.so 提取 web::/Qb*/Story* 符号文档
│   └── verify-battle-contract.mjs      # 端到端校验 battle.js -> battle-core -> settlement.js
│
├── runtime-assets/                     # [不入 Git] 外部游戏资产（APK 提取 + 13 大包 + Pack17/18）
│   ├── apk-extracted/                  # catalog.json、calendar.json、frontend/、shared-localization/
│   ├── supplements/                    # frontend-supplement/、data/、localization/、recovered-resources/
│   ├── release-meta/                   # 归档的外层签名元数据、清单与客户端 version.json
│   └── external-packs/                 # 用户挂载的 13 基础大包 / Pack17 / Pack18（支持免解压 ZIP 挂载）
│
└── user-data/                          # [不入 Git] 玩家槽位存档、拓展包、下载暂存、转码缓存与运行日志
    ├── slots/                          # 与 Android 同构的多槽位目录
    ├── expansions/                     # 玩家导入的独立内容拓展包（目录或 .zip）
    ├── downloads/                      # 断点续传 .part 与分块状态元数据暂存区
    ├── media-cache/                    # 按需解码后的音频/视频缓存
    └── logs/                           # 脱敏游玩日志与指令追踪日志
```

---

## 4. 核心子系统详细设计

### 4.1 虚拟资产文件系统（VFS）与 Java 内存补丁迁移

#### 4.1.1 八层资产覆盖优先级（Asset VFS）

为了避免将 13 个基础大包解压成数十万个零散小文件撑爆 Windows NTFS，`packages/web-middleware/` 设计为**统一虚拟文件系统（支持目录与只读 ZIP 索引混合挂载）**，查询按从高到低优先级命中即止：

1. **玩家自定义覆写与内容拓展包层**：`user-data/overrides/{magica,madomagi}/` → 当前槽位已启用的拓展包 `user-data/expansions/<pack>/assets/`（按启用顺序叠加，支持目录或 `.zip` 只读挂载，天然不污染底包哈希校验；媒体层兼容 `.ogg`/`.wav`/`.mp4` 等通用 PC 格式，后续亦可扩展兼容社区 `ADV-PAIR.tsv` 高清剧情资源包）
2. **APK 共享本地化终审层**：`runtime-assets/apk-extracted/assets/magia/shared-localization/files/`
3. **前端仅追加增补层**：`runtime-assets/supplements/frontend-supplement/files/`（3,287 文件）
4. **APK 离线前端基准层**：`runtime-assets/apk-extracted/assets/magia/offline/frontend/`（872 文件，含 1.7.7 同步还原的 9 组原版样式载体与 `StoryCollection.js`）
5. **离线增量与基础包层（ZIP 虚拟挂载）**：`Pack18 (cn_offline_delta.zip)` → `Pack17 (cn_offline_update.zip)` → `cn_js_delta_v2.zip` → `13 个基础大包 (cn_base_00..movie2.zip)`（启动时扫描各 ZIP 中央目录建内存索引表，按需解压单文件，零磁盘膨胀）
6. **缺件补全与专项修复层**：`recovered-resources/`、`native-resource-supplement/`、`atlas-repair/`、`prologue-repair/`、`nanoha-native/`、`matsuri-motion0/`、`spfx-repair/`、`card10052/`
7. **APK 原生资源与字体层**：`runtime-assets/apk-extracted/assets/{fonts,package,resource}/`（自动将 `/magica/fonts/*.ttf` 映射至内置中文字体 `mbm_20160902.ttf`）
8. **图标兜底层**：`save-editor/assets/`（3,606 张卡面/头像/记忆/道具/素材/魂石/分支活动 PNG，保证未挂载外部大包时 UI 依然完整可视）

#### 4.1.2 必须从 Android `patch/` 迁移的 Web 内存补丁清单（已同步至 1.8.2）

原 Android 端在 [CNOfflineFiles.java](file:///e:/Users/moonfire/OtherProjects/MAGIA_android_1.8.2/patch/src/main/java/io/kamihama/magianative/CNOfflineFiles.java) 中对 WebView 静态响应执行了大量内存级转换。Windows 端必须在 `packages/web-middleware/` 中按路径精准迁移这些变换（且借助 **SHA-256 键内存缓存**，每个文件首次请求转换一次即可常驻内存）：

| 优先级 | 原 Java 来源类 | 拦截路径 | Windows 端迁移实现要点 |
| :---: | :--- | :--- | :--- |
| **P0** | `CNOfflineFiles` (index 注入 & 资源路由) | `index.html`、`js/collection/StoryCollection.js`、分支图集白名单 | `<head>` 注入 `__MAGIA_OFFLINE_DOCUMENT__=true`、Windows 预加载桥、`_offline/runtime.js`、`_offline/start.js`；同步 `1.8.2` `archiveUnlockLabels`（精确哈希门控修正 `StoryCollection.js` 解锁弹窗文案）与 `evt_branch_anime{0,180,190}.png` / `web_ev_1032_202510.png` 路径放行 |
| **P0** | `CNOfflineFiles` (PurchasePopup) | `js/view/purchase/PurchasePopup.js` | 返回 `MagiaOfflineStonePopup.create(B,C,N)` 本地免费领石弹窗模块 |
| **P0** | `CNInGameDataGuard` | 7 个数据管理核心文件（`ConfigTopView.js`、`TopPage.js`、`DeleteUserData.js`、`ajaxControl.js`、`nativeCommand.js` 及 2 个 HTML） | 保留游戏内禁用“清缓存/引继/删号”保护，并同步 1.7.6 `CN_CONFIG_BULK_BUTTONS_V1`：拦截 `ConfigTopView.js` 四项批量下载函数并在 `ConfigTop.html` 永久禁用 `#fullVoiceBtn`/`#fullMovieBtn`/`#allDownload` |
| **P0** | `CNOfflineAnnouncementHistory` + `CNOfflineAnnouncements` | `json/announcements/announcements.json`、`light_top50.json` | 合并 `announcements-history.bundle.json`（3,591 条）+ `announcements-localized.json`（74 条）+ `text-localization.json` 并按 `sortKey` 排序缓存 |
| **P0** | `CNOfflineEventBanners` | `json/event_banner/event_banner.json`、`BannerView.js`、`AnnounceView.js` | 合并 `event-banner-history.json` + 横幅译文，并对 Banner/Announce 脚本做容错修补；同步 `1.8.1–1.8.2`：停用 9 个无离线路由的侧边横幅（`inactiveSide` 防死点）、补 6 条中文 `sideTitles` alt、`SELECTION_WINDOW` 窗外点击抑制与停用已退役 `RegularEventTop` 链接（`displayOnlyLinks`） |
| **P1** | `CNOfflineTemplateCompat` | 25+ 核心前端文件（`backboneCommon.js`、`MyPage.js`、`TopPage.js`、`GlobalMenuView.js`、`RegularEventGroupBattleTop.js`、`ajaxControl.js`、`DeckFormation*.js`、`FormationQuest.js`、`SupportSelect.js`、`Gacha*.js`、`MissionTop*.js`、`QuestResult*.js`、`MainQuestView.js`、`QuestListPartsView.js`、`EventDailyTowerTop.html`、`EventBranchTop.{js,html}`、`EventArenaMissionResult.js`、`RetainedSelectionEntry.js`、`EventTowerTop.js`、`EventTrainingTop.js`、`scene0/*`、`sumo/*`、`CardUtil.js` 等） | **最关键的一批业务兼容补丁**：保留 1.7.7 全部条目，并同步 `1.7.8–1.8.2` 新增：① `dailyTowerShopLink` 放宽正则 `/^[1-9][0-9]*$/`；② 失落记录 `1049/1058/1083` 选关与夏活 `1058` 双篇无缝切换（`summerParts`）；③ `EventArenaMissionResult` 本地结算恢复；④ `GlobalMenuView.js` 1035 日记复刻角标窗口（`diaryRerunBadgeWindow`）与百祸角标去遮挡；⑤ `RegularEventGroupBattleTop.js` 空 `challenge` 守卫；⑥ `ajaxControl.js` 记忆强化/巡逻 500/504「结果未确认」提示（`cnUnconfirmedResult`） |
| **P1** | `CNAccomplishOriginal`（`1.7.9+` 新增） | `js/event/accomplish/EventAccomplishTop.js` | 配合 `offline-bootstrap.js` 捕获的 `cnSelectionOriginals` 原文字段校验百祸 `1027/1042/1085/1106` 选关规则，去除覆盖原对话的提示横幅并恢复 1106 原版美术载体 |
| **P1** | `CNOfflineActivitySimulationTemplates` + `CNGalleryVoice`（`1.7.8+` 新增） | `CollectionDetailView.js`、`EventDailyTowerTop.js` 及活动模拟模板（+ `CNOfflineHost.galleryVoices(owner)` 同步桥） | 更新字节偏移/哈希规则 JSON，并在 Electron `preload` 与主进程补齐同步方法 `CNOfflineHost.galleryVoices(owner)`（扫描 `VFS` 内 `resource/scenario/json/general/<owner*100>.json` 返回各战斗语音模式 `{cue: 1|2}`），支持角色档案 32 名默认装共 655 句战斗语音在原「副本」组逐条试听与字幕展示，同时同步日常塔挑战字幕回看规则 |
| **P1** | `CNOfflineGachaSimulationTemplates` | 抽卡页 HTML 模板 | 迁移模拟抽卡展示分支适配 |
| **P1** | `CNOfflineAmbientClock` | `js/user/MyPage.js`、`js/patrol/PatrolTop.js` | 主页/巡逻昼夜背景读取 Windows 物理时钟，并同步 `1.8.0–1.8.2` `PatrolTop.js` 精确离线巡逻截止倒计时（`precisePatrolTimer` / `offlinePatrolDeadlines`）与 `remove` 空指针保护 |
| **P1** | `CNOfflineLocalFriendUi` & `CNOfflineSoloPartyView` | 好友/助战/单人编队页面脚本 | 适配本地自动助战同伴 UI 与 1–5 人无助战单人编队视图；同步 `1.8.1` `CNOfflineSoloPartyView` 修复五人队移动支援位时未同步 `questPositionId<dest> = next.questPositionHelper` 导致的站位重复 409 |
| **P1** | `CNOfflineCharaResultCompat` & `CNRaid1129Opening` | 角色结算页、`js/chara/CharaCommon.js`、`EventSingleRaidTop.js`、`template/event/singleraid/EventSingleRaidSelect.html`、`ajaxControl.js` | 还原官中结算字面量、1129 单人讨伐首关拦截、`CharaCommon.js` `trainingMini()` 消除 SD 竞态；并同步 `1.7.9–1.8.2` `CNRaid1129Opening` 完整还原 `1008/1015/1023/1061/1065/1072/1075/1096/1101/1109/1122` 多期历史 SingleRaid 选关原版任务栏、战斗按钮、和美复刻首区剧情/二区助战预览、以及 `EventSingleRaidSelect.html` 官中用词修正（`selectionText`） |
| **P2** | `CNOfflineRemainingDisplay` | 缺失原图占位（含新版原版载体 `ShopTop.html`）、箭头图重定向、`bootstrap()` | 在无外部大包或局部缺图时提供降级文字占位与箭头图修复（`1.8.0+` 移除已有原图的 `set_shop_2011_m.png` 两条规则） |
| **P2** | `CNOfflineFiles` (`diary-banners` & `rerunEventItemArt`) | `banner_0008/0137_m.png`、复刻活动 1109/1117/1127 缺图 | 读时按日服哈希透传国服日记横幅，缺失 `1109` / `1117` / `1127` 图标自动回落 `1008` / `1080` / `1107` |
| **P2** | `CNOfflineTextLocalization` & `CNGalleryCaptionMarkup` | `TutorialPopupView.js`、图鉴说明文本 | 替换 `"お知らせ" -> "公告"` 及图鉴说明标记流式转换 |
| **P2** | `CNOfflineMemoriaImages` | 记忆结晶列表页（嵌入 `memoria-image-window.js`） | PC 内存宽裕但仍建议保留视口虚拟化，避免一次性渲染上千张记忆缩略图卡顿（同时同步 `1.8.0` `PieceArchivePartsView.js` 批量操作优化） |

---

### 4.2 离线服务引擎与多槽位存档库

#### 4.2.1 `packages/offline-core/`（离线业务后端）
- **零侵入复刻**：将原 `offline/src/` 全部 84 个 ES5 模块（`1.8.2` 新增 `group-battle-missions.js`）与 `read-compact-catalog.js` 放在 `vendor-src/`，同步迁移 `offline/tests/` 全部可移植单测（`1.7.7–1.8.2` 已含 `storyAwardHistory()` 重开剧情防刷首通奖、五人队移动支援 409 修复与旧编队校正、大存档启动/巡逻/记忆强化性能优化、心魔战 2039 任务链及 `offline-bootstrap.js` 对 `EventAccomplishTop` 原文字段捕获），保证与上游 ProgettoMagius 后续迭代可以低成本合并。
- **主进程单写者队列**：封装 `OfflineRuntimeManager` 类：
  - 启动时解码 `MCATBIN1` 主数据 DAG（实测约 0.85 秒，常驻只读冻结对象，零 GC 压力）；
  - 维护单一活跃槽位会话 `MagiaOfflineService.start(slotBridge, catalog, options)`；
  - 所有来自 `gameFrame`（WebView）和 `battle-engine`（本地战斗结算）的请求统一进入串行 FIFO 调度队列，彻底杜绝并发写覆盖。
- **免分片加速**：`PatrolTop` 等大响应不再需要 Android 端 `CNPatrolPageParts` 16×8KiB 切片，Electron IPC 直接整包返回。

#### 4.2.2 `packages/slot-store/`（多槽位与 Android 存档互通）
严格复刻 `CNOfflineSlotLibrary` 与 `CNOfflineSlotArchive` 的磁盘契约：
- **目录布局**（位于 `user-data/slots/`）：
  ```text
  user-data/slots/
  ├── index.json                      # 槽位索引、当前选中槽位与最近启动配置
  └── <slotId>/                       # full / progress / new / s<11位hex>
      ├── slot.json                   # 槽位名称、创建时间、活跃代际号
      └── <generation>/               # g<16位hex> 代际目录（原子切换防损坏）
          ├── preferences.json        # 历史内容时钟、活动四轴覆写、本地助战选项
          ├── state/                  # off3_<id>_head + off3_<id>_{a,b}_<n> 分片文件（原子写）
          └── native/                 # 隔离的原生战斗临时态（start.json / send.json / replay.bin）
  ```
- **导入导出互通与抽卡明细清理提醒**：完整实现 `MagiaOfflineSlotArchive/v1` 窄子集 ZIP 打包与验签解包（校验 `manifest.json` 逐文件 SHA-256），确保与 Android 客户端和 `magiasave` 100% 互通；同时在 `launcher-ui` 进游戏前沿用 `CNHistoryReminderPolicy`（未清理抽卡回执达 **800 / 1000 条每 7 天提醒、1500 条每天提醒，或新增 ≥200 条提前提醒**），仅引导备份后按需清理、绝不自动删除，避免胖存档导回 Android 端触发内存峰值异常。
- **原生 Python 存档编辑器集成（`packages/save-editor/`）**：
  - `1.7.7–1.8.2` 已同步独立上游 `qwerty-a11y/MagiaSaveEditor`（含 `boards/` 9 子模块与 `/api/view/{arena,events,event}` 接口），并进一步修复新增角色默认衣装、旧档首登前编辑角色战力计算与部分旧编辑器存档进入异常，保留引用中角色防误删保护；
  - 玩家在启动器点击“编辑此存档”时，主进程先确保目标槽位处于**冷态（未运行游戏会话）**并导出临时 `selected.zip`；
  - 通过 `uv run python` 拉起 `magiasave/server.py` 监听本机随机空闲端口，在独立的 Electron 子窗口中打开；
  - 用户保存退出后，主进程对写回的 ZIP 执行 `SlotArchive` SHA-256 与结构复验，通过后原子切入新代际目录。

---

### 4.3 `game:` 原生指令总线与双向回调协议

根据对 APK 中 `nativeCommand.js` 的完整解析，原版前端共通过 `command.sendCommand(code, payload)` 发出 **110+ 个原生指令码**，并监听 8 个回传通道（`#commandDiv` 的 `nativeCallback`/`saveDataCallback`/`purchaseCallback`、`#baseReceive` 的 `getBaseData`、`#configCallback`、`#androidBackKey`、`#questRetire`、`#suspendAwake`）。

`packages/command-bus/` 采用**统一注册表 + 分阶段适配器模式**（支持随时将某个指令从 Stub 切换为 Real 实现，并记录全量脱敏指令日志便于调试）：

| 指令域 | 指令码范围 | 核心指令示例 | 阶段处理策略 |
| :--- | :--- | :--- | :--- |
| **1. 系统与数据查询** | `1–97` | `DATA_GET_BASE64 (60)`、`DATA_GET_APP_VERSION (21)`、`DATA_GET_DEVICE_INFO (23)`、`DATA_GET_STORY_STORED_DATA (27)`、`DATA_OPEN_EDIT_BOX (90)`、`DATA_SET/GET_CLIPBOARD (62/63)`、`DATA_CALL_TOUCHES_* (5–8)` | **M0/M1 全量实装**：`60` 直出 VFS URL、`62/63` 接 Electron Clipboard、`90` 接桌面输入弹窗、`5–8` 转发至底层 Live2D 舞台 |
| **2. 音频控制** | `100–131` | `SOUND_BGM_PLAY/STOP/PAUSE/RESUME/SET_VOL (100–105)`、`SOUND_SE_* (110–115)`、`SOUND_VO_* (120–125)`、`SOUND_SUR_* (130–131)` | **M1 静默桩 → M2 全量实装**：接入 `media-runtime` 四独立增益轨，音量持久化至 `user-data/` |
| **3. WebView 与背景/Live2D 舞台** | `201–211`、`400–491`、`600–631` | `DISPLAY_SET_WEBVIEW_VISIBLE (400)`、`DISPLAY_CHANGE_BG (410/411)`、`DISPLAY_ADD/REMOVE/PLAY_L2D (420–422)`、`SCENE_PUSH/POP_GENERAL_STORY (311/312)`、`DISPLAY_PLAY_GENERAL/ONE_SHOT_STORY (481/482)`、`DISPLAY_PLAY_FORMATION (600)` | **M1 基础显隐与背景 → M2 完整 Live2D 与中文避头尾字幕 → M4/M5 编队 SD 预览** |
| **4. 剧情与视频演出** | `261–264`、`331`、`351–361` | `SCENE_PUSH_STORY (261)`、`SCENE_PUSH_QUEST_STORY (262)`、`SCENE_PUSH_BRANCH_STORY (263)`、`SCENE_PUSH_PROLOGUE (331)`、`SCENE_PUSH_MOVIE (351/353/361)` | **M1 自动回调跳过 → M2 实装视频播放 → M3 完整 ADV 剧情引擎与分支交互** |
| **5. 战斗与镜层入口** | `271–276`、`321`、`1005` | `SCENE_PUSH_QUEST (271)`（主线/活动/镜层均走此码）、`SCENE_POP_QUEST (272)`、`SCENE_PUSH_QUEST_REPLAY (275)`、`SCENE_PUSH_QUEST_STORED_DATA (321)`、`SCENE_PUSH_CHAPTER2_MIRROR_BATTLE (1005)` | **M1 拦截并展示战斗报文调试面板（附开发用“模拟胜利结算”开关方便测主线解锁） → M4 接入真实 `battle-engine`** |
| **6. 扭蛋/养成演出与特殊活动地图** | `231–251`、`341–345`、`363–398`、`1000–1026` | `SCENE_PUSH_GACHA (231)`、`SCENE_PUSH_EVOLUTION (241)`、`SCENE_PUSH_EMOTION_BOARD (1000–1004)`、`SCENE_PUSH_EVENT_BRANCH/SINGLE_RAID/DUNGEON (371/381/391)`、`SCENE_PUSH_PUELLA_HISTORIA (1006)`、`SCENE_PUSH_SCENARIO_PAGE (1020)` | **M2 优先实装精神强化盘 (1000–1004) → M3/M4 逐步提供 HTML5 轻量交互地图与动画演出** |
| **7. 移动端专属（通知/相机/课金/统计）** | `10–12`、`80–82`、`280–284`、`500–524` | `NOTI_* (500–524)`、`SCENE_PUSH_CAMERA (280–284)`、`DATA_SET_FOX/ADJUST (80–81)` | **永久无害空实现**：`NOTI_GET_*` 返回关闭状态，禁用第三方追踪统计；相机可选后续改做“透明背景看板截屏工具” |

---

### 4.4 CRIWARE 媒体子系统（音频与视频）

#### 4.4.1 音频管线（`.acb` / `.awb` / `.hca` → Web Audio API）
原游戏声音文件分为 BGM（`sound_native/bgm/`）、SE（`sound_native/se/`）、角色语音（`sound_native/voice/`）和环境音，封装在 CRIWARE ACB/AWB 归档与 HCA 编码流中（含循环点元数据）。
- **解码策略：按需实时解码 + 磁盘 LRU 缓存**
  - 不强迫玩家首次启动把 8GB 语音一次性全量转码；
  - 主进程通过内置轻量 HCA/ACB 解码模块（纯 JS/WASM 版 HCA 解码器或随包精简 `vgmstream-cli`）在收到播放指令时按 cue 名称提取对应音频轨道，输出带 `loopStartSample` / `loopEndSample` 元数据的 PCM/OGG 并写入 `user-data/media-cache/audio/`（默认上限 1GB LRU）。
- **播放与无缝循环**：
  - 渲染进程 `MediaRuntime` 维护 4 个独立 `GainNode`（`bgm`、`se`、`vo`、`sur`），响应 `100–131` 全部播放、停止、暂停、淡入淡出和音量接口；
  - BGM 使用 `AudioBufferSourceNode` 设置精确的 `loop = true`、`loopStart = startSample / sampleRate`、`loopEnd = endSample / sampleRate`，复刻 Android 端 `CNBgm.java` 的零缝隙循环效果；
  - `vo` 语音通道额外接一个 `AnalyserNode`，实时输出 RMS 音量帧驱动 Live2D 看板和 ADV 角色口型同步（LipSync）。

#### 4.4.2 视频管线（`.usm` Sofdec2 → HTML5 `<video>`）
- 响应 `SCENE_PUSH_MOVIE (351)`、`SCENE_PUSH_CANT_SKIP_MOVIE (353)` 与 `SCENE_PUSH_MOVIE_CHAR (361)`（角色变身/Magia 必杀影片）；
- 主进程解析 `.usm` 容器（解复用 `@SFV` 视频轨道与 `@SFA` HCA 音频轨道），按需转封装为本地 WebM/MP4 流（缓存至 `user-data/media-cache/video/`）；
- 底层舞台全屏 `<video>` 硬件解码播放，支持 `351` 点击弹出跳过按钮、`353` 禁跳过，播放完毕/跳过后自动隐藏并触发 `#commandDiv` `nativeCallback`。

---

### 4.5 舞台渲染层、Live2D 与中文排版引擎

#### 4.5.1 背景与 Cocos 动效（`changeBg`）
- 响应 `DISPLAY_CHANGE_BG (410)` / `DISPLAY_REMOVE_BG (411)`：根据 `filedir + filename` 从 VFS 加载图片，按 `fade.time`（`0.2s`/`0.3s`）做双缓冲交叉淡入淡出；
- 若命中动态背景 `.ExportJson`（如 `bg/web/web_ev_*.ExportJson`），交由内置的轻量 Cocos Studio 动画解析器（解析 `.plist` 图集与 `.ExportJson` 关键帧/骨骼变换）在 PixiJS 中渲染，暂不支持的高级混合特效平滑降级为首帧/底图。

#### 4.5.2 Live2D 双世代渲染（Cubism 2 + Cubism 4）
《魔法纪录》早期角色使用 **Live2D Cubism 2**（`live2d/`：`.moc` + `model.json` + `.mtn` + `.exp.json`），后期角色与换装使用 **Live2D Cubism 4**（`live2d_v4/`：`.moc3` + `model.model3.json` + `.motion3.json`）：
- 渲染引擎采用 **PixiJS + `pixi-live2d-display`**（原生同时加载 Cubism 2 Core 与 Cubism 4 Core）；
- 统一响应 `startL2d (311)`、`showL2d (420)`、`hideL2d (421)`、`motionL2d (422)`、`storyMotionL2dVoice (481)`、`storyMotionL2d (482)`，支持：
  - 坐标偏移（`x`/`y`/`isOffset`）、多模型同屏与缩放；
  - 表情（`face`）与动作（`motion`）无缝淡入切换（自动兼容 `matsuri-motion0` 与 `native-oneshot-faces` 规范名）；
  - 呼吸、自动眨眼、物理摆动、鼠标视线跟随（桌面 PC 增强体验）及 `vo` 通道实时口型同步。

#### 4.5.3 中文避头尾字幕排版引擎（移植自 `ArchiveCaption.h`）
完整将原 C++ 端 [ArchiveCaption.h](file:///e:/Users/moonfire/OtherProjects/MAGIA_android_1.7.7/magia-native/src/ArchiveCaption.h) 与 [StoryNameLayout.h](file:///e:/Users/moonfire/OtherProjects/MAGIA_android_1.7.7/magia-native/src/StoryNameLayout.h) / [StoryBodyLayout.h](file:///e:/Users/moonfire/OtherProjects/MAGIA_android_1.7.7/magia-native/src/StoryBodyLayout.h) 的排版算法迁至 TypeScript：
- 使用 `CanvasRenderingContext2D.measureText()` 替代 Cocos FreeType 宽度测量，完整保留中文避头尾（行首禁闭标点、行尾禁开标点、不拆连续拉丁词与破折号）、动态规划/二分实测换行与超 3 行 `@` 段落合并缩放；
- 响应 `nativeCommand.js` 中 `cnPanelCaption159` 计算的 `textFieldSizeX`/`textFieldSizeY`/`txtAdjustX`/`txtAdjustY`，保证商店、图鉴与主页长台词绝不被右侧面板遮挡。

---

### 4.6 ADV 剧情播放器（对照逆向 T4 规格）

严格依据逆向 T4 源码级规格 [M3_STORY_ADV_ENGINE_SPEC.md](file:///e:/Users/moonfire/OtherProjects/reverse/docs/M3_STORY_ADV_ENGINE_SPEC.md) 与机读词典 [story_json_schema.json](file:///e:/Users/moonfire/OtherProjects/reverse/output/story_json_schema.json)（覆盖 14,233 份全量真机剧情 99.9994%），采用**「纯 TS 逻辑内核（`packages/story-engine/`）+ 桌面双层舞台渲染器（`apps/desktop`）」解耦架构**，消费 `adv/scenario_{0..9}/*.json`、`oneShot/*.json`、`charaOneShot/*.json` 与 `general/*.json`：

```mermaid
flowchart LR
    Cmd["game: 27 / 261-264 / 331 / 481-482<br/>{storyId, userName, canSkip, canSave, ...}"] --> Loader["主进程 /_story/api/* + VFS 路径回退链<br/>(Adv / BranchAdv / OneShot / General / storyData.json)"]
    Loader --> Core["纯 TS 引擎内核 (@magia/story-engine)<br/>ParseJson + ParseText(12色/内联指令)<br/>降序 CommandPriority(76..2) + 五态 TurnQueue"]
    Core --> Stage["桌面舞台渲染器 (story-player.js)<br/>21 层 LayoutOrder(0..20) + 18 个 Story*Unit<br/>复用 PixiJS/Cubism 4 与 DesktopMediaRuntime"]
    Stage -->|"点击 / AUTO(语音结束+1.3s) / Ctrl快进 / StoryLog"| Core
    Stage -->|"分支 select / 起名 inputText / 书签 save"| Core
    Core -->|"0参或 {userName?, isSkipped, isSaved}<br/>/ {alternativeIdList} / 'prologue'"| Finish["写回槽位 native/storyData.json<br/>触发 #commandDiv nativeCallback"]
```

#### 4.6.1 纯 TS 剧情内核（`packages/story-engine/`，零 DOM 依赖）

可直接在 Node.js 中对全量 14,233+ 份真机剧情 JSON 做确定性解析与状态机回归：
1. **双解析器（`StoryDataParseJson` + `StoryDataParseText`）**：
   - 支持对象式 `story.group_1..N`（按 `group_1..group_999` 选最小首组）与数组式单组，以及分支 `skipTransitionList`；
   - 严格按 **76 → 2 降序 `CommandPriority`** 排序每回合命令，并自动合成关键隐式命令：`turnChangeIn` / `narrationBg` 触发 `textClear(54)` + `chara.reset(53)` + `item.reset(52)`；`narrationEffect="in"`(56) 必在配置后与切背景前，`"out"`(48) 必在切背景后与幕布拉开前；`narrationAnchor`(61) 先于 `narrationFontSize`(60)；`voiceFullAuto` 同时在下一回合注入 `voiceFullStop`；`autoTurnNoDelay: 1` 抑制末尾 `1.3s` `autoTime`；
   - 有限状态机解析正文内联语法：`@` 强制换行、`userName` 替换（空则回退 `"？？？？？"`）、12 种内联颜色标签（基础 5 色 + Scene0 角色 7 色）、21 种单值内联指令、21 个角色内联属性（`[chara/name/live2dName:...]`，含 `6000..7999` 自动识别敌人）与 10 个道具内联属性；
   - **宽容降级铁律**：面对历史官服脚本的 30+ 处拼写错误（如 `thinkin`、`messageBacl`、`flashEfferc` 等），一律静默忽略或回退默认层，绝不抛异常或卡死队列。
2. **五态推进机与 4 种播放队列（`StoryTurnQueueBase`）**：
   - 完整实现 `State 0..4`（`AutoTurnWait`、`NormalWait`、`NextTurn`、`SkippableAutoTurnWait`、`SkipAutoTurnAdvance`）与 `mIsExecutingCommand` 串行/并行阻塞语义；
   - 精准区分 `wait`（可点击跳过）vs `freeze`（不可点击跳过）；AUTO 模式仅在 `!paused && State === 1 && !isVoicePlaying()` 时推进；
   - 支持 4 种队列特化：`Adv`（`261/262/264`，其中 `262` Quest 模式跳过 `bg`/`bgm`/`bgmFadeOut`/`turnChangeIn|Out`）、`BranchAdv`（`263`，支持 `alternativeIdList` 过滤高亮、`skipTransitionList` 跳组与 `executeLogCommand` 补录日志）、`OneShot`（`482`，含 4 级路径回退与 `storyId === "metamorphose"` 自动注入 `autoTurnLast` + `7205_magic_girl` + `ef_adv_05`）、`General`（`481`，3 级路径回退与按语音存在性触发回调）。
3. **Action DSL 与排版档位**：
   - 完整实现 7 个动作动词（`sequence`/`spawn`/`moveTo`/`moveBy`/`scaleTo`/`fadeTo`/`splineTo`，保留 `2^31` 哨兵区分未设轴）与 15 种缓动函数；
   - 提供 `StoryLayoutProfile: 'cn' | 'jp'`（默认 `'cn'`），逐像素对齐 Android CN Hook（`StoryNameLayout.h` 20px / `y=63`、`StoryBodyLayout.h` 26px / `maxW=450` / `lineH=38` / `anchor=(0,0.9)`、`StoryLogLayoutRuntime.inc` `lineH=30` + L/R `Y+18` 恢复，并直接复用 `@magia/stage-live2d` 的 `archive-caption.ts` 做中文避头尾换行）。
4. **中断书签、序章编排与精确回调契约（同步关闭 `LEGACY-M3-01` / `LEGACY-M3-02`）**：
   - **槽位级话级书签（`27` / `264`）**：读写当前活跃槽位 `native/storyData.json`（已纳入 `SlotArchive/v1` 白名单，兼容 Android 存档互通），保存 `{storyId, userName, canSkip, canAuto, canOpenLog, canSave}`（不存 Turn 序号，重入从 Turn 0 重播并删除书签）；无书签时 `27` 必须 0 参回调；
   - **退出回调**：`261/262/264` 正常读完且未改名时发 **0 参 `nativeCallback()`**，跳过/保存/改名时发 **`{ ...(userNameChanged ? { userName } : {}), isSkipped, isSaved }`**；`263` 始终发 **`{ alternativeIdList: number[] }`**；
   - **7 步序章编排（`331` / `PrologueSceneLayer`）**：按 `beginningId` 顺序推进 `000001-1 (OP020)` → `prologueBattle1 (OP030)` → `000002-1 (OP040)` → `prologueBattle2 (OP050)` → `000003-1 (OP060)` → `prologueBattle3 (OP070)` → `000003-5 (OP080)`（M4 战斗内核落地前，3 段序章战斗以轻量过场/确认占位平滑承接），全部完成后**必然发射终结信号 `"prologue"`**，彻底解决全新空存档卡死 `TopPage`；序章内故事退出不停止 BGM 也不提前触发外层 `nativeCallback`。

#### 4.6.2 桌面舞台渲染层、媒体补全与分期交付（M3.1 → M3.2）

- **21 层渲染与 18 单元落地（`apps/desktop/src/renderer/story-player.js`）**：
  - 全屏 ADV / 序章（`261/262/263/264/331`）挂载于 `#stageRoot` 内高于 `#gameFrame`、低于 `#movieOverlay` 的 `#storyStageLayer`（`z-index: 18`），内部严格按 `LayoutOrder 0..20` 分层（特别区分 `StoryItemUnit` 默认层 `4` 与 `StoryArmatureUnit` 默认层 `12`、`anchor="skip"` 锚定 SKIP 按钮左下坐标），在物理层面屏蔽连续登录剧情期间底层 `#gameFrame` 主页误触；`481`/`482` 单句与 OneShot 演出继续运行在 `#nativeStage` 底层（`#gameFrame` 之下），与原端双层契约完全一致；
  - 渲染层通过零第三方打包依赖的轻量同构包装（`window.MagiaStoryEngine`）直接复用 `@magia/story-engine` 内核，与 `stage-runtime.js` 共享 Cubism 4 加载器及 `DesktopMediaRuntime`；Live2D 路径优先查找 `resource/image_native/live2d_v4/<id>/model.model3.json` 再回退 `live2d/` 与 2D 立绘；严守 Live2D（`id > 99999`）纵偏移 **`(posY + questPosY) * 0.5`** 而 Enemy PNG（`id <= 99999`）**不乘 `0.5`**；复用 `story-studio.ts` 已验证的纯 TS PNG 切帧器直接从 `package/story/story_ui_sprites00.plist/.png` 切出对话框、日志气泡、选项按钮与输入窗素材；
  - 对缺失的图片、`.usm` 或 `.hca` 音频执行无阻塞回退并立刻 `finishCommand()`；
  - 连续登录剧情播放期间屏蔽顶层主页点击，确保“跳过 → 接续下一幕 → 播完回主页”且不重复写盘。
- **`@magia/media-runtime` 前置补全**：扩展 `decoder-service.ts` 以原生支持 ADV 剧情所需的 `fullvoice/` 目录（`voiceFull` / `voiceFullAuto`）、`surround/` 无 `_hca` 后缀回退，以及 `StoryMovieUnit` 的 3 级影片查找链（`resource/image_native/movie/` → `resource/movie/char/` → `resource/movie/other/`）。
- **桌面交互增强与高清 ADV 背景原生兼容**：
  - 支持鼠标左键 / 空格 / 回车推进、滚轮向上呼出 **StoryLog 对话回看**（带单句重听语音）、`Ctrl` 按住快进、`H` 键隐藏对话框纯享立绘、`Esc` 呼出跳过确认；
  - 同步 `1.7.8` `MagiaLegacy.cpp` `story_background` 约定：当加载宽度 `>1024px` 的高清 `bg_adv_*` 背景图时，自动按 `scale = 1024 / naturalWidth` 缩放贴图并在 `camera_pan` 镜头平移时保持标准 `1024×768` 容器平移量不变，原尺寸背景行为完全一致。
- **单线程两期交付划分**：
  - **M3.1**：纯 TS `@magia/story-engine` 完整内核 + `@magia/command-bus`（`331 → "prologue"`）与 `@magia/media-runtime`（`fullvoice`/`surround`/`image_native/movie`）补全 + 14,233+ 份全量真机语料零崩溃回归单测；
  - **M3.2**：`apps/desktop` `/_story/api/*` 路由 + `story-player.js` 18 单元双层舞台渲染/HUD/StoryLog + `game-bridge.js` 全指令接线（关闭 `LEGACY-M3-01` / `LEGACY-M3-02`）+ `pnpm smoke-m3` 全链路实机验收。

---

### 4.7 回合制战斗引擎（`Qb*` 替代架构）

战斗引擎是路线一中**工程复杂度最高、最不能与 UI 耦合**的模块。核心架构决策是：**将“确定性战斗逻辑内核”与“舞台视觉表现层”彻底解耦为两个独立子包**。

#### 4.7.1 精确输入/输出契约（对接 `offline/src/battle.js` 与 `settlement.js`）

战斗引擎绝不自行猜测或篡改存档，完全遵守原版原生战斗通信协议：
1. **入场输入**：WebView 触发 `SCENE_PUSH_QUEST (271, { questId, resultUrl, retireUrl, ... })` 后，`battle-engine` 向主进程 `offline-core` 发起 `POST /magica/api/quest/native/get`（以及镜层对应的 `/magica/api/arena/native/get` 等），获取完整权威战斗快照：
   - `playerList`（己方出战魔法少女属性、技能、行动盘构成 `commandType1..5`、初始 HP/MP、记忆结晶 `memoriaList`、精神强化被动、阵型站位 `pos`）；
   - `waveList`（每一波敌人列表、属性、尺寸 `1x1`/`2x2`/`3x3`、AI 行为、敌方技能/Magia、掉落箱分配）；
   - `artList`（全部技能效果原子定义 `verbCode`/`effectCode`/`effectValue`/`targetId`/`probability`）；
   - `formationSheet`（3×3 阵型属性加成格子）；
   - `scenario`（战前/波间/战后插播的 ADV 剧情触发点）。
2. **中场续关协议**：全灭时若关卡允许续关，调用 `offline/src/native-continue.js` 对应的 `/magica/api/money/process`（带 `recoveryEpoch` 防重复扣石）满血满 MP 续关。
3. **结算输出**：战斗胜利/撤退/失败后，构造完整符合 `offline/src/settlement.js` 校验规则的 `POST /magica/api/quest/native/result/send` 报文（包含 `result: "SUCCESSFUL" | "FAILED" | "RETIRE"`、`totalTurn`、`continueCount`、`deadNum`、`maxDamage`、`skillCount`、`connectCount`、`magiaCount`、`doppelCount`、`clearTime`、`playerList` 终态 HP/MP、`enemyList` 击杀/残血列表、`waveList` 进度等），提交成功后再切回 `resultUrl`（如 `#/QuestResult`）并显示 WebView。

#### 4.7.2 `packages/battle-engine/core/`：纯 TypeScript 确定性战斗内核

零 DOM 依赖、可固定随机种子回放、可脱离前端自动化回归：

```mermaid
flowchart TD
    Init["加载 native/get 快照<br/>初始化 3×3 己方/敌方棋盘 + 被动技能(开场Buff)"] --> WaveStart["Wave 开始<br/>刷新敌方阵型 + 触发战前/波间剧情点"]
    WaveStart --> TurnStart["回合开始<br/>刷新技能 CD / 回合初 Buff(再生/MP恢复) / 发 5 张行动盘"]
    TurnStart --> PlayerAct["玩家决策阶段 (支持自动战斗 AI)<br/>1. 释放记忆结晶主动技能 / 精神强化技能<br/>2. 释放 Magia(MP>=100) 或 Doppel(MP>=150)<br/>3. 选定 3 枚行动盘(可拖拽 Connect 连携) + 指定攻击目标"]
    PlayerAct --> ResolveP["己方行动结算管线<br/>判定 Combo(Puella/Accele/Blast/Charge)<br/>逐次计算伤害、暴击、属性克制、Charge 消耗、MP 获取、追击/反击"]
    ResolveP --> CheckEnemy{"当前 Wave 敌人全灭?"}
    CheckEnemy -->|"是，且有下一 Wave"| WaveStart
    CheckEnemy -->|"是，最终 Wave"| Victory["生成 SUCCESSFUL 结算报文<br/>POST /quest/native/result/send"]
    CheckEnemy -->|"否"| EnemyAct["敌方行动阶段<br/>敌方 AI 选技/普攻/Magia → 己方回避/护盾/挑衅/反击/受击回 MP"]
    EnemyAct --> TurnEnd["回合结束<br/>结算毒/灼烧/诅咒 DOT、递减 Buff 持续回合"]
    TurnEnd --> CheckPlayer{"己方全灭?"}
    CheckPlayer -->|"是"| ContinueOrFail["续关弹窗 (native-continue) 或 FAILED 结算"]
    CheckPlayer -->|"否"| TurnStart
```

**公式与效果原子（`artList`）校准方法（已完成源码级逆向规格）**：
- 基于 `E:\Users\moonfire\OtherProjects\reverse`（IDA Pro 9.5 + Hex-Rays ARM64，针对与 1.7.7 逐字节一致的 `libmadomagi_native.so`），已完成 **100% 源码级战斗逻辑、126 个 `QbArtBehavior*` 长尾机制、演出渲染与逻辑–演出桥接逆向**，可直接对照以下 4 份完整规格与导出常量表编写 `packages/battle-engine/` 并用 `tools/verify-battle-contract.mjs` 跑真实关卡回归：
  - 核心逻辑与数学公式：[M4_BATTLE_ENGINE_REVERSE_SPEC.md](file:///e:/Users/moonfire/OtherProjects/reverse/docs/M4_BATTLE_ENGINE_REVERSE_SPEC.md) + `output/qb_constants.json` / `qb_extra_tables.json`；
  - 126 个效果子类与 7 种多源聚合原语：[M4_BATTLE_LONGTAIL_SPEC.md](file:///e:/Users/moonfire/OtherProjects/reverse/docs/M4_BATTLE_LONGTAIL_SPEC.md) + `output/longtail_tables.json`；
  - 战斗演出、59 指令帧事件 DSL 与 33 个导演：[M4_BATTLE_PRESENTATION_SPEC.md](file:///e:/Users/moonfire/OtherProjects/reverse/docs/M4_BATTLE_PRESENTATION_SPEC.md) + `output/presentation_tables.json`；
  - 逻辑–演出桥接、7 阶段帧管线与 117 虚表审计：[M4_BATTLE_LOGIC_PRESENTATION_BRIDGE_SPEC.md](file:///e:/Users/moonfire/OtherProjects/reverse/docs/M4_BATTLE_LOGIC_PRESENTATION_BRIDGE_SPEC.md) + `output/bridge_art_presentation_map.json`。
- **单线程三期交付划分（M4.1 → M4.2 → M4.3，全程纯 TS / HTML5 / 现有预编译工具，零原生 C++ Addon，无需 VS C++ Build Tools / MSVC）**：
  - **M4.1（纯 TS 确定性战斗内核 + 全模式主数据契约回归）**：新建零 DOM 同构包 `packages/battle-engine`（`@magia/battle-engine`），对照 4 份逆向规格落地定点数/千分比核心公式、126 个 `QbArtBehavior*` 长尾行为与 7 种多源聚合原语、行动盘发牌池与九宫格目标选择、行动票据与 `pushQueue`/`popQueue` 技能插队、敌方与镜层/Auto AI、中断存档序列化（`start.json`/`send.json`）、`registerArtEffect` 拓展包钩子及精确 `ResultSerializer`，并交付 `tools/verify-battle-contract.mjs` 用真实 `MCATBIN1` 主数据跑通主线/支线/个人/高难/镜层/百祸/活动/续关/撤退全模式 `quest/start → native/get → 自动战斗 → result/send`（100% 通过 `settlement.js` 严格校验）；
  - **M4.2（桌面九宫格战术舞台 + 战斗指令闭环 + `smoke-m4a`）**：在 `apps/desktop` 以零第三方打包依赖 IIFE 接入 `window.MagiaBattleEngine`，落地 Stage 1 九宫格战术舞台（双侧 3×3 格与大型 Boss 合并格、影子血条/MP/CP/Buff 悬浮明细、5 选 3 行动盘与 Connect 拖拽、主动技能抽屉与 Magia/Doppel 栏、Auto/1x–3x 倍速、战斗任务 `1.8.1` 中文兜底、音频/语音与战中剧情 `262` 联动），全量接线 `271/272/275/321/1005`（含序章 `331` 三场真战斗与断点续战）并通过 `pnpm smoke-m4a`；
  - **M4.3（统一活动节点地图引擎 + 40 指令 / 9 层 / 8 家族 + 关闭 `DEFECT-01..04` + `smoke-m4b`）**：新建零 DOM 纯 TS 包 `packages/event-map-engine` 与桌面 Canvas/HTML5 渲染层，按 [M4_EVENT_MAPS_AND_SCENES_SPEC.md](file:///e:/Users/moonfire/OtherProjects/reverse/docs/M4_EVENT_MAPS_AND_SCENES_SPEC.md) 落地 9 个独立 `SceneLayer` 槽位与 8 家族 Y 轴投影/连线/命中/防抖契约，彻底关闭 `DEFECT-01`（`puellaHistoria/lastBattle/Model.js` 中间件补丁 + `normalizeMapStatus`）、`DEFECT-02/03`（40/40 指令接线与 `dayId`/`questBattleId` 精确回传）及 `DEFECT-04`（泛化鼠标/滚轮适配 `#mapWrap`/`#chartWrap`/`#nativeTouchWrap`），并通过 `pnpm smoke-m4b` 收官 M4。
- **战斗快照与中断恢复**：每回合结束将状态写入槽位 `native/start.json` & `send.json`（均已在 `SlotArchive/v1` 白名单内），意外关闭窗口重启后可从断点恢复（严格遵循 `QbSaveManager` 与 `QbRecordManager` 复用契约）。

#### 4.7.3 `packages/battle-engine/stage/`：两阶段表现层演进

- **Stage 1（M4 交付：清晰高可用战术舞台）**：
  - 左侧 3×3 敌方格（支持 2×2/3×3 大型魔女合并格）+ 右侧 3×3 己方格，显示高清角色立绘/头像、精确血条、MP 槽（0–150）、Connect 3 格灯、全部 Buff/Debuff 图标与悬浮详细数值 Tooltip（**比手机端更适合 PC 策略游玩**）；战斗内任务菜单文本可直接复用 `1.8.1` `MagiaLegacy.cpp` 新增的 `addBattleMissionFallbacks()` 250+ 条精确日→中映射表；
  - 底部原版风格 5 选 3 行动盘栏（Accele / Blast 横 / Blast 纵 / Charge）、拖拽触发 Connect 连携连线、技能抽屉面板、自动战斗与 2x/3x 倍速切换；
  - 清晰的攻击轨迹、属性克制标识、Combo 飘字与伤害数字弹跳。
- **Stage 2（M5 持续增强：原版美术演出还原）**：
  - 实现 Cocos2d `.ExportJson` + `.plist` 骨骼帧动画渲染器，在棋盘上直接播放 `mini/anime_v2/` 角色与魔女的真实 SD 小人待机、攻击、受击与退场动画；
  - 释放 Magia/Doppel 时自动调用 `media-runtime` 播放对应必杀 `.usm` 影片并叠加 `SkillCutin` 技能名横幅；
  - 常见攻击特效、连携箭矢与阵型光环使用 `assets/package/quest/` 现成图集还原，规避逆向 `SPFXCore` 6,093 符号的无底洞。

---

### 4.8 其他高频原生子场景替代方案

除战斗与剧情外，按玩家日常使用频率对剩余原生子场景做分层替代：

1. **精神强化盘（`SCENE_PUSH_EMOTION_BOARD` 1000–1004，M2 高优先）**：
   - 前端已持有全部节点坐标、连线与解锁状态数据，使用 PixiJS/SVG 绘制可缩放/拖拽的六边形精神树，点击节点直接调用原前端既有强化弹窗与 `/magica/api/userCharaEnhancementCell/open`。
2. **扭蛋 / 觉醒 / 记忆强化演出（`231`、`241`、`251`、`450–467`，M3/M4 中优先）**：
   - M1 先用即时回调直达结算页；后续实现轻量 2D 卡片翻牌/星光觉醒演出（复用 APK `assets/package/memoria/`、`evolution/` 图集），可一键跳过。
3. **地图类原生活动场景（分支 `371`、单人讨伐 `381`、地下城 `391`、魔法少女史 `1006`、Scene0 胶片 `1020`，M4 逐步补全）**：
   - 统一设计一套数据驱动的 **HTML5 交互节点地图组件**，读取指令下发的 `questList`/点位坐标渲染可点击据点与连线，选中据点后回调原前端弹出关卡确认框，保证所有历史大型活动可完整通关。
4. **「映写台 · 剧情编辑器（`story-studio`，`1.8.2` 新增）」桌面独立子窗口集成**：
   - 对应上游 `offline/story-studio/`（36 文件，~3.1 MB，基于 PixiJS 8.19 + `hca_wasm` + `fflate` 的离线剧情分镜/台词/动作编辑与导出工具）及启动器 `offline/overlay/` 新增按钮 `#storyStudio`（点击发 `send('storyStudio', ...)`）；
   - Windows 端对照 [CNStoryStudio.java](file:///e:/Users/moonfire/OtherProjects/MAGIA_android_1.8.2/patch/src/main/java/io/kamihama/magianative/CNStoryStudio.java) 在 `apps/desktop` 独立 Electron 子窗口加载本地路由 `/_story-studio/story-editor/`，与存档槽位和游戏会话完全解耦：
     - **静态与资产映射**：托管 `runtime-assets/apk-extracted/assets/magia/story-studio/`，并通过现有 `ZipVfs` 透明提供 `fonts/mbm_20160902.ttf`、`list.json`（扫描 `image_native/live2d_v4`）、`library/*index.json`（列举 `scenario/json/adv/`）、`scripts/*.json`、`installed/{bg,voice,fullvoice,bgm,jingle,surround}/index.json`（分页搜索）、`thumb/<key>`（缩略图）、`story/official/*`（含 `magireco.acb` 与 `story_ui_sprites00.plist/.png` 裁切单帧）、`effect/story/ef_adv_tap/*` 与 `gamedata/*`；
     - **可选 Live2D 试播增强**：主仓已在隔离路径 `tools/bin/live2d-cubism-core/` 备有闭源 Cubism Core，可在预加载桥 `StudioDocument.hasModelEngine()` 按需探测，若可用则在 `/_story-studio/Core/live2dcubismcore.js` 动态映射；缺失时与 Android 版一致优雅降级为无 Live2D 模型试播；
     - **桌面导出桥（`StudioDocument`）**：通过 `preload` 暴露 `hasModelEngine()`、`back()`、`start()`、`add(base64Part)`、`choose(fileName)`，调 Electron 原生 `dialog.showSaveDialog` 原子写入 `.json`/`.studio`/`.zip` 替换包与还原包。

---

### 4.9 内容拓展包体系（活服式活动与角色持续更新）

原版 Android 离线客户端按“2017–2024 静态历史封存”设计，每次追加活动或角色都必须重编 `MCATBIN1` 主数据并重签 APK，且新战斗机制受制于闭源 `libmadomagi_native.so`。Windows 路线一在 `packages/expansion-loader/` 中将**“活服时代的定期活动更新与角色更新”**抽象为一等公民——**内容拓展包（Expansion Pack）**，支持玩家直接将独立目录或 `.zip` 放入 `user-data/expansions/` 后在启动器勾选启用，实现零重编译热插拔。

#### 4.9.1 标准内容拓展包目录结构（最大能力超集，模块按需可选）

**只有根目录的 `expansion.json` 为必填项**，`data/` 下的各领域文件、`assets/` 与 `scripts/` 均按需提供。一个涵盖全部能力的完整拓展包结构如下：

```text
user-data/expansions/ep-2026-summer/
├── expansion.json              # [必填] 清单元数据：id、version、minHostVersion、contentType、capabilities、dependencies、idRanges、provides、grants
├── data/                       # [可选] 增量主数据（Append-only，仅新增条目，不覆盖原版实体；每个文件均独立可选）
│   ├── calendar.json           # [可选] 新增活动排期与卡池排期（支持延续至 2024-08-01 之后，或独立分组激活）
│   ├── announcements.json      # [可选] 活动公告与首页横幅
│   ├── charas.json             # [可选] 新角色 / 卡片 / 精神强化树 / 技能 artList / Live2D 列表
│   ├── pieces.json             # [可选] 独立新增的记忆结晶
│   ├── costumes.json           # [可选] 为既有或新增角色追加的新衣装
│   ├── stories.json            # [可选] 独立 ADV 剧情、个人剧情或登录剧情
│   ├── gacha.json              # [可选] 新 UP 扭蛋池、概率表、保底与调整屋币配置
│   ├── shop.json               # [可选] 活动兑换商店与新道具
│   └── event.json              # [可选] 复用 DAILYTOWER / TOWER / BRANCH / TRAINING / WITCH 等活动引擎的配置与 waveList
├── assets/                     # [可选] 挂载至 VFS 第 1 层：立绘、横幅、Live2D、SD 动画、ADV 剧情 JSON 及普通 .ogg/.mp4 媒体
└── scripts/                    # [可选] 仅当包含原版未实现的新战斗机制或新活动路由时提供
    ├── battle-effects.js       # 向 battle-core 注册自定义 effectCode 或战斗生命周期钩子
    └── routes.js               # 可选自定义活动 API 路由（限定挂载于 /magica/api/expansion/<id>/*）
```

> **媒体制作减负**：依托 `packages/media-runtime/` 与 `packages/stage-live2d/`，拓展包作者可直接使用标准 **PNG、`.ogg`/`.wav`/`.mp3`、`.mp4`/`.webm`、Cubism 4 `.model3.json` 与明文 ADV JSON**，无需逆向封包原版 CRIWARE `.acb`/`.awb`/`.hca`/`.usm`。

#### 4.9.2 局部拓展包支持：声明式能力、缺失降级与跨包校验

实际社区更新往往仅包含部分内容（如纯新角色包、纯剧情包、纯活动无商店包、纯高清立绘/语音外观包、或仅追加新衣装/记忆结晶的小包）。`packages/expansion-loader/` 通过四条机制原生支持任意子集组合：

1. **能力声明与按需激活**：
   - `expansion.json` 显式声明 `capabilities`（如 `["assets"]`、`["charas", "stories", "assets"]`、`["event", "gacha"]`）与 `provides` 文件映射；加载器仅激活已声明模块的合并管线，未声明模块直接 No-op 跳过，绝不报错。
   - 若仅含 `assets`（及纯文本/字幕替换）且不新增任何持久化实体 ID，自动判定为 `contentType: "cosmetic"`（不锁档、可无损导回 Android）；启动器管理页直接按 `capabilities` 渲染能力标签（`[角色]` `[剧情]` `[活动]` `[卡池]` `[商店]` `[外观]` `[脚本]`）。
2. **缺失联动模块的优雅降级与默认入口**：

| 拓展包省略的模块 | 运行时处理策略 |
| :--- | :--- |
| **有活动，但无新商店（无 `shop.json`）** | `event.shopId` 置空/为 `0`，沿用 `1.7.7` 已验证的 `dailyTowerShopLink` 守卫逻辑自动隐藏活动页商店入口，奖励由首通/掉落/任务发放 |
| **有新角色 / 记忆 / 衣装，但无卡池与商店** | 通过 `expansion.json` 的 `grants` 字段声明获取途径：①首次启用时经幂等回执从**礼物箱一次性发放**；②并入**常驻池 / 通用调整屋商店**；③设为**全解锁档自动拥有**并支持存档编辑器添加 |
| **有独立剧情（`stories.json`），但无活动/战斗** | 自动注册至 **「档案 → 剧情回放（拓展分组）」** 或登录剧情队列，纯 ADV 阅读，不要求伪造战斗关 |
| **有内容，但无排期（无 `calendar.json`）** | 不修改内容时钟上限，自动视为**常驻开放**或挂载至启动器 **「拓展更新（Expansion）」** 快捷入口 |
| **无公告 / 无横幅（无 `announcements.json`）** | 跳过公告与横幅合并，启动器卡片直接展示 `expansion.json` 中的名称与简介 |
| **无自定义脚本（无 `scripts/`）** | 100% 纯数据驱动，复用原版活动引擎与 `battle-core` 既有技能原子，零脚本开销 |

3. **跨包依赖（`dependencies`）与启动前静态外键校验**：
   - 允许将“角色包 A”与“活动包 B”拆开发布：包 B 在 `expansion.json` 声明 `dependencies: [{ id, version }]`，`CatalogMerger` 按拓扑序合并，启动器自动联动提示启用/阻断误卸载被依赖包；
   - 合并完 `基准 MCATBIN1 ∪ 已启用拓展包` 后立即执行外键完整性检查（核验 `gacha` 引用的 `cardId`/`pieceId`/`itemId`、`event` 引用的 `shopId`/`sectionId`/`questBattleId`/`rewardCode` 全部闭合），发现断链在启动器阶段直接定位报错，绝不带病进游戏。

#### 4.9.3 运行时加载与增量合并管线

```mermaid
flowchart LR
    Base["基准 MCATBIN1 主数据<br/>(只读冻结对象)"] --> Merger["CatalogMerger<br/>(拓扑依赖合并 + ID 区间与外键校验)"]
    Packs["槽位绑定的拓展包列表<br/>(user-data/expansions/*.zip)"] --> Validator["expansion.json 能力/依赖/版本校验"]
    Validator -->|"按 capabilities 激活"| Merger
    Validator -->|"含 assets/announcements"| VfsMount["VFS 第 1 层资产挂载<br/>(assets/ + 公告/横幅合并)"]
    Validator -->|"含 scripts"| EffectReg["battle-core 插件注册<br/>(registerArtEffect / 回合 Hook)"]
    Merger --> Svc["MagiaOfflineService 派生目录<br/>+ 按需延伸的内容时钟与缺失模块降级"]
```

核心扩展点设计：
1. **高段位 ID 命名空间防撞车**：强制校验所有拓展包仅可在预留高段位区间声明实体 ID（建议约定：角色 `charaId >= 9000`、卡片 `cardId >= 90001`、记忆结晶 `pieceId >= 90001`、活动 `eventId >= 90000`、卡池 `gachaScheduleId >= 90000`、道具 `itemId` 强制带 `EXP_<PACKID>_` 前缀），启动期发现任意两包 ID 重叠立即拦截报错。
2. **时间线自然延续与“拓展更新”分组**：
   - 将原 `content-clock.js` 中写死的 `2024/07/31 14:59:59` 上限改为可配置（未启用含排期的拓展包时保持原版上限；启用后上限自动延伸至已装载拓展包的最晚结束日期）；
   - 同时在 `launcher-ui` 历史日历中单列**“拓展更新（Expansion）”**分组与四轴覆写选项，让玩家既可以按时间线逐期体验，也可以一键直达某期新活动或常驻无排期拓展内容。
3. **两层新角色战斗逻辑支持**：
   - **纯数据组合（覆盖 ~90% 新角色）**：直接通过 `data/charas.json` 复用原版全部 `artList` 技能原子（`verbCode`/`effectCode`）即可零代码驱动新角色的行动盘、Connect、Magia、Doppel 与精神强化；
   - **脚本扩展（跨时代新机制）**：`packages/battle-engine/core/` 暴露受控注册接口 `registerArtEffect(effectCode, handler)` 及战斗生命周期钩子（`onBattleStart`、`onWaveStart`、`onTurnStart`、`onDiskSelected`、`onBeforeDamage`、`onAfterDamage`、`onConnect`、`onMagiaCast`、`onUnitDeath`、`onTurnEnd`），允许拓展包以纯 JS/TS 安全实现全新战斗机制，并复用同一套 `verify-battle-contract.mjs` 做自动化测试。

#### 4.9.4 槽位级绑定、防炸档与 Android 存档互通边界

为彻底避免“玩家抽了拓展包新角色/新道具并存盘，事后卸载拓展包导致读取崩溃”的经典 Mod 隐患，`slot-store` 强制执行以下三条防线：
1. **槽位级独立绑定**：`user-data/slots/<slotId>/slot.json` 显式持久化 `enabledExpansions: [{ id, version, contentType: "cosmetic" | "gameplay" }]`。原版纯净槽位与启用了内容拓展包的槽位完全隔离，互不影响。
2. **缺失拓展包启动前拦截**：进入带 `gameplay` 拓展包记录的槽位前，主进程先核对 `user-data/expansions/` 中对应 `id` 与最低兼容版本是否齐全；若缺失，启动器拒绝强行启动并弹出恢复提示（仍允许只读导出备份），绝不让原版逻辑把未识别的实体静默写坏。
3. **Android 存档互通清晰划界**：
   - **纯净槽位**与**仅启用 `cosmetic`（立绘/音频/翻译替换）拓展包的槽位**：存档数据结构与原版 100% 一致，可随时导出为 `MagiaOfflineSlotArchive/v1` ZIP 无损导回 Android 客户端；
   - **启用了 `gameplay`（含新角色/新道具/新活动 ID）拓展包的槽位**：导出清单自动附加 `modded: true` 与 `requiredExpansions` 元数据，明确标识仅限安装相同拓展包的 Windows 环境导入，防止误导回原版 Android 造成损坏。

---

### 4.10 资源下载、验签与更新子系统（面向用户分发）

为了支持将本项目作为轻量化 Windows 安装包/便携包分发给普通玩家（主程序包仅包含代码，不含十余 GB 闭源媒体包），`packages/resource-downloader/` 继承原 Android `patch/` 中久经考验的下载可靠性设计，同时彻底去除 Android JNI、独立进程与历史代际包袱，以纯 Node.js（零 C++ 原生依赖）统一承接**首次基础资源获取、本地已有包导入、客户端版本检查、以及内容拓展包一键下载/更新**四大场景。

#### 4.10.1 保留与精简边界对比（Android 51 类 → Windows 轻量纯 TS 模块）

| 能力维度 | 原 Android 实现 | Windows `resource-downloader` 重构方案 |
| :--- | :--- | :--- |
| **多源镜像选路与反限速** | `CNMirrors`、`CNUpdateSources`、`CNR2Resources`（256KB 竞速 + 失败冷却） | **完整保留**：支持多镜像配置（R2 / GitHub Release / 自建静态源），启动前做 256KB 并发测速选线、失败自动冷却切换与“单线程可靠模式”开关 |
| **分块校验与断点续传** | `CNChunkedDownload` + `ChunkManifest`（16 MiB 分块 MD5 + `.part` 持久化） | **完整保留**：基于 Node.js `undici`/HTTP Range 并发分块，16 MiB 块校验通过才写入主 `.part` 并记录状态，断网/关闭重启零字节浪费；默认无需再维护双 TLS `aria2c` 独立工作进程（预留可选外接 `aria2c.exe` 扩展点） |
| **密码学验签与防篡改** | `CNSignedClientUpdate` / `CNSignedResourceUpdate`（3072-bit RSA-SHA256） | **完整保留且大幅简化**：直接用 Node.js 内置 `node:crypto` 校验客户端更新清单、资源包清单与官方拓展包索引的 RSA-SHA256 / Ed25519 签名 |
| **大包落盘与安装事务** | `CNArchiveInstallTx` + `libarchive.so` JNI 解压数十万文件 + `CNHotUpdateTx` 四阶段事务 | **降维优化（免解压入库 + 配套锁）**：由于 Windows `web-middleware` 支持 **ZIP 中央目录只读虚拟挂载**，13 个基础大包、第 2 项全量脚本包（兼容 `full104` 与 `full105`）、`Pack17`、`Pack18` 与拓展包 `.zip` 下载完后仅需做**整包 SHA-256 + ZIP 结构预检 + 原子 `rename` 移入 `runtime-assets/external-packs/` 或 `user-data/expansions/`**；同时内置第 16 项 `JSxx` 与第 18 项 `Packxx`（`1.8.2` 对应 `JS101 / Pack68`，`source_commit: ae285d07...`）的同代 `source_commit` 配对校验（严禁混装）并自动解封上游 `*-import.zip` 三件套封套 |
| **历史溯源账本与后量子草稿** | `CN166`~`CN177Origin`、`prior-installed/`、`return-*`、未启用的 `CNOrdinary*` Android 双签安装会话 | **彻底移除**：Windows 客户端从全新清晰的版本清单起步，无需兼容 Android 历史升级包袱 |

#### 4.10.2 四大核心用户工作流

1. **首次启动资源向导（First-Run Onboarding）**：
   - 检测 `runtime-assets/` 与 `external-packs/` 资源完整度（区分“基础可玩层：主数据 + 前端 + 图标”与“完整媒体层：13 大包 + Pack17/18 语音/立绘/Live2D/视频”）；
   - 允许玩家按需勾选（例如先下基础层秒进游戏，语音包与电影包后台按需补下或随时手动续下），展示实时速度、剩余空间预检、单包进度、当前线路与切换按钮。
2. **本地已有包一键导入（防重复下载）**：
   - 支持玩家直接拖入本地已下载的 APK / `cn_base_*.zip` / `Pack17` / `Pack18` / 官方 `*-JSxx-import.zip` & `*-Packxx-import.zip` 三件套封套或已有 Android 备份目录；
   - 自动按 SHA-256 与配套版本清单识别槽位与完整性（封套自动校验并提取内层载荷 ZIP），合法包直接原子入库或建立只读索引，跳过对应网络下载。
3. **客户端应用更新检查（只提示、用户同意后下载）**：
   - 严格沿用 Android 端“发现与用户同意分离”原则（`CNOptionalUpdates` 理念）：启动时异步检查签名 `client-win.json`，仅在展示确切版本号与更新日志并经玩家确认后才下载校验新版本便携包/安装包，绝不静默后台强更。
4. **内容拓展包（Expansion Pack）拉取与校验**：
   - 对接 [4.9 节](#49-内容拓展包体系活服式活动与角色持续更新) 的拓展包索引，支持通过同一套分块续传 + 哈希/签名校验引擎一键下载、更新、校验与启用新的活动/角色拓展包。

---

## 5. 分期里程碑路线图（M0–M5）与验收标准

| 里程碑 | 周期参考 | 核心交付内容 | 明确验收标准（Definition of Done） |
| :--- | :--- | :--- | :--- |
| **M0：工程脚手架与资产导入** | 第 1 周 | 初始化 Monorepo 目录结构与 `.gitignore`；迁移 `offline/src/` 与可移植单测；编写 `tools/import-android-assets.mjs` 从 `MAGIA_android_1.7.7`（或封版终版）自动提取并校验资产；搭起最小 Electron 壳（`shell.html` 双层骨架 + `preload` 同步 `CNOfflineHost`） | ① `npm test` 跑通全部原离线可移植单测；<br>② 一条命令完成资产初始化且 `git status` 零污染；<br>③ `npm run dev` 弹出 Electron 窗口并在 2 秒内进入 `#/MyPage` |
| **M1：全非战斗界面 + 中间件 + 存档/日历闭环** | 第 2–4 周 | 完整迁移 `patch/` 15 项 Web 内存补丁（`web-middleware`，含 ZIP 虚拟挂载）；实现 `slot-store`（含 `MagiaOfflineSlotArchive/v1` 导入导出及 `enabledExpansions` 槽位字段预留）；预留 `expansion-loader` 与 `resource-downloader` 的本地包扫描/校验/导入底座；适配 `launcher-ui`（原 `overlay` 历史日历与四轴活动覆写）；打通 `uv` 拉起原生 Python `save-editor` | ① 标题页、主页、抽卡、魔法少女列表、强化/觉醒/魔力解放、记忆结晶、编队、商店、礼物箱、任务、巡逻、图鉴、公告全部零 Console 报错可交互；<br>② 导出纯净存档 ZIP 可通过 `magiasave` 严格校验并无损导入 Android 版；<br>③ 支持拖入本地 APK/ZIP 资源包自动识别校验并免解压挂载；历史日期推进（`+1`）与多槽位冷切换无异常 |
| **M2：音视频 + Live2D 看板 + 精神强化盘 + 在线下载器** | 第 5–7 周 | 接入 `media-runtime`（`.acb/.awb/.hca` 四轨无缝音频 + `.usm` 视频，兼容 `.ogg`/`.mp4`）；实现 `stage-live2d`（`changeBg` + Cubism 2/4 看板/换装/触控/口型同步 + `ArchiveCaption` 中文避头尾排版）；实现精神强化盘 Canvas 交互视图；完成 `resource-downloader` 多源竞速、16 MiB 分块续传、签名验真与首次启动下载向导 UI | ① 首次启动新用户可通过内置下载器断点续传并校验补齐基础资源包（支持换线、暂停、单包重下）；<br>② 资源就绪后主页/商店/图鉴背景、BGM 无缝循环、语音、Live2D 看板及中文字幕排版正常；<br>③ 可在精神强化盘界面正常缩放选点并提交解锁 |
| **M3：完整 ADV 剧情播放器** | 第 8–9 周 | 实现 `story-engine`，支持 `scenario_{1..6}`、`oneShot`、分支选项、全语音同步、自动/快进/跳过及 StoryLog 对话回看 | ① 随机抽测主线一/二部、角色个人剧情、活动剧情与 Scene0 剧情全部完整播放并正确写入 `userQuestAdventureList`；<br>② 中文姓名框/正文框无截断重叠 |
| **M4：战斗引擎内核 + 战术舞台** | 第 10–15 周 | 对照 `libmadomagi_native.so` `Qb*` 符号实现确定性 `battle-core`（含 `registerArtEffect` 与回合生命周期钩子注册表）；搭建九宫格战术 `battle-stage`；补齐高频活动节点地图（分支/讨伐/Puella/Scene0） | ① `tools/verify-battle-contract.mjs` 通过主线/高难/镜层/百祸/歼灭战/团体战/魔女之夜全模式入场→结算回归；<br>② 玩家可手打/自动完成真实关卡并正常弹出 `QuestResult` 拿到奖励与三星；<br>③ 中途关闭窗口重启可断点续战 |
| **M5：演出升级、拓展包生态与面向分发打磨** | 持续迭代 | `.ExportJson` 角色/魔女 SD 骨骼动画、Magia/Doppel 影片与 Cut-in、扭蛋/觉醒演出；交付启动器**内容拓展包管理器**与官方模板示例包（含新角色+新卡池+新活动+新剧情）；接入签名客户端版本检查与拓展包在线拉取、键鼠快捷键、4K 清晰度与 Windows 便携包发布 | ① 战斗内呈现真实 SD 小人动作与必杀演出；<br>② 可通过内置下载器一键拉取/启用示例拓展包体验新活动与新角色完整闭环，卸载后缺失拦截正常；<br>③ 客户端签名更新检查与独立 Windows 便携分发包验收通过 |

---

## 6. 逆向参考策略、风险矩阵与首周开工清单

### 6.1 高效利用 `libmadomagi_native.so` 做逆向蓝图（含 `reverse/` 已有成果索引）

`E:\Users\moonfire\OtherProjects\MAGIA_android_1.7.7\magireco-legacy-client-1.7.7-b1713001071\lib\arm64-v8a\libmadomagi_native.so`（与 1.7.4 逐字节一致）已在独立逆向工作区 **`E:\Users\moonfire\OtherProjects\reverse`** 中通过 **IDA Pro 9.5 + Hex-Rays ARM64** 完成全量持久化分析（`libmadomagi_native.i64`，73,379 函数 / 184,841 命名符号），并全量分类导出 22,619 个目标符号（`output/symbols_m4.json`）与 15 个可复用 IDAPython 脚本（含 `scripts/ida_decompile_batch.py`）。

当前 4 大逆向领域的完成状态与后续按需提取计划如下：

| 蓝图项 | 符号类别与数量 | 当前进度 | 产物位置与对应里程碑 |
| :--- | :--- | :---: | :--- |
| **3. 战斗引擎 `Qb*`** | `qb`（14,727 符号） | **已完成（源码级 100%）** | `reverse/docs/M4_BATTLE_{ENGINE_REVERSE,LONGTAIL,PRESENTATION,LOGIC_PRESENTATION_BRIDGE}_SPEC.md` + 28 份反编译源码（`01_`–`26_`）+ 10 份常量/虚表 JSON；直接支撑 **M4 & M5** |
| **1. 指令契约 `web::*`** | `web`（688 符号：`SceneCommand`/`DataCommand`/`DisplayCommand`/`WebView`） | **已完成（源码级 100%）** | `reverse/docs/M2_WEB_COMMAND_BUS_SPEC.md` + `web_command_table.json`（177 码全真值表）；已于 **M2** 落地 |
| **4a. 精神强化盘** | `emotion`（219 符号：`EmotionBoardView`/`EmotionBoardPoint`） | **已完成（源码级 100%）** | `reverse/docs/M2_EMOTION_BOARD_SPEC.md` + `emotion_board_constants.json`（230 角色树验证）；已于 **M2** 落地 |
| **2. ADV 剧情引擎 `Story*`** | `story`（4,061 符号：`StoryDataParseJson`/`StoryTurnManager`/`StoryCharaUnit`/`StoryMessageUnit`/`StoryLogUnit`/`StoryCharaLive2DSprite`） | **已完成（源码级 100%）** | `reverse/docs/M3_STORY_ADV_ENGINE_SPEC.md` + `story_json_schema.json`（14,233 份语料对拍）；已于 **M3** 落地 |
| **4b. 活动节点地图** | `event_map`（2,140 符号：`SingleRaid*`/`Dungeon*`/`StoryRaid*`/`puellaHistoria::*`/`ScenarioPageView`） | **已完成（源码级 100%）** | `reverse/docs/M4_EVENT_MAPS_AND_SCENES_SPEC.md` + `event_map_contracts.json`（40 指令 / 9 层 / 8 家族）+ `MAGIA_1.7.4_IMPLEMENTATION_NOTES_AND_DEFECTS.md`；支撑 **M4.3** |

### 6.2 关键风险与缓解对策

| 风险项 | 影响 | 缓解对策 |
| :--- | :--- | :--- |
| **原前端 2017 年代 `-webkit-` CSS 与触摸逻辑** | 按钮无响应、渐变失效或滚动异常 | Electron 锁死 Chromium 版本；延续 `isBrowser` 路径保持 `cgti="click"`；对 `QuestBattleSelect.css` 等已知问题在 `web-middleware` 统一修正 |
| **Live2D Cubism 2 与 Cubism 4 双版本并存与 SDK 许可** | 早期模型无法用 Cubism 4 渲染；Cubism Core 闭源不可再分发源码 | 渲染层同时集成 Cubism 2/4 适配器；遵循 Live2D 官网协议以独立可替换运行库方式引入，不混入 GPL 源码树 |
| **外部大包解压后数十万小文件拖垮 Windows 磁盘** | 拷贝/杀软扫描极慢、占用数十 GB 簇空间 | `web-middleware` 支持 **ZIP 中央目录只读虚拟挂载**，玩家直接把 13 个基础大包 + Pack17/18 原样放进 `runtime-assets/external-packs/` 即可秒级索引读取 |
| **战斗数值/状态机与原版细微偏差导致 `settlement.js` 拒收** | 战后无法结算或报错 | 逻辑内核脱离 UI 编写，`tools/verify-battle-contract.mjs` 用真实 `catalog` 对所有战斗模式执行自动化契约校验，严格对齐 `settlement.js` 校验断言 |
| **GPL-3.0 与原游戏版权资产混杂** | 仓库体积爆炸及法律合规风险 | `.gitignore` 强拦截 `runtime-assets/`、`user-data/`、`*.apk`、`*.zip`、`*.so`；脚本只做本地单向提取，绝不将闭源资源提交至源码仓 |

### 6.3 首周立即可执行清单（M0 开工步骤）

在当前目录（`E:\Users\moonfire\OtherProjects\MAGIA-1.7.4`）确认本设计后，可立即按以下 5 步启动 M0：

1. **初始化仓库骨架**：创建 `package.json`（npm workspaces）、`tsconfig.base.json`、严格 `.gitignore` 及 `apps/desktop`、`packages/*`、`tools/` 目录框架。
2. **编写资产提取脚本 `tools/import-android-assets.mjs`**：一键从 `E:\Users\moonfire\OtherProjects\MAGIA_android_1.7.7`（或上游封版终版）复制/链接：
   - 开源业务代码 → `packages/offline-core/vendor-src/`、`packages/launcher-ui/`、`packages/save-editor/magiasave/`；
   - 运行资产 → `runtime-assets/`（APK 内 `catalog.json`、`calendar.json`、`frontend/`、`shared-localization/`、`fonts/` 及 `offline/data/`、`frontend-supplement/`、`save-editor/assets/`），并校验 SHA-256。
3. **跑通离线核心基线测试**：在 `packages/offline-core/` 下直接运行迁移过来的 43 套可移植单测，建立回归基线。
4. **搭建 Electron 双层宿主（`apps/desktop`）**：将先前验证通过的 `win-host` 逻辑升级为 Electron 主进程 + `preload.js`（`ipcRenderer.sendSync` 同步 `CNOfflineHost`）+ `shell.html`（底层占位舞台 + 顶层透明 `gameFrame`）。
5. **实机验收 M0**：启动桌面应用，确认标题页 → 主页 → 抽卡 → 魔法少女列表 → 商店 → 历史日期 `+1` → 存档落盘全流程在独立 Electron 窗口中流畅运行，随后正式进入 M1 的 15 项中间件补丁迁移与存档编辑器集成。

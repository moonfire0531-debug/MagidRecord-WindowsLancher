# 第三方组件声明（THIRD-PARTY NOTICES）

本文件登记**由本项目加入**、随产物一同分发、且**不属于原包版权方**的第三方文件。

`assets/`、`lib/`、`res/` 中的材料按各自实际来源、修改记录和适用许可确定归属。
基础 APK 本身可能已包含原游戏内容、上游软件及汉化或项目修改；来自某个基线，
或与公开中文化 1.1.9 的成员字节相同，只证明传递关系，不证明是未修改的官方原版。
下面登记已识别的自由软件、字体及其他项目加入材料；实际贡献与素材边界另见
`LICENSE.additional-terms` 第 3 条及 `docs/distribution-rights.md`。

> **判据**：`assets/` 或 `lib/` 下的文件，只要**不来自基础 APK**，就必须在这里有一条。
> `tools/check-third-party-notices.py` 在 CI 里按 `baseline/baseline.json` 核对——
> 清单里 `kind=add` 或标为非原包的二进制，一个都不许缺条目。

---

## libaria2c（`lib/arm64-v8a/libaria2c_ossl.so`、`lib/armeabi-v7a/libaria2c_ossl.so`、`lib/arm64-v8a/libaria2c_gnutls.so`、`lib/armeabi-v7a/libaria2c_gnutls.so`）

| | |
|---|---|
| 软件 | aria2 —— The high speed download utility，v1.37.0，编译为**进程内共享库**（ET_DYN），**双 TLS 后端** |
| 版权 | Copyright (C) 2006, 2019 Tatsuhiro Tsujikawa |
| 许可 | **GNU General Public License v2 或（由你选择）任何更新版本**；openssl 组附 OpenSSL 链接例外；gnutls 组额外静态链入 LGPL 组件（见下） |
| 上游源码 | <https://github.com/aria2/aria2>，tag `release-1.37.0` |
| 怎么来的 | 2026-10-04 重建（实际 run `37206999988`，源码 `c57ee511`）用 Android NDK r25c（clang 14.0.7）交叉编译。**两个 ABI 均 minSdk 21**：armv7 用 `-D_LIBCPP_HAS_NO_OFF_T_FUNCTIONS` + `compat_arm.c` 消除 libc++ 对 fseeko/ftello（32 位 bionic 为 API24）的引用，动态符号表对 API21 零缺口。openssl 组 TLS=OpenSSL 1.1.1w；gnutls 组 TLS=GnuTLS 3.8.3 + nettle 3.9.1 + GMP 6.3.0。共同静态依赖 libxml2 2.9.14 / zlib 1.3.1 / sqlite3 3.44.2 / libssh2 1.11.0。`-fvisibility=hidden` + `-Wl,-Bsymbolic` + version script 只导出 4 个 JNI 入口（`JNI_OnLoad` / `nativeStart` / `nativeIsRunning` / `nativeWaitStopped`，`@@CNARIA2LIB_1.0`），TLS 库符号**零泄漏**；`-Wl,-z,max-page-size=16384` 使 LOAD 段 `p_align=0x4000`，4KB/16KB 页设备通吃。NEEDED 仅 liblog/libdl/libm/libc。本次实际源码及构建清单见 `third-party/source/`，结构对拍与 API21／16K 自检均通过 |
| sha256 | `libaria2c_ossl.so`（arm64-v8a）= `c96d244118d920d8f7f2691611d865aa7495ca27562889a8fd130b9fea72ceb7`<br>`libaria2c_ossl.so`（armeabi-v7a）= `e3c2f1ed70942fa6a636f109104bfa16ac711cde93b1223c6bb79200a1a165ba`<br>`libaria2c_gnutls.so`（arm64-v8a）= `0124b5199efeda5e1cf2560b8ccb903ffda36eeee703fcabfbc5e24f2a31ff0e`<br>`libaria2c_gnutls.so`（armeabi-v7a）= `662d2a5d7f6c40acdebcb1e0f50f73cf04758b09f425002640a6d647d7a03775` |

**用途**：进程内 aria2 下载引擎（备用，或构建期选择作为主引擎）。**两组一起打包**
（文件名/SONAME 各异，bionic 按 SONAME 去重，故必须是重链产物而非 cp 改名）。
默认加载 openssl 组；`Aria2EngineFailover` 的 dead-man's switch 在**原生崩溃**（进程死、
armed 标记留在盘上）或**加载期失败**时自动换到另一组，连续 4 次死亡后放弃、回退
自建引擎。控制面是 loopback JSON-RPC，aria2 以线程跑在调用进程内。经
`System.loadLibrary` 由 linker 加载（落点在只读 nativeLibraryDir），**无 exec**——
绕开 Android 10+ 的 SELinux W^X 闸与 16KB 页对齐限制（与 libarchive 同思路）。

> **运行结构变化（2026-08-16）**。旧版使用 Zackptg5 的预编译 aria2c 可执行
> 文件并以独立子进程运行，后来改为进程内 JNI 共享库，旧的两个 exec 二进制已删除。
> 是否构成同一组合程序，须结合调用方式、通信内容及实际耦合判断；同进程或
> 独立进程本身都不单独决定聚合边界（见 [GNU FAQ](https://www.gnu.org/licenses/gpl-faq.en.html#GPLPlugins)）。
> 本项目受 GPL 覆盖的自有贡献按 GPLv3 分发；aria2 的 GPLv2-or-later 条款允许选择 GPLv3。
> aria2 源码所载 OpenSSL 例外适用于其授权范围内的代码，不自动代替其他贡献者对
> JNI 胶水或宿主代码的许可。GnuTLS/nettle/GMP 须按各自适用的 GPL/LGPL 条款履行
> 源码等义务；本次网络交付提供完整对应源码与必要重建输入，不以书面要约代替。
> 原游戏引擎及素材不会因此获得 GPL 再许可。

### 独立下载宿主（后续构建）

新代码通过 `CNAria2WorkerProvider` 在私有 `:cnaria2worker` Android 进程加载上述四份库；游戏进程只传递启动参数、运行状态和停止等待时间，文件传输继续使用既有 loopback JSON-RPC。专用进程的 Application 不加载原游戏引擎、不运行游戏安装器；普通游戏入口保留原启动行为。源代码、两组 TLS 后端、断点续传、取消与线路规则均保留。公开 1.1.9 的 APK 未因许可补充包改变运行架构；新架构须经对应 APK 实机验收后才作为新版交付。

项目自有代码的引擎组合许可例外见 `LICENSE.additional-terms` §6；其范围不包含 aria2 等第三方代码。独立宿主仍按 aria2 适用 GPL 条款交付全部对应源码与构建材料，不将独立进程当作免除源码义务的理由，也不将该例外当作原游戏素材授权。

### OpenSSL 链接例外

openssl 组（`libaria2c_ossl.so`）**静态链入** OpenSSL 1.1.1w。aria2 的源码文件头
带有作者给出的例外（见 `release-1.37.0` 的 `src/*.cc` 头部，原文）：

> In addition, as a special exception, the copyright holders give permission to
> link the code of portions of this program with the OpenSSL library under
> certain conditions as described in each individual source file, and distribute
> linked combinations including the two. You must obey the GNU General Public
> License in all respects for all of the code used other than OpenSSL.

上述例外允许在其适用范围内链接 OpenSSL；项目 JNI 胶水和宿主的相应贡献，
仍须依据各自权利人已经给出的许可判断。没有单独写出的例外不自动证明不兼容：
作者自行以 GPL 发布并专门设计与相应设施工作的代码，可能存在隐含例外，
GNU FAQ 同时建议明确表达。此类判断须由具体发布与设计事实支持，不能替其他
作者增授权限（见 [GNU FAQ](https://www.gnu.org/licenses/gpl-faq.html)）。

### GnuTLS 组（LGPL 组件）

gnutls 组（`libaria2c_gnutls.so`）的 TLS 路径 100% 走 **GnuTLS 3.8.3**，静态链入
**GnuTLS 3.8.3（LGPL-2.1-or-later）+ nettle 3.9.1（LGPL-3.0-or-later）+ GMP 6.3.0
（LGPL-3.0-or-later 与 GPL-2.0-or-later 双许可）**（内嵌的 libcrypto 1.1.1w 仅供
libssh2 的 SFTP 原语，非 TLS 路径）。静态链接 LGPL 库进 GPLv3 工作是许可的；
LGPL 第 4(d) 条要求的「可重链对象/源码」与本项目对 aria2 的对应源码义务
（下方）合并履行——交付必须包含全部静态链入组件、补丁及可整体重建的脚本；发布前逐项核验。

**本地补丁**（F-024）：`tools/aria2/patches/0001-console-android-log-sink.patch`
把 aria2 控制台输出对象换成 Android log sink（直进 logcat，不再重定向宿主进程
fd 1/2）。改动仅限 `src/console.cc`，由编译期 `-DANDROID_LOG_SINK` 宏激活；
构建脚本 `tools/build-aria2.sh` 幂等应用并自检 sink 已编入。对应源码义务里，
这份补丁随本仓库交付。

### 对应源码交付与版本覆盖

2026-08-17 的原始 `aria2c-so.zip` 构建归档及原脚本未保留；不再宣称该原始归档可索取或可逐位复现。现存重建配方与原始存档分别标示。

原压缩包或脚本原件未保留，本身不证明完整对应源码缺失。后续归档可以补交旧版材料，前提是包含该版本实际对应的源码、修改及必要构建信息；GPL 不普遍要求重建产物的哈希逐字节相同（见 [GNU FAQ](https://www.gnu.org/licenses/gpl-faq.en.html#MustSourceBuildToMatchExactHashOfBinary)）。现有交付清单明确绑定 2026-10-04 重建的四份 aria2 库；对其他旧库的覆盖仍待核对对应关系，确认完整后可由新版归档一并交付。既有书面要约按其适用条款继续履行。

`tools/build-aria2.sh`、`tools/aria2/` 和 `.github/workflows/build-aria2.yml` 是重建配方。新的构建保留 aria2 1.37.0、OpenSSL 1.1.1w、GMP 6.3.0、nettle 3.9.1、GnuTLS 3.8.3、libxml2 2.9.14、libssh2 1.11.0、sqlite3 3.44.2、zlib 1.3.1 的全部源码归档及原许可，JNI 胶水、兼容代码、链接配置、Android log sink 补丁、NDK 身份、构建脚本、源码输入及四份产物 SHA-256。

新版本采用 GPLv3 §6(d) 的网络交付方式：公开 APK 同页提供 `magireco-legacy-client-<版本>-corresponding-source.zip`，入口是 [个人公开发布页](https://github.com/HiiragiNemu/ProgettoMagius-1/releases/latest)。此 ZIP 必须包含自有补丁及工具的实际受审源码、对应 aria2 重建输入和二进制摘要、其他必需依赖与构建说明。维护仓私有化后仍可匿名下载；不能只链接到私有维护仓、组织仓、短期 Actions artifact 或上游首页。

**发布闸门**：源码 ZIP 通过成员摘要核验，aria2 的四份实际 APK 库与源码构建清单逐一匹配，才允许分发新 APK。未完成重建和验收的候选不记为已交付；构建配方相似或功能摘要相同不证明旧二进制的对应源码已经恢复。

本声明仅登记组件许可及交付事实。aria2 的 [上游源码](https://github.com/aria2/aria2) 和 OpenSSL 例外不授予原游戏代码、引擎或素材的再许可权；组合分发权利仍需另行核定。

---

## libarchive（`lib/arm64-v8a/libarchive.so`、`lib/armeabi-v7a/libarchive.so`）

| | |
|---|---|
| 软件 | libarchive 3.7.4 的 JNI 封装（进程内解压 zip） |
| 版权 | Copyright (c) 2003-2024 Tim Kientzle 及 libarchive 贡献者 |
| 许可 | **BSD 2-Clause License**（与 GPLv3 兼容，无 copyleft / 无静态链接义务） |
| 上游源码 | <https://github.com/libarchive/libarchive>，tag `v3.7.4` |
| 交叉编译 | 两份实际库与 2026-08-20 CI 重建提交 `770a23fa3e1c26af37068660d460f805d14ff73d`、公开源码提交 `a909fc537e9307a6364f159aad9dc9f7a58560e0` 的相应 Git blob 一致，SHA-256 见下表。对应 `tools/build-libarchive.sh` 构建双 ABI `arm64-v8a / armeabi-v7a`，minApi 21；使用 NDK **clang++ C++ 驱动及 `-static-libstdc++`**，共同编译 `archive_jni.cpp`、`archive_core.cpp` 并静态链入 libarchive 3.7.4 与 zlib 1.3.1，包含 `-Wl,--no-undefined` 与 16KB 最大页对齐参数。历史 workflow 对两份源码归档钉 SHA-256；NDK 则使用 runner 的 `ANDROID_NDK_HOME`，打印 `Pkg.Revision` 并对非 `27.*` 版本发出警告，**没有严格锁定完整 revision**。仅凭该 workflow 不推断当次构建的精确 NDK 版本；此前「clang C 驱动、未使用 `-static-libstdc++`」的说明不适用于这两份库。 |
| sha256 | `libarchive.so`（arm64-v8a）= `10b479e8715114df758eb0a6722bf52c96d2d75ffe80bb7039378bea63ee5071`<br>`libarchive.so`（armeabi-v7a）= `6e7966634e70cd1cfb8d15bdc26b9e06931af2c77c78c8ffe74b6afeac297a42`<br>（与 `baseline.json` 的 `post` pin 同值；R3-01：此前沿用了旧 libcnzip.so 的哈希） |

**用途**：解压基础资源包（zip），替代 `java.util.zip.ZipFile`。资源包含「冗余
ZIP64」结构（普通 EOCD 自洽却多挂一个 zip64 EOCD），老设备 ZipFile 可能报
「结构非法」；libarchive 实测能正确处理。经 `System.loadLibrary` 由 linker 加载
（落点在只读的 nativeLibraryDir），**无 exec**——绕开 Android 10+ 的 SELinux
W^X 闸与 16KB 页对齐限制，这是从 exec bsdtar 改为 JNI 的原因。进程内解压，
不向任何其他部分传播许可证。

**zlib**：静态链入，zlib 许可证（zlib License，与 GPLv3 兼容）。zlib 的版权声明
随 libarchive 的构建产物一并保留。

---

## ShadowHook（`lib/arm64-v8a/libshadowhook.so`、`lib/armeabi-v7a/libshadowhook.so`）

| | |
|---|---|
| 软件 | ShadowHook（bytedance/android-inline-hook），v2.0.1（取自 `.so` 内嵌版本串） |
| 版权 | Copyright (c) 2021-2026 ByteDance Inc. |
| 许可 | **MIT License** |
| 上游 | <https://github.com/bytedance/android-inline-hook>，tag `v2.0.1` |
| 怎么来的 | **CI 从上游源码构建**（`magia-native/CMakeLists.txt` 的 `FetchContent`，`GIT_TAG v2.0.1`）。仓库里那两个 `.so` 是同版本的既有副本，每次构建都会被 CI 的产物覆盖 |

**用途**：`libMagiaLegacy.so` 的 inline hook 后端，被它按 `DT_NEEDED` 动态链接。

**我们改过它的源码**（MIT 不要求声明改动，但本项目附加条款第 1 条要求不得掩饰
来源，所以照实写）。构建时对 shadowhook 源码打三处 `sed`，见
`magia-native/CMakeLists.txt` 里逐条带理由的注释：

1. 去掉 `-Weverything -Werror`——Clang 18 新增的警告类在 v2.0.1 写就时还不存在，
   `-Werror` 会让它自己编不过；
2. 让 linker mod 初始化失败变成非致命；
3. 放宽 version script 的 `--no-undefined-version`（各架构专有符号列在同一份
   `.map.txt` 里，lld 18 会判成错误）。

因此随包分发的 `libshadowhook.so` 是**改动过的构建**，不是上游原版二进制。

MIT 要求版权声明与许可全文随副本一同提供：

```
MIT License

Copyright (c) 2021-2026 ByteDance Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 当前公开 1.1.9 的原生字体：Magius Round Symbols Bold

本节对应公开 APK 1.1.9（SHA-256：
`bda60d8afda79d95bd4f9f5899270cc66107268008d335d744b75a486eb6a020`），
不是根据兼容文件名推断许可，也不把历史构建的描述当作当前产物。

| APK 内路径 | 实际字体 | 大小 | SHA-256 |
|---|---|---:|---|
| `assets/fonts/mbm_20160902.ttf` | Magius Round Symbols / Bold | 6,983,356 | `a6adbd53d4d061c54a210194d800fafd989f656a6bd5334843fc069c08ed8f48` |
| MTF4a5kp.ttf（同在 assets/fonts 目录，属于最终 APK 输出） | 同上，相同字节 | 6,983,356 | 同上 |

- 上游为寒蝉全圆体 ChillRoundF Bold 3.200 的补字版本，内部家族名已改为 Magius Round Symbols。
- 保留的上游版权记录为 `{Kosugi Maru}{Justfont}{Maoken}{ChillType}` 及 `Copyright(C)2010 MOTOYA CO.,LTD.`；完整上游说明见随包 font-licenses/ChillRoundF-UPSTREAM.txt。
- 字体使用 SIL Open Font License 1.1，完整许可证见随包 font-licenses/ChillRoundF-OFL.txt。
- 按 font194-manifest.json 记录添加 15 个字符。补充来源包括 Apache-2.0 的 Droid 轮廓及项目符号，以及 OFL-1.1 的 Noto Sans CJK。分别保留 Apache-Droid-NOTICE.txt、Magius-Symbols-NOTICE.txt、Noto-CJK-OFL.txt。项目新增工作不抹去上述来源。
- 两份原生字体的实际字节与清单中 TTDaYuanGB3.ttf 的审核产出一致。兼容文件名本身不表示来自腾祥、Adobe 或小米。
- 此表核对的是公开成品 ZIP 成员；MTF 的最终覆盖由构建流程完成，不声称它是当前维护仓中的独立存储文件。

### 历史说明与下载资源的边界

此前关于 MagiReco CN Medium / Source Han / Apache-2.0 的说明描述历史载体，
不适用于上述公开 1.1.9 的两份原生字体。旧版 1.0.186 的恢复说明保留在历史记录中。

随包 1.0.194 的 MODIFICATIONS.md 中“原生 MTF 与 mbm 历史字节不动”描述当时
补字阶段，未反映公开 1.1.9 的最终覆盖结果；以本节绑定的实际 APK 文件为准。
该旧记录仅作来源追溯，不作为当前文件身份声明。

TTZhiHeiGB3-W4.ttf、TTDaYuanGB3.ttf 及 Web mbm 文件属于另行下载或构建输入时，
须按各自实际分发包的清单单独核对；不能以原生 APK 中两个文件的结论代替它们。
MiSans 等其他输入保留各自上游许可，不因与 GPL 软件同包就改授 GPL。

后续构建如果更换字体，应同步更新这一身份表及随包说明，而不是复用历史名称与许可。

## 不在此列的（说明，免得下次又搞混）

- **`assets/magia/logo.png`** —— 下载浮层的 logo，**原样取自国服官方包**，一个字节
  没改，归原包版权方，见 `LICENSE.additional-terms` §3，**不归 GPLv3**。
  它不在本基线（日服 / Totentanz 一脉）里、重建不出来，所以只能整份存着——
  与 85 个汉化图集同处，不在工程树里，构建时按 sha256 取回。
- **`assets/magia/background_light.png`** —— 下载浮层的背景，**原样取自基线树里的
  `assets/resource/image_native/bg/web/web_common0.png`**，一个字节没改，同样归原包
  版权方。它**哪儿都不存**：`baseline.json` 里那条 op 是 `from: baseline` + `src`，
  构建时从基线树拷过来，post hash 照常核对。
- **`lib/*/libMagiaLegacy.so`** —— 本项目自制，源码在 `magia-native/`，归 GPLv3。
- **`assets/fonts/witchText-export.png`** —— 在原包位图字体基础上重绘的汉化图集，
  原素材权利与实际制作者的汉化重绘贡献分别保留，见 `LICENSE.additional-terms` §3
  及 `docs/distribution-rights.md`；不因列为原素材衍生就抹去制作者的修改劳动。
  它和另外 84 个汉化图集一样**不在本仓库**：构建时按 sha256 取回（`baseline.json`
  的 `overlay` 段）。配套的 `.fnt` 是原包原样，由基线树提供。
- **`res/xml/network_security_config.xml`** —— 本项目自制配置，归 GPLv3。
- **`assets/magia/localstate.js`** —— 本项目自制的前端脚本（本地状态覆盖层），
  由 `CNDeckState` 注入页面，归 GPLv3。它**不含任何第三方代码**：没有引入 jQuery、
  没有 polyfill，全篇只用 `XMLHttpRequest` 与 `JSON` 两个宿主对象。
  之所以是 asset 而不是 Java 里的字符串常量，见 `CNDeckState` 类注释。

### 后续加入的素材与配置（不是 GPL 再许可）

- `assets/magia/bgm1.ogg`、`assets/magia/bgm2.ogg`：游戏音乐的已有转码副本；音乐权利归原权利人，不因转码改为本项目原创。
- `assets/magia/bgm.json`：上述音乐的循环点配置；配置修改与音乐本体的许可分别处理。
- `assets/magia/background_night.png`、`assets/magia/background_day.png`、`assets/magia/background_sunset.png`：用户提供、要求原样使用的背景；未取得把这些画面改授 GPL 的权利证明，仍按第三方素材处理。
- `assets/resource/sound_native/bgm/bgm01_anime07_hca.hca`、`assets/resource/sound_native/bgm/bgm02_anime07_hca.hca`、`assets/resource/sound_native/bgm/bgm02_anime11_hca.hca`、`assets/resource/sound_native/bgm/bgm03_story14_hca.hca`：日服原版音频，保留原权利人归属。
- `assets/package/top/toppage_bg_02.ExportJson`：原标题动画配置上的音乐事件修订；修改说明保留，原游戏动画及素材不改授 GPL。

上述材料的现有使用和组合分发权利须单独核定。本声明和维护仓可见性的变化均不构成权利人许可。

## 本地业务解释器

沿用 Mozilla Rhino 1.7.15；许可、上游地址及固定摘要见 `offline/third_party/rhino/`。
Android 运行包保留解释器类，排除独立桌面 shell/Swing 调试器；源码交付包含完整对应上游源码。

## 随包更新说明与影片文件索引

- `assets/magia/update-history.json`：项目维护的已发布版本更新说明，供新安装尚无本地记录时阅读；属于项目文档，不是原游戏文本。
- `assets/magia/movie_inventory.tsv`：项目整理的影片相对路径与文件大小索引，用于检查资源完整性；只含索引，不包含影片数据。索引整理与相应代码属于项目工作，影片本身保留原权利归属。

## 中文成品、第三方译文与项目贡献

当前项目成品的大部分文本及剧情已经中文化；这不等于原游戏权利自动转移，
也不等于中文译文、图像修改和程序代码都属于原游戏作者。
本项目及实际参与者制作的成果、圆环记录 Wiki 等外部译文、原游戏底层素材，
按具体来源分别登记。完整说明见 `docs/distribution-rights.md`。

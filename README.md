# 啵啵 · Bubble Talk

安卓照片气泡编辑器。把台词写进多个气泡，给每句选择声音、样式和位置，再按顺序播放。App 使用系统 WebView 和 Web Audio，不申请网络权限。Nova 是预先用 AI 生成的音库，输入的文字和照片只在本机处理。

## 安装与升级

打开 [Releases](https://github.com/Artriai/bubble/releases)，从最新的 Android 测试版下载 `BubbleTalk.apk`。同一页提供 SHA-256 校验文件。

- v1.2 及更早的调试包使用临时证书。请先另存需要的内容，再卸载旧包，卸载会清除草稿。
- 从 v1.3 的固定签名包开始，下载新版并直接覆盖安装。请勿混装自行编译的 debug 包。
- 安装需要 Android 7.0 或更高版本，建议更新 Android System WebView。

## 编辑对话

选择照片后拖动气泡。点「＋ 添加气泡」创建下一句。新气泡默认复制第一条的样式、字号、位置，声音、音高和语速沿用当前选中的气泡。之后可以单独修改，每句分别保存台词、声音、音高、语速、字号、样式和位置。用左右箭头调整顺序，误删后可撤销一次。换行会在同一条设置下另起一泡，长句自动分页。

「试听本句」只播放选中的台词。「播放全部」从第一条开始，自动跳过空台词，上一泡播放完才切到下一泡。点停止或切到后台会中止整段播放。

| 性格 | 基频 | 字/秒 |
| --- | ---: | ---: |
| 普通 | 425 Hz | 10 |
| 元气 | 520 Hz | 14 |
| 暴躁 | 115 Hz | 10 |
| 悠闲 | 440 Hz | 10 |
| 高冷 | 470 Hz | 12 |
| 运动派 | 220 Hz | 13 |
| 自恋 | 330 Hz | 11 |
| 大姐姐 | 300 Hz | 12 |

## 导出 MP4

点右上角「导出 MP4」，将全部非空台词按播放顺序合成为一个视频，保留照片、气泡、逐字动画和声音。导出时请保持应用打开，可随时点取消。全程离线，无需录屏或麦克风权限。

Android 10 及以上自动保存到相册的 `Movies/BubbleTalk`，Android 7–9 在系统文件窗口选择保存位置。视频跟随预览画幅，采用 H.264（25 帧/秒，最长边不超过 1280 像素）与 AAC 单声道。

## 离线声音

基于 [moeru-ai/animalese-js](https://github.com/moeru-ai/animalese-js/tree/3ccf98d85309b5f4453c2bf8922155e97d409e2d) 的语言分析、音符调度和 PCM 渲染模块。使用上游 Nova 的日语和韩语采样，默认把中文拼音映射到近似假名。拟声按角色节奏播放，不逐字朗读普通话。

构建时 `tools/prepare.mjs` 拉取固定版本，使用 esbuild 打包引擎及音库。动物语项目和依赖的许可证随 APK 放在 `assets/voice-notices.txt`。不使用第三方编辑器的脚本、图片或导出录音。

## 本地构建

需要 Git、Node.js 24、npm、JDK 17、Gradle 8.9、Android SDK 35 和 Build Tools 34.0.0。首次准备依赖需要联网。在仓库根目录运行以下命令。

```sh
node tools/prepare.mjs
node --test tests/voice.test.cjs
gradle :app:assembleDebug
```

网页预览可在生成资源后打开 `app/src/main/assets/index.html`，保持整个 assets 目录不变。调试 APK 在 `app/build/outputs/apk/debug/`。

## 发布维护

main 分支的 Actions 工作流先编译无签名 release 包并测试，再在独立任务中使用仓库密钥 `BUBBLETALK_SIGNING_V1` 完成签名。签名任务不检出项目代码，且要求证书 SHA-256 为 `70c8b4ced20ed2cfc2b830ce5bb15b7cb04e5cf991d95834c3fe208fde09cfbb`。请勿将密钥、密码或密钥库提交到仓库。仓库密钥的格式为 PKCS12 口令、英文冒号和单行 Base64 编码的 PKCS12 文件，别名为 `bubble`。

发布包的 versionCode 使用工作流运行序号加 100。更换工作流或迁移仓库时请保证新版本号更高并保留原签名。设备测试优先从上次成功构建取包，安装后再覆盖安装新版。若旧构建已过期则仅测试全新安装。设备启动检查通过后，工作流发布预发行版。

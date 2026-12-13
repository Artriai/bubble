# 啵啵 · Bubble Talk

极简安卓气泡拟声原型：六种气泡、四种声音性格、逐字动画、音高和语速调节、自动分页及本地设置保存。采用 Android WebView + Web Audio，共振峰合成卡通短音节，不依赖 AI 服务、联网权限或外部音频素材。

## 网页预览

直接用现代浏览器打开 app/src/main/assets/index.html 即可。声音由点击播放触发。该文件也是 Android 内置的 UI 和声音引擎，可用于独立的 ChatGPT Sites 部署。

## 下载 APK

[GitHub Actions](https://github.com/Artriai/bubble/actions) > Build Android APK > 成功的运行 > Artifacts > BubbleTalk-Android-APK。下载 ZIP 并解压即可获得 BubbleTalk-debug.apk。下载 artifact 可能需要登录 GitHub。

工作流在每次推送 main 或手动运行时使用 JDK 17、Gradle 8.9 和 Android SDK 35 编译，验证 APK 签名后上传产物。该 APK 为调试签名测试版，后续安装可能需要先卸载旧版。正式发行需要固定签名密钥。

## 本地编译

安装 JDK 17、Gradle 8.9、Android SDK Platform 35 和 Build-Tools 34.0.0。Android Studio 打开仓库根目录，或者运行 gradle :app:assembleDebug。输出位于 app/build/outputs/apk/debug/app-debug.apk。

界面与声音为原创实现，非 ChoCho 源码或素材。当前尚未进行安卓真机测试。

## v1.2 声音更新

- 默认「软萌」基频调整为 430 Hz。四种声音分别设置共振峰、起音、轻重和滑音，保留原来的音高与语速调节。
- 本地合成有口型变化的短音节，在短句内衔接音高。问号上扬，感叹号加强收音，波浪号拖长。常用字有对应的口型组合，其他字按字符稳定分配。这是卡通拟声，不朗读真实读音。
- 逐字动画和音节共用音频时钟。分批生成声音，停止播放时短暂淡出。
- 在仓库根目录运行 `node --test tests/voice.test.cjs` 检查合成、节奏和播放控制。无需安装额外依赖。

## v1.1 更新

- 原生系统相册选择、图片本地缩放保存、气泡拖动和字号调节。
- 白色立体气泡使用原创 SVG 渐变。
- 默认拟声重新调整至约 600 Hz 的短音节，加入可变气声与较自然的音高变化。
- 原生 FrameLayout 处理系统状态栏、导航栏、刘海和软键盘安全区域。
- 照片与文字保存在本机，不需要网络权限。此版尚未真机验证，视频导出暂未实现。

# 贡献指南

欢迎提交问题报告、文档改进和代码修改。请先阅读 [简体中文 README](docs/README.zh-CN.md) 了解应用用途和使用限制。提交反馈时可选择 [Bug 报告或功能建议模板](https://github.com/The-cute-cat/json-atlas/issues/new/choose)。涉及安全漏洞时请阅读[安全披露说明](SECURITY.md)。

项目合作或其他维护事务可通过邮件联系。未经请求的推广、自动化群发、垃圾邮件及与项目无关的邮件不予回复。 [contact@hopecat.dpdns.org](mailto:contact@hopecat.dpdns.org)

## 开发环境

Windows x64 桌面构建需要 Node.js 26+、Rust MSVC 工具链、Visual Studio C++ Build Tools（包含 Windows SDK）和 WebView2 运行时。Apple Silicon 测试版的构建和验收见下文。

仓库的 `rust-toolchain.toml` 使用当前 Rustup 主机的 `stable` 工具链。Windows 桌面开发和打包在当前 PowerShell 会话中显式选择 MSVC，系统默认工具链可以保留原有设置。

在仓库根目录执行：

```powershell
$env:RUSTUP_TOOLCHAIN = 'stable-x86_64-pc-windows-msvc'
rustup toolchain install $env:RUSTUP_TOOLCHAIN --profile minimal --component rustfmt --component clippy
npm ci
npm run desktop:dev
```

`npm run dev` 可在浏览器中预览界面，但不提供桌面文件入口和磁盘索引，不能代替桌面大文件验证。

## 检查与构建

以下命令均从仓库根目录运行。Windows 桌面检查沿用上面已选择 MSVC 的 PowerShell 会话：

```powershell
npm run check
npm test
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo test --manifest-path src-tauri/Cargo.toml --locked
cargo clippy --manifest-path src-tauri/Cargo.toml --release --locked -- -D warnings
```

Rust 构建需要先生成前端的 `dist/` 目录。`npm run desktop:build -- -- --locked` 同时构建两种安装包：EXE 输出到 `src-tauri/target/release/bundle/nsis/`，MSI 输出到 `src-tauri/target/release/bundle/msi/`。只构建 MSI 时运行 `npm run desktop:build -- --bundles msi -- --locked`。首次构建 MSI 时，Tauri 会下载并缓存 WiX 工具集，需要网络连接。提交时保留 `package-lock.json` 和 `src-tauri/Cargo.lock`，不要提交依赖目录和编译产物。

英文和简体中文 MSI 共用固定的 `bundle.windows.wix.upgradeCode`，自定义完成页文案位于 `src-tauri/windows/` 下对应语言的 `.wxl` 文件。NSIS 的 `.nsh` 安装钩子适用于 EXE。发布前分别验证安装、跨语言升级、卸载及文件关联。切换 EXE 与 MSI 安装格式时，先卸载旧格式。参见 [Tauri Windows 打包说明](https://v2.tauri.app/distribute/windows-installer/)。

`src-tauri/windows/file-associations.wxs` 为 MSI 补充与 EXE 共用的 `JSONAtlas.Document` 标识、“打开方式”和 Windows 默认应用注册，避免切换安装方式后原有选择指向失效的标识。不要移除该兼容标识或直接写入 Windows 的 `UserChoice`。打包后可运行以下只读检查；发布流程也执行同一检查：

```powershell
Get-ChildItem -LiteralPath src-tauri/target/release/bundle/msi -Filter *.msi |
  ForEach-Object { ./scripts/check-msi.ps1 -Path $_.FullName }
```

该检查读取安装包的语言、完成页、升级规则、文件关联及卸载配置。实际安装、升级和卸载需另行验证。校验失败时草稿 Release 已经生成，请修复后重新触发工作流再发布。

`windows/installer-ui.wxs` 定义 MSI 完成页及卸载清理条件；`installer_cleanup.rs` 在启动 WebView 前处理清理请求。普通卸载及静默卸载均自动删除当前用户的 `%LOCALAPPDATA%\io.hopecat.jsonatlas` 和 `%APPDATA%\io.hopecat.jsonatlas`，不弹出选择框。仅应用专用目录会被清理，目录链接会拒绝处理。不要把文件浏览记录中的原文件路径加入清理范围。

升级通过 `NOT UPGRADINGPRODUCTCODE` 排除清理。发布前应在测试账户验证普通卸载、静默卸载与升级路径；清理当前账户不等于清理机器上的所有账户。旧 MSI 已缓存的卸载逻辑不会自动改变，需要先安装包含此改动的新包。

### macOS Apple Silicon 测试包

在 M 系列 Mac 上准备 macOS 15 或以上、Node.js 26+、Rustup 和 Xcode 命令行工具（`xcode-select --install`）。从仓库根目录运行：

```sh
export RUSTUP_TOOLCHAIN=stable-aarch64-apple-darwin
rustup toolchain install "$RUSTUP_TOOLCHAIN" --profile minimal
npm ci
npm run desktop:dev
# 打包时另行运行：
npm run desktop:build -- --target aarch64-apple-darwin -- --locked
```

DMG 输出到 `src-tauri/target/aarch64-apple-darwin/release/bundle/dmg/`。推送正式版或预发布版标签时，GitHub Actions 的 **macOS Apple Silicon Preview** 工作流会校验版本、运行 Rust 回归测试、检查 DMG 和应用签名，再将测试包上传为运行产物，保留 14 天。测试包使用临时签名，通过 Actions 的 Artifacts 下载。产物过期后，可在该工作流的 **Run workflow** 中输入已有且支持 macOS 的发布标签重新构建。

在真实 Mac 上验收：从 DMG 安装并启动；用 Finder 的「打开方式」分别在应用未运行和已运行时打开 JSON / JSONL（含中文、空格和 `#` 的文件名）；检查拖放、搜索、大文件翻页、`⌘O` / `⌘S`、另存为与未保存时退出。切换文件和视图并修改文档，核对菜单中的「保存」「撤销修改」随状态启用或禁用；在树形视图检查 `⌘C` 复制节点，在 IDE 中检查 `⌘Z` 撤销文档，再在搜索框验证剪切、复制、粘贴、全选及文本撤销。只使用测试文件做写回验证，并记录实际验收的 macOS 版本。

### Linux x86_64 构建与验收

在 GitHub Actions 手动运行 [Linux x86_64 Packages](https://github.com/The-cute-cat/json-atlas/actions/workflows/linux.yml)，选择包含 Linux 配置的分支。成功后从 **Artifacts** 下载 `JSON-Atlas-Linux-x86_64`。正式版和预发布标签的工作流也会把 `.deb`、`.rpm`、`.AppImage` 上传到发布草稿。

也可以在 Ubuntu 22.04 x86_64 本地打包。先准备 Node.js 26+ 和 Rustup，然后从仓库根目录执行：

```sh
sudo apt-get update
sudo apt-get install -y build-essential libayatana-appindicator3-dev libdbus-1-dev libfuse2 \
  librsvg2-dev libssl-dev libwebkit2gtk-4.1-dev patchelf pkg-config xdg-utils
npm ci
APPIMAGE_EXTRACT_AND_RUN=1 npm run desktop:build -- -- --locked
```

产物位于 `src-tauri/target/release/bundle/{deb,rpm,appimage}/`。仅需 Ubuntu 测试包时，可用 `npm run desktop:build -- --bundles deb -- --locked`。

从 0.6.0 正式版起，Ubuntu 24.04 / 26.04 LTS、Debian 12 / 13 和 Linux Mint 22.x 使用 DEB，Fedora Workstation 44 / 45 使用 RPM。未来随 Fedora 受维护版本更新测试范围。Arch Linux 和 openSUSE Tumbleweed 可试用 AppImage。

打包工作流在 Ubuntu、Debian 和 Fedora 的容器中安装成品，并用 Xvfb 验证桌面入口可以启动应用和传入 JSON。Linux Mint 22.x 使用 Ubuntu 24.04 软件包基线，需在 Mint 虚拟机中另外验证。公开稳定版草稿前，用虚拟机验证 Wayland 与 X11 下的菜单启动、应用图标、拖拽、中文输入、大文件搜索和翻页以及另存为。应用关闭和已运行时都从文件管理器打开 JSON 和 JSON Lines，确认采用用户已设置的默认打开方式。用 AppImage 验证独立启动与打开文件，并在验收记录中注明发行版、桌面环境和包格式。

## 项目介绍页与浏览器试用版

`site/index.html` 和 `site/style.css` 是介绍页源码，图片放在 `assets/`。截图应来自实际应用，使用 `examples/` 中的虚构数据，避免出现个人目录或真实业务内容。

```powershell
npm run build:single
npm run build:site
```

前者生成 `dist/json-atlas.html`，可直接双击离线打开；后者生成完整站点 `dist/site/`，包含介绍页、图片和 `app.html`。可从该目录启动静态服务器预览。产物不提交，构建过程不修改 `site/` 源文件。单文件构建把解析和搜索 Worker 内联为 data URL，保持后台执行；若 Vite 的产物格式改变，构建会失败并提示检查。

提交前运行前端检查与测试，再检查站点的桌面和手机宽度、图片与链接，以及试用页打开 JSON / JSONL、搜索、编辑和下载副本的流程。同时直接用 `file://` 打开 `dist/json-atlas.html` 验证离线行为。

Pages 工作流在 `main` 的相关文件变更后构建并部署 `dist/site/`；Pull Request 的 CI 只验证构建。首次发布需在仓库 Settings → Pages 中将 Source 设为 GitHub Actions。工作流通过并不代表桌面安装包验证完成。

## 测试数据与性能验证

`examples/` 提供可直接打开的小样例。`tests/` 中的 JSON 是回归测试输入，应该与测试代码一起提交；不要将真实业务数据放在此目录。

大文件生成器默认写入已忽略的 `local-data/test-files/`。例如，只生成空文件和语法错误样例：

```powershell
node scripts/generate-test-files.js --only 21-,22-
```

`--quick` 只跳过两个约 256 MiB 的主样本，仍会生成数百 MB 数据。默认跳过已存在的文件；只有明确需要重新生成时才使用 `--force`。生成的 `manifest.json` 说明各样本的用途，样本大小以实际字节数为准。

Rust 中的性能测试和大文件集成测试默认忽略。需要时单独运行，例如：

```powershell
cargo test --manifest-path src-tauri/Cargo.toml --release --locked indexed::benchmarks::jsonl_many_fields_benchmark -- --ignored --nocapture --test-threads=1
```

这类测试会生成较大的临时文件并消耗磁盘空间。报告性能时，请同时提供硬件、构建模式、文件字节数、记录数和测试命令；不要把单次本机耗时当成所有设备的保证。

## 提交改动

- 修复问题时提供最小复现和相应回归测试；界面调整说明操作方式，并附相关截图。
- 桌面文档、索引和发布页命令的错误通过 `NativeError` 返回。应用编写的错误以英文为必填文案，可用 `NativeError::localized` 同时提供简体中文。系统或第三方错误可通过 `NativeError::from_display` 保留原诊断。
- 日志、截图和样例应脱敏，不包含用户目录、真实路径、凭据或业务内容。
- 可复现的测试和生成脚本属于项目源码；大样本、原始性能日志、个人笔记及设计草稿保留在本地。
- 修改用户可见行为时同步更新 README 或更新记录。避免提交与本次修改无关的格式变化。

## 版本发布

发布前核对 `package.json`、`package-lock.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock` 和 `src-tauri/tauri.conf.json` 中的应用版本，并更新 [CHANGELOG](CHANGELOG.md)。版本号应与标签去掉前缀 `v` 后完全一致，包含预发布后缀。

桌面应用及 IDE 插件的更新日志统一使用简体中文。主应用修复记入主更新日志。插件改动记入对应更新日志的「未发布」章节，正式打包发布时再归入版本章节。见 [VS Code 更新日志](extensions/vscode/CHANGELOG.md)和 [IntelliJ Platform 更新日志](extensions/intellij/CHANGELOG.md)。IntelliJ 的「What's New」由插件更新日志在打包时生成。

在 PowerShell 中可执行版本一致性检查：

```powershell
$env:RELEASE_TAG = 'v0.5.0'
node scripts/check-release.js
```

提交版本改动后，在该提交上创建并推送标签。也可以在 GitHub Actions 的 **Release** 工作流手动选择已有标签。

打标签前可手动运行 **CI** 并勾选「额外构建并校验 Windows 安装包」，检查当前选定提交的 NSIS 和两个语言的 MSI。预检使用当前版本的三段数字生成安装包，方便在预发布阶段验证 WiX 配置。

| 标签 | GitHub Release | Windows 产物 | Linux 产物 |
| --- | --- | --- | --- |
| `vX.Y.Z-alpha.N`、`vX.Y.Z-beta.N`、`vX.Y.Z-rc.N` | 预发布草稿 | NSIS 安装包、免安装 ZIP | DEB、RPM、AppImage 测试包 |
| `vX.Y.Z` | 正式版草稿 | NSIS 安装包、MSI 安装包、免安装 ZIP | 从 0.6.0 起提供 DEB、RPM、AppImage |

发布附件使用平台前缀。Windows 使用 `windows-x64-<版本>-setup.exe`、`windows-x64-<版本>-portable.zip` 和按语言命名的 MSI，Linux 使用 `linux-x64-<版本>` 加相应扩展名。重跑早期标签时沿用该版本的附件命名。

标签包含插件源码时，**Release** 工作流还会构建并上传 `vscode-<插件版本>.vsix` 和 `intellij-<插件版本>.zip` 到同一个草稿。插件版本取自各自的构建配置，可以与桌面应用标签不同。

Windows、Linux 和 IDE 插件的最终文件由各自的构建任务生成证明。上传结束后，「验证草稿附件构建证明」任务会重新下载草稿附件，核对全部文件的 SHA-256 摘要及本次工作流签发的证明。该任务通过后，再由维护者公开草稿。

维护者验证安装包和发布说明后，再到 GitHub Releases 公开草稿。预发布用户可从 Releases 页面手动下载，应用内检查更新面向正式版。预发布验证完成后，将各处版本号更新为正式版（例如 `0.5.0`），提交并推送新的正式版标签 `v0.5.0`。

在 GitHub 上公开正式版草稿后，**Publish VS Code Extension** 工作流会下载该发布页上的 JSON Atlas Local VSIX，再通过 OIDC 上传到 Marketplace。首次发布前，在 Marketplace 的 Trusted Publishing 策略中指定仓库 `The-cute-cat/json-atlas` 和工作流文件 `publish-vscode.yml`，Environment 留空。商店发布失败时，可在 Actions 中重跑该工作流。

IntelliJ 插件首次上架需要登录 [JetBrains Marketplace](https://plugins.jetbrains.com/) 并手动上传发布页的插件 ZIP。完成首次上传后，在 JetBrains Marketplace 的 **My Tokens** 创建令牌，并将它存入仓库的 Actions secret `JETBRAINS_MARKETPLACE_TOKEN`。后续 GitHub 正式版公开时，**Publish IntelliJ Platform Plugin** 会把发布页上的同一份 ZIP 提交到 JetBrains Marketplace 的稳定渠道。每次提交新的插件内容时，发布前更新 IntelliJ 插件自己的版本号。JetBrains 审核进度可在插件页面查看。

扩展 IntelliJ Platform 兼容范围时，更新插件的 Gradle 配置和 `plugin.xml`，继续以最早支持的版本编译。发布前用 `gradle -p extensions/intellij verifyPlugin` 检查 IntelliJ IDEA 2026.2 和 2026.3 的二进制兼容性，并在目标 IDE 中验证 JCEF 预览。

免安装版 `windows-x64-<版本>-portable.zip` 解压后直接运行 `json-atlas.exe`，依赖系统已安装 WebView2 Runtime。免安装版不注册文件关联、不提供卸载入口，草稿确认时一并验证。不要向仓库提交签名证书或其他凭据。

## Microsoft Store

在装有 Windows SDK 的 Windows x64 环境中，从仓库根目录运行 `./scripts/build-msix.ps1`。正式版默认将应用版本的主版本号加一并追加 `.0`，所以应用 `0.5.0` 对应 MSIX `1.5.0.0`。预发布版需显式传入低于对应正式版、且高于先前测试包的版本，例如 `-PackageVersion 1.4.999.0`。

商店包生成在 `src-tauri/target/msix/`。包保留合作伙伴中心分配的标识，由 Microsoft Store 签名。提审前应在干净的测试机上验证 WebView2 启动、资源管理器文件关联，以及升级后设置和阅读会话的恢复。

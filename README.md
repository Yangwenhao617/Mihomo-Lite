# Mihomo Lite

基于 **Electron + React + TypeScript** 的极简风格桌面客户端，直接驱动本地开源 **mihomo（Clash.Meta）** 内核。支持 **Windows** 与 **macOS**。

## 功能概览

- **极简首页**：一键启停内核、系统代理与 **TUN 模式** 开关、模式切换（规则 / 全局 / 直连）、当前节点快速切换与测速、实时速率折线图。
- **TUN 虚拟网卡模式**：自动注入 `tun` + DNS 劫持（`fake-ip`）配置，支持切换协议栈（`mixed` / `system` / `gvisor`）与严格路由（`strict-route`）；Windows 下非管理员权限时支持一键弹 UAC 提权重启。
- **节点管理**：按代理组浏览节点、搜索过滤、单个/批量延迟测速、点击切换节点。
- **配置与订阅**：内置默认示例配置，支持导入本地 YAML、添加/更新远程订阅 URL、内置编辑器在线修改并热重载。
- **日志与连接**：通过 mihomo WebSocket 实时查看日志流（支持暂停/过滤/清空）和活跃连接（支持一键断开）。
- **系统托盘与主题**：最小化到系统托盘并在托盘菜单快速控制；支持跟随系统 / 浅色 / 深色主题切换。

## 平台支持说明

- **Windows (x64)**：NSIS 安装包（`.exe`），支持系统代理（WinINet）和 TUN 模式（自动检测并提权）。
- **macOS (Apple Silicon `arm64` / Intel `x64`)**：`.dmg` 与 `.zip` 安装包，通过 GitHub Actions 云端打包；系统代理通过 `networksetup` 切换。
- **Android**：本项目基于 Electron，无法直接在 Android 上运行本机代理内核或 `VpnService`。如需安卓客户端，建议使用原生基于 mihomo 的客户端（如 ClashMetaForAndroid / FlClash）。

## 安装包下载与自动构建

推送 `v*` 标签（如 `v0.1.0`）或在 GitHub Actions 手动触发 **Build & Release** 工作流后，会自动构建并上传：
- `Mihomo Lite-<version>-Setup-x64.exe`（Windows）
- `Mihomo Lite-<version>-mac-arm64.dmg` / `.zip`（macOS Apple Silicon）
- `Mihomo Lite-<version>-mac-x64.dmg` / `.zip`（macOS Intel）

## 本地开发与打包

```bash
# 1. 安装依赖
pnpm install

# 2. 开发模式启动（热更新界面 + Electron 窗口）
pnpm run dev

# 3. 构建并启动
pnpm run start

# 4. 本地打包 Windows .exe 安装包（输出到 release/）
pnpm run dist

# 如需复用本地已下载的 Electron 目录
pnpm exec electron-builder --win nsis -c.electronDist=node_modules/electron/dist
```

## 内核路径说明

本仓库**不包含**第三方 `mihomo` 二进制文件。应用启动时会自动检测常见路径，你也可以在 **设置 → mihomo 内核路径** 中手动选择：
- **Windows**：`verge-mihomo.exe` / `verge-mihomo-alpha.exe`（例如 Clash Verge 安装目录）或项目 `core/` 目录
- **macOS**：`/Applications/Clash Verge.app/Contents/MacOS/verge-mihomo`、`/opt/homebrew/bin/mihomo`、`/usr/local/bin/mihomo`

## 数据目录与安全说明

- 所有配置、订阅 YAML 和运行时生成的 `runtime.yaml` 均保存在 Electron `userData` 目录，可在 **设置 → 打开数据目录** 查看。
- 默认仅监听 `127.0.0.1` 并随机生成控制器 Secret。
- 停止内核或退出应用时会自动还原关闭系统代理。

## 开源协议

[MIT](LICENSE)

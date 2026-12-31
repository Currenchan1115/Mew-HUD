# Mew HUD

**2.0.1 wave**　·　CS2 赛事观战与转播　·　Windows x64

[下载安装包](../../releases/latest)　 ·　 [源码构建](#从源码运行)　 ·　 [反馈问题](../../issues)　 ·　 [S4tsukiCurren](https://space.bilibili.com/351008262)

![Mew HUD 比赛画面](./docs/previews/HUD1.png)

## 开始转播

1. 安装并打开 Mew HUD，在「快速配置」里完成 CS2 游戏状态集成（GSI）。首次配置后重启游戏。
2. 进入观战或播放录像，在总览里匹配选手档案，启动 HUD。
3. 使用 OBS 时添加浏览器源，画布设为 **1920 × 1080**，背景保持透明。

```text
http://127.0.0.1:3000/10card-md3.html?overlay=1
```

<details>
<summary>查看战队配色</summary>

![战队配色预览](./docs/previews/HUD2.png)

</details>

## 从源码运行

使用 Windows、Node.js 24 和 npm。在仓库根目录运行以下命令。

```powershell
npm ci
npm --prefix cs-hud-config ci
npm run build:dashboard
npm start
```

开发版的档案和配置保存在 `local/data/`。只需要 GSI、WebSocket 和浏览器源时，构建后运行 `npm run server`。管理台使用 React 和 TypeScript，源码在 [cs-hud-config/src](./cs-hud-config/src)。浏览器源从 [10card-md3.html](./hud/10card-md3.html) 加载。

### 本地素材

**使用安装包的用户可以跳过这一节。** 仓库以 2.0.1 wave 为基础，未包含设计工坊。源码构建使用波浪背景和装备缩写，部分图片、动效与关于页媒体没有随源码提供。首次运行时，小地图需要本地底图。

已安装 2.0.1 的开发者可以导入原有底图、武器图标和部分特效。将下面的路径替换为安装目录中的 `resources\uma-resources`。

```powershell
npm run assets -- "C:\Apps\Mew HUD\resources\uma-resources"
```

脚本按[文件清单](./scripts/artwork.json)核对 SHA-256。它会替换自动生成的装备缩写，保留手动修改过的图片，跳过版本不符的素材。它不会读取档案和配置。

没有安装包时，也可以直接从本机 CS2 的导航网格生成简化底图。支持 VPK 2 和 NAV 36，显示可行走区域，细节和配色与预览图有差异。有同名 PNG 时优先使用 PNG。

```powershell
npm run radar -- "C:\Program Files (x86)\Steam\steamapps\common\Counter-Strike Global Offensive\game\csgo\maps"
```

完成任一操作后，重新运行 `npm run build:dashboard` 以同步组件预览。导入和生成的素材仅供本地使用，打包前请确认自己有权分发所用素材。

## 开发与贡献

| 命令 | 用途 |
| --- | --- |
| `npm test` | 运行服务端、HUD 和管理台测试 |
| `npm run build:theme` | 从 HCT 取色源码生成浏览器脚本 |
| `npm run pack:win` | 构建 Windows 应用目录 |
| `npm run build:win` | 在 `release/` 中生成 x64 安装包 |

欢迎提交 [Pull Request](../../pulls)。请说明改动和验证方法，修复问题时附上复现步骤。截图和日志请先移除个人信息。

## 许可

Copyright © 2026 **S4tsukiCurren**。项目代码按 [GNU GPL 第 3 版](./LICENSE)（GPL-3.0-only）发布。分发修改版时请保留版权与许可声明，注明修改及日期，并按 GPLv3 提供对应源码。

雷达部分使用了 [Boltobserv](https://github.com/boltgolt/boltobserv) 的地图参数及相关逻辑。字体、图标、第三方代码和素材范围见 [THIRD_PARTY.md](./THIRD_PARTY.md)。

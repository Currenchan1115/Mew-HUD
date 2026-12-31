<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/previews/night.svg">
  <img alt="Mew HUD wave" src="./docs/previews/day.svg" width="100%">
</picture>
</p>

<p align="center">
  <strong>CS2 观战与赛事转播</strong>　·　Windows x64<br>
  <a href="https://github.com/Currenchan1115/Mew-HUD/releases/latest"><strong>下载安装包</strong></a>　<a href="./docs/development.md">开发文档</a>　<a href="https://github.com/Currenchan1115/Mew-HUD/issues">问题反馈</a>
</p>

![Mew HUD 组件预览，使用示例对局展示 Mirage 小地图、回合走势和波浪侧卡](./docs/previews/wave.webp)

## 第一次使用

1. 打开「总览」里的 **快速配置**，点 **自动安装** 配置 GSI。找不到游戏时，请手动选择 `cs2.exe`。
2. 重启 CS2，进入观战或播放录像。在总览里匹配选手档案，点 **启动 HUD**。

### 接入 OBS

点总览底部的 **OBS** 复制地址。在 OBS 中添加「浏览器」源，粘贴地址，尺寸填 **1920 × 1080**。

<details>
<summary>默认浏览器源地址</summary>

```text
http://127.0.0.1:3000/10card-md3.html?overlay=1
```

保留透明背景。切换竖版侧卡或修改端口后，请从总览重新复制地址。

</details>

---

[S4tsukiCurren](https://space.bilibili.com/351008262)　[GPL-3.0-only](./LICENSE)　[鸣谢与许可](./THIRD_PARTY.md)

# 第三方代码与素材

Mew HUD · Copyright © 2026 S4tsukiCurren · [GPL-3.0-only](./LICENSE)

## 雷达

- [Boltobserv](https://github.com/boltgolt/boltobserv) · boltgolt 及贡献者 · [GPL-3.0](https://github.com/boltgolt/boltobserv/blob/HEAD/LICENSE)。地图参数和部分雷达实现由其项目衍生。2026 年 12 月，Mew HUD 在 `hud/radar_assets/maps.json`、`hud/js/md3-radar.js` 与 `hud/js/mew-radar.js` 中整合了坐标转换、楼层分区、镜头、标记、赛事地图栏和本地底图加载。
- 发行版图片沿用了部分 Boltobserv 地图素材的轮廓和图层，涉及 Simple Radar 和 [Lexogrine](https://github.com/lexogrine)。本仓库未附带这些底图或购买区图片。脚本生成的简化底图使用用户本机游戏数据。
- `hud/radar_assets/smoke-area.svg` 和 `inferno-area.svg` 改绘自 Google Material Symbols Rounded。Google 的 [Apache-2.0](./LICENSES/Apache-2.0.txt) 许可适用于这些图标。

## 图形与配色

- [Material Color Utilities](https://github.com/material-foundation/material-color-utilities) · Google LLC · [Apache-2.0](./LICENSES/Apache-2.0.txt)。管理台使用 npm 版本及[固定的源码快照](./cs-hud-config/src/vendor/material-color-utilities-5b3618b/UPSTREAM.md)。HUD 取色脚本由 `hud/js/hct-team-theme-source.js` 和相关依赖构建。
- [Material Symbols](https://github.com/google/material-design-icons) · Google · [Apache-2.0](./LICENSES/Apache-2.0.txt)。管理台使用 Rounded 字体。
- [Pokémon Cards CSS](https://github.com/simeydotme/pokemon-cards-css) · Copyright © 2022 Simon Goellner · [GPL-3.0](./hud/group3/assets/poke-holo/LICENSE)。2026 年 11 月 9 日为竖版侧卡修改了选择器、纹理路径和显示条件，详见 `rainbow-holo.css`。

## 字体

以下字体按 SIL Open Font License 1.1 分发。作者署名与保留字体名称见相应声明。

- Archivo Black、Barlow Condensed、Bebas Neue、Bodoni Moda、Comfortaa、League Gothic、Quicksand 见 [Fonts-OFL](./LICENSES/Fonts-OFL.txt)。
- Fredoka、霞鹜 975 圆体见 [mew-match](./hud/assets/mew-match)。资源圆体见 [mew-rounded-cn-OFL](./hud/group3/assets/mew-rounded-cn-OFL.txt)。
- Google Sans Flex、M PLUS Rounded 1c、Manrope、Nunito Sans 见 [管理台字体声明](./cs-hud-config/public/fonts)。

## 使用和分发

npm 依赖的版本记录在根目录和管理台的锁文件中，各依赖保留原许可。Counter-Strike 2 和相关游戏素材归 Valve 等相应权利人所有。截图中的队标、肖像、平台标志等由各自权利人持有。项目的代码许可不授予这些素材的使用权。

本地导入工具只复制指定图片。自行打包时，构建工具会包含本地 HUD 资源。分发前请核对文件来源及相应许可，并为所分发的程序提供对应版本的源码和构建说明。

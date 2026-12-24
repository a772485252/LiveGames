# 跑操互动直播

## 换电脑继续开发

```sh
git clone https://github.com/a772485252/LiveGames.git
cd LiveGames
```

直接用浏览器打开 `web/index.html`，无需安装前端依赖。开发时修改 `web/`，单文件演示用根目录的 `live-demo.html`。

修改前端后，在仓库根目录用 PowerShell 运行以下命令并提交生成文件。

```powershell
./scripts/build-offline.ps1
```

推送到 `main` 会触发 GitHub Pages 工作流，发布目录为 `web/`。

## 继续制作角色

- 绿色仙女棒按[元气柴](web/assets/sprites/shiba-run.png)、[蜜桃小兔](web/assets/sprites/bunny-run.png)、[奶白小猫](web/assets/sprites/cat-run.png)的顺序循环换形象。顺序由 `web/js/config.js` 的 `avatars` 数组决定。
- 三种动物共用[配饰图集](web/assets/sprites/outfits.png)。`outfitSheet` 定义裁剪框，角色的 `wardrobe` 定义各帧头饰、领巾和前爪遮挡位置，以及墨镜的位置。
- `web/assets/sprites/` 保留 PNG 母版。角色图集按 256×256 逐帧缩至 128×128，再按原排列导出同名无损 WebP。配饰图集保持原尺寸转为无损 WebP。运行时和离线版使用 WebP，`cell`、锚点和配饰仍用母版坐标。
- 每个角色提供跑步、骑车和滑板三套图集，分别配置在 `runSheet`、`bikeSheet`、`skateSheet`。黄色仙女棒按 `vehicles` 顺序切换个人载具，与领队身份独立。
- 参照柴犬的 `runSheet`，按从左到右、从上到下排列两组落地、收腿、腾空。每帧在 `anchors` 中填写格内头部中心 X、地面 Y、头顶 Y。三种镜头共用 `web/js/painter.js`。

玩法见 [GAMEPLAY](docs/GAMEPLAY.md)，互动事件见 [PROTOCOL](docs/PROTOCOL.md)，开发进度见 [PROGRESS](docs/PROGRESS.md)。

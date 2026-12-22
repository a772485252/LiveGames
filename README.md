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

- 在 `web/js/config.js` 的 `avatars` 中配置角色。小兔已有 `bunny` 条目，补跑步图集即可。小猫需新增条目，数组顺序决定棒棒糖换形象的顺序。
- 头像放在 `web/assets/heads/`，领队滑板和没有可用跑步图集时仍会使用。跑步透明 PNG 放在 `web/assets/sprites/`，文件名使用英文字母、数字、连字符或下划线。
- 参照柴犬的 `runSheet`，按从左到右、从上到下排列两组落地、收腿、腾空。每帧在 `anchors` 中填写格内头部中心 X、地面 Y、头顶 Y。两种镜头共用 `web/js/painter.js`。

玩法见 [GAMEPLAY](docs/GAMEPLAY.md)，互动事件见 [PROTOCOL](docs/PROTOCOL.md)，开发进度见 [PROGRESS](docs/PROGRESS.md)。

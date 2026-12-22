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

查看[角色设计稿与选型说明](docs/design/README.md)。在本机打开 `docs/design/index.html` 可并排查看定稿小狗和候选小兔、小猫。

- 当前只有柴犬。新增小兔或小猫时，在 `web/js/config.js` 的 `avatars` 中参照柴犬添加条目，数组顺序决定棒棒糖换形象的顺序。
- 全身透明 PNG 图集放在 `web/assets/sprites/`，文件名使用英文字母、数字、连字符或下划线。领队使用第 2 帧站板，该帧应有一只脚踩实地面。
- 参照柴犬的 `runSheet`，按从左到右、从上到下排列两组落地、收腿、腾空。每帧在 `anchors` 中填写格内头部中心 X、地面 Y、头顶 Y。两种镜头共用 `web/js/painter.js`。

玩法见 [GAMEPLAY](docs/GAMEPLAY.md)，互动事件见 [PROTOCOL](docs/PROTOCOL.md)，开发进度见 [PROGRESS](docs/PROGRESS.md)。

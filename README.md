# personalization

DSH 插件：在设置中新增「个性化」页面，自定义 DSH Web 界面的背景与组件样式。

- 背景：主题底色或本地上传的图片，可调暗化与模糊。
- 28 个组件：各自的填充色与透明度，带取色器；恢复默认后回到主题色。
- 改动即时生效；偏好存在当前浏览器 origin 的 `localStorage`（桌面与浏览器分开）。
- 页面底部有「恢复默认」「推荐透明度」以及导出 / 导入 JSON。

## 安装

Windows 下双击 `install.cmd`，选择 DSH Desktop 或 web profile；或运行 `powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -Target desktop`。手动安装：把本目录复制到 `~/.dsh/profiles/<profile>/plugins/dsh-personalization`，在 profile 的 `package.json` 加入 `"dsh-personalization": "link:plugins/dsh-personalization"` 并把它加入 `dsh.profile.bundles`，再运行 `pnpm install`、刷新页面或重启 DSH。

内部包名和 Loader id 仍是 `dsh-personalization`，用于兼容已有 profile 与配置。

## 实现与限制

- `settings.section` id 为 `personalization`，页面实现在 `client.js`；`index.js` 是空 Host 行。
- 大部分组件通过 `ctx.theme.overrideTokens()` 改主题 token；少数按当前构建的类名挂样式，DSH 升级改名后那些组件会回到主题原值。
- 面向 DSH 0.3 系列（当前 0.3.0-rc.5）。

## 文件

`client.js`、`index.js`、`package.json` / `cordis.patch.yml`、`locale/*.json`、`icon.svg`、`install.ps1` / `install.cmd` / `uninstall.cmd`、`LICENSE`。

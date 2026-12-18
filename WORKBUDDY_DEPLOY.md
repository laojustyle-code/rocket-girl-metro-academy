# Rocket Girl: Metro Academy — WorkBuddy / CloudBase 一键部署说明

本项目为 **零构建纯静态前端工程**（原生 HTML + CSS + ES Modules，无需 `npm run build`），GitHub 仓库是唯一代码源，WorkBuddy 只需拉取仓库最新 `main` 分支直接托管发布即可。

## 1. 仓库与入口文件
- **GitHub 仓库**：`https://github.com/laojustyle-code/rocket-girl-metro-academy.git`（分支：`main`）
- **统一入口**：`index.html`（进入即见「学生 / 家长」身份选择页；学生免密码直入，家长需输入密码，初始密码 `9805`）
- **独立家长端直达页**：`parent.html`（手机竖屏 / 电脑宽屏自适应，同样由密码 `9805` 保护）
- **必须保留完整目录**：`index.html`、`parent.html`、`css/`、`js/`、`data/`、`assets/`（总计约 6 MB，全部媒体已转码为 WebP / H.264 / MP3）

## 2. 禁止改动约束（给 WorkBuddy 的重要说明）
- **严禁重构或改写** `data/` 下的全部题库 JSON 以及 `js/` 中的做题引擎、动画演出与界面布局；
- WorkBuddy 仅负责：
  1. 拉取 GitHub 最新 `main` 分支静态文件原样部署到 `*.app.workbuddy.host`（CloudBase 静态托管）；
  2. （可选增强）在 `index.html` 和 `parent.html` 注入当前 CloudBase 环境的 `@cloudbase/js-sdk` 与 `window.__CLOUDBASE_ENV_ID__`，以便 [js/cloudbase-bridge.js](js/cloudbase-bridge.js) 自动启用：
     - **CloudBase AI+**（`ai.createModel("cloudbase")`，消耗 CloudBase 资源点，无需任何第三方 API Key）；
     - **CloudBase 云数据库集合 `rg_academy_state`**（实现孩子平板端与家人手机端跨设备同步学情与关卡开放状态）。

# Rocket Girl: Metro Academy — WorkBuddy / CloudBase 全栈托管部署指南

本项目采用 **「GitHub 纯源码托管 + WorkBuddy / CloudBase 一键全栈部署」** 架构：
- 前端为 **零构建纯静态工程**（原生 HTML + CSS + ES Modules，无需 `npm run build`）；
- 后端提供 **2 个零依赖 Node.js CloudBase 云函数**（全部密钥通过服务器端环境变量注入，**绝不写入 GitHub 或前端代码**，所有打开链接的家庭/朋友均可免配置直接使用真实语音评测与手写 OCR）。

---

## 1. 仓库与文件结构
- **GitHub 仓库**：`https://github.com/laojustyle-code/rocket-girl-metro-academy.git`（分支：`main`）
- **统一入口**：`index.html`（进入即见「学生 / 家长」身份选择页；学生免密码直入，家长需输入密码，初始密码 `9805`）
- **独立家长端**：`parent.html`（手机竖屏 / 电脑宽屏自适应，同样由密码 `9805` 保护）
- **静态托管必须保留目录**：`index.html`、`parent.html`、`css/`、`js/`、`data/`、`assets/`
- **CloudBase 云函数目录**（纯 Node.js 原生零依赖，无需 `npm install`）：
  - `cloudfunctions/rg-xunfei-auth/` — 讯飞语音评测（ISE）服务器端预签名云函数
  - `cloudfunctions/rg-ocr-proxy/` — DeepSeek 手写汉字 OCR 服务器端代理云函数

---

## 2. 禁止改动约束（给 WorkBuddy 的重要说明）
- **严禁重构、删减或改写** `data/` 下的 177 道题库 JSON 以及 `js/` 中的做题引擎、动画演出与界面布局；
- **严禁将任何第三方 API Key / APISecret 硬编码到 HTML、JS 或提交到 GitHub 仓库**；
- WorkBuddy 仅负责：
  1. 将仓库静态根目录原样部署至 CloudBase 静态网站托管（`*.app.workbuddy.host`）；
  2. 在 `index.html` 和 `parent.html` 的 `<head>` 中注入当前 CloudBase 环境的 `@cloudbase/js-sdk` 与 `window.__CLOUDBASE_ENV_ID__ = "<当前环境ID>"`，自动激活：
     - **CloudBase AI+**（`ai.createModel("cloudbase")`，直扣 CloudBase 资源点，无需额外 API Key）；
     - **CloudBase 云数据库集合 `rg_academy_state`**（跨设备同步孩子做题进度、学情分析与家长关卡开关，建议开启匿名登录读写权限）；
     - **自动无密调用云函数 `rg-xunfei-auth` 与 `rg-ocr-proxy`**；
  3. 部署仓库中自带的两份零依赖云函数 `cloudfunctions/rg-xunfei-auth` 和 `cloudfunctions/rg-ocr-proxy`（函数名保持 `rg-xunfei-auth` 与 `rg-ocr-proxy` 一致，运行环境选择 Node.js 18+）。

---

## 3. 云函数环境变量配置清单（部署完成后在 CloudBase 控制台填写）

所有密钥**只配置在 CloudBase 控制台 → 云函数 → 环境变量**中，访客浏览器零暴露：

### 云函数 1：`rg-xunfei-auth`（讯飞语音评测 ISE 预签名）
| 环境变量名 | 必填 | 说明 |
| :--- | :---: | :--- |
| `XUNFEI_APP_ID` | 是 | 讯飞开放平台语音评测（流式版 ISE）AppID |
| `XUNFEI_API_KEY` | 是 | 讯飞开放平台 APIKey |
| `XUNFEI_API_SECRET` | 是 | 讯飞开放平台 APISecret（永不发给前端） |

### 云函数 2：`rg-ocr-proxy`（DeepSeek 手写汉字 OCR 代理）
| 环境变量名 | 必填 | 说明 |
| :--- | :---: | :--- |
| `OCR_API_KEY` | 是 | DeepSeek OCR 或兼容 OpenAI Vision 多模态接口的 API Key |
| `OCR_BASE_URL` | 否 | 默认 `https://api.deepseek.com`（若用硅基流动等中转可填对应 `/v1` 地址） |
| `OCR_MODEL` | 否 | 默认 `deepseek-ocr`（可按实际平台填写 `deepseek-vl2` 等支持 `image_url` 的视觉模型名） |

> 注：在环境变量尚未填写前，前端会自动平滑降级为内置高容错模拟语音与本地手写评估，整站不会报错或卡关；环境变量填好保存后立即对所有访问该网址的设备生效，无需重新部署前端。

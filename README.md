# 虎窝导航 (Huwo Nav)

一个基于 Cloudflare Pages 和 Workers 的网址导航站点，支持添加、删除、编辑、导入收藏夹等功能，整站由一个访问密码保护。

## 功能特性
- 🔐 整站访问密码保护（登录后编辑直接开关，不再单独设编辑密码）
- ➕ 添加新的导航站点
- ✏️ 编辑现有站点信息
- 🗑️ 批量删除站点
- 📥 导入浏览器导出的收藏夹文件 (HTML 格式)
- ⭐ 常用站点：默认打开的分类，编辑模式下点站点卡片右上角的星标即可加入/移出，站点同时保留在原分类里
- 📂 分类管理（添加 / 重命名 / 删除分类，删除分类会同时删除该分类下的站点，删除前会二次确认）
- ↕️ 分类排序：编辑模式下点分类旁的 ↑ ↓ 调整顺序，顺序保存在 KV 里，换设备也一样；“常用站点”固定在第一位，不参与排序
- ↕️ 网址块排序：编辑模式下拖动卡片调整顺序（拖到卡片上插到它前面，拖到网格空白处放到最后），手机上可用卡片下方的 ← → 按钮逐个移动；顺序按分类保存在 KV 里，换设备也一样；在“常用站点”里拖动只改常用顺序，不影响原分类里的顺序；搜索时不能拖动
- 🏷️ 按分类展示站点
- 📱 响应式设计，适配桌面和移动设备
- 🌐 支持环境变量配置网站名称和背景图片；访问密码在 Cloudflare Pages 的环境变量 `SITE_PASSWORD` 里设置

## 技术栈
- **前端**：React + Vite + Tailwind CSS
- **后端**：Cloudflare Pages Functions
- **存储**：Cloudflare KV
- **部署**：Cloudflare Pages

## 快速开始

### 本地开发
1. 克隆项目
2. 安装依赖：
   ```bash
   npm install
   ```
3. 启动开发服务器：
   ```bash
   npm run dev
   ```
4. 访问 http://localhost:5173

### 部署到 Cloudflare Pages

1. 登录 Cloudflare 控制台
2. 创建一个新的 Pages 项目
3. 连接 GitHub 仓库
4. 配置构建参数：
   - 构建命令：`npm run build`
   - 构建输出目录：`dist`
5. 在 Workers KV 中创建一个名为 `NAV_SITES` 的命名空间，并在 Pages 项目设置中绑定它（变量名：`NAV_SITES`）
6. 在 Pages 项目设置中添加环境变量：
   - `SITE_PASSWORD`：站点访问密码（服务端校验，登录后编辑直接开关，不再单独设编辑密码）。注意不要用 `VITE_` 前缀——`VITE_` 变量会被打包进前端 JS，任何人看源码都能拿到密码。改密码后需要重新部署，旧登录 Cookie 会自动失效。
   - `VITE_SITE_NAME`：设置你的自定义网站名称
   - `VITE_BG_IMAGE_URL`：背景图片来源网址，填完整的图片地址（见下面的“背景图片说明”）。不填则用默认的每日 Bing 壁纸
7. 部署项目

### 访问密码说明

- 只有一个密码：`SITE_PASSWORD`，既是站点访问密码，也是编辑的凭证，登录一次即可浏览和编辑，有效期 30 天（HttpOnly Cookie `nav_auth`）。
- 密码校验在服务端完成（`functions/api/auth.js`），`/api/sites` 和 `/api/import` 未登录会返回 401，绕过前端直接调接口也进不去。
- 如果没有配置 `SITE_PASSWORD`，站点不设防，直接放行。
- 本地开发（`npm run dev`）没有 Pages Functions，登录页会直接进入空站预览版面，数据只从线上 KV 取。

### 背景图片说明

- 变量名：`VITE_BG_IMAGE_URL`，在 Cloudflare Pages 的 Settings > Environment variables 里设置，填完整的图片地址，例如 `https://example.com/bg.jpg`。
- 优先级：设置了该变量就用变量里的图片，没设置就用默认的每日 Bing 壁纸（`https://api.xsot.cn/bing`）。
- 改变量后需要重新部署才生效；本地开发可以在项目根目录建一个 `.env` 文件写 `VITE_BG_IMAGE_URL=你的图片地址` 后再 `npm run dev` 预览。
- 图片地址请用 `https://` 开头的地址，`http://` 的图片在 https 站点上可能被浏览器拦截而不显示。

## 项目结构
- `functions/`: Cloudflare Pages Functions (API 后端)
- `src/`: 前端 React 组件
- `wrangler.toml`: Wrangler 配置

## 许可协议
MIT License

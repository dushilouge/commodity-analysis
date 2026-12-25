# 大宗商品分析

一个免费的图文研判展示网站：每天从 **螺纹钢、黄金、白银、原油、碳酸锂、鸡蛋、生猪** 7 个品种中自由组合 **5 个**发布，支持在后台修改文字、上传 1—6 张K线图片，发布后网站自动更新。

- 前台首页：`index.html`
- 管理后台：`admin.html`
- 在线地址：https://dushilouge.github.io/commodity-analysis/
- 后台地址：https://dushilouge.github.io/commodity-analysis/admin.html

## 免费在哪里？

| 需要的东西 | 用的免费服务 | 费用 |
| --- | --- | --- |
| 服务器 / 托管 | GitHub Pages（GitHub Actions 自动部署） | 0 元 |
| 域名 | `dushilouge.github.io/commodity-analysis`（GitHub 免费子域名，HTTPS） | 0 元 |
| 后台与数据库 | GitHub 仓库本身：文字存 `data/site.json`，图片存 `images/` | 0 元 |
| 管理登录 | GitHub Fine-grained Token（只授权这一个仓库） | 0 元 |

不需要买服务器、域名、数据库，也不需要安装任何依赖。想用自己的域名也可以后续在 GitHub Pages 里绑定。

## 每天怎么更新内容

1. 打开后台地址，用 GitHub Token 登录（首次需要按页面里的“如何获取 Token”生成一个，之后浏览器会记住并自动连接）。
2. 在左侧 **今日发布品种** 里勾选今天要发布的 5 个品种（7 选 5，点击品种名称可切换编辑对象）。
3. 在右侧编辑该品种的文字：日期、周期、方向、信心程度、标题、走势摘要、关键支撑、关键压力、未来情景、判断失效条件、关联逻辑。
4. 在“K线图片管理”里上传图片（每个品种 1—6 张，自动压缩为 JPG；可设封面、调整顺序、删除）。可以点“预览草稿”查看前台效果。
5. 在“首页设置”里可以改首屏标题、导语，以及右侧“今日重点”卡片显示哪个品种。
6. 点击顶部 **发布更新**。后台会把文字和图片提交到 GitHub，GitHub Pages 约 1 分钟后自动更新网站。

> 说明：编辑内容会先自动保存在你当前浏览器的本地草稿（IndexedDB）里，不会立刻公开；只有点击“发布更新”成功后访客才能看到。每天被替换掉的旧内容会保留在“历史版本”中（每个品种最多 5 个），可以恢复后重新发布。

## 如何获取后台 Token（首次一次）

1. 打开 GitHub：<https://github.com/settings/personal-access-tokens/new>
2. Token name 随便填（如 `commodity-admin`），Expiration 选择方便的时间。
3. **Repository access** 选 `Only select repositories`，只勾选 `dushilouge/commodity-analysis`。
4. **Repository permissions** 里找到 `Contents`，设为 `Read and write`（`Metadata` 会自动变成只读，不用改）；其他权限都不需要。
5. 点 Generate token，复制 `github_pat_…` 粘贴到后台登录框。

Token 只保存在你本机浏览器的 localStorage 中，只直接访问 `api.github.com`；过期后重新生成一个替换即可。

## 本地预览

```powershell
node tools/serve.mjs
```

然后打开 <http://127.0.0.1:5173/>，后台在 <http://127.0.0.1:5173/admin.html>。

- 后台点“仅本地预览”可以离线编辑，内容只保存在本机浏览器，不会公开。
- 如果直接用浏览器双击打开 `index.html`（file://），页面也能显示（会使用 `assets/seed.js` 里的示例数据）。后台的“连接 GitHub 发布”功能需要页面运行在 http(s) 下。
- 重新生成默认示例K线图：`node tools/make-charts.mjs`

## 文件结构

```
index.html                 前台首页（展示）
admin.html                 管理后台
assets/
  config.js                仓库配置（owner/repo、branch）
  styles.css               前台 + 后台样式
  store.js                 数据规范化、校验、IndexedDB 草稿、GitHub API
  app.js                   前台渲染逻辑
  admin.js                 后台逻辑（编辑、图片、发布、历史、备份）
  seed.js                  默认示例数据（站点加载失败时兜底）
  charts/*.svg             示例K线图（非真实行情）
data/site.json             网站的全部公开内容（后台发布时更新）
images/                    后台上传的图片（发布时写入）
.github/workflows/deploy.yml   GitHub Pages 自动部署
tools/                     本地预览服务器与示例图生成脚本
```

## 部署（已配置好，供参考）

仓库已包含 `.github/workflows/deploy.yml`：推送到 `main` 分支后，GitHub Actions 自动把整个目录发布到 GitHub Pages。在仓库的 **Settings → Pages → Build and deployment** 里，Source 应为 **GitHub Actions**。若部署失败，可在仓库 **Actions** 页查看日志并点击 Re-run jobs。

如果以后复制到别的仓库或账号：修改 `assets/config.js` 里的 `repo`（并在后台登录时填写新的仓库），再按上面的方式开启 Pages 即可。

## 说明与风险提示

- 默认内容为示例数据（K线图为程序生成的示意图，非真实行情），页面会标注“示例内容”。正式使用时直接在后台上传真实复盘图文并发布，示例标记会自动取消。
- 本站内容仅作研究记录与展示，不构成任何投资建议。期货及衍生品交易风险较高，请独立判断并自行承担风险。

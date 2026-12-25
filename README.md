# 大宗商品分析

一个免费的图文研判展示网站：每天从 **螺纹钢、黄金、白银、原油、碳酸锂、鸡蛋、生猪** 7 个品种中自由组合 **5 个**发布，支持在后台修改文字、上传 1—6 张K线图片，发布后网站自动更新。

- 前台首页：<https://dushilouge.github.io/commodity-analysis/>
- 管理后台：<https://dushilouge.github.io/commodity-analysis/admin.html>
- GitHub 仓库：<https://github.com/dushilouge/commodity-analysis>

## 免费在哪里？

| 需要的东西 | 用的免费服务 | 费用 |
| --- | --- | --- |
| 服务器 / 托管 | GitHub Pages（从仓库的 `gh-pages` 分支自动构建发布） | 0 元 |
| 域名 | `dushilouge.github.io/commodity-analysis`（GitHub 免费子域名，自带 HTTPS） | 0 元 |
| 后台与数据库 | GitHub 仓库本身：文字存 `data/site.json`，图片存 `images/` | 0 元 |
| 管理登录 | GitHub Fine-grained Token（只授权这一个仓库） | 0 元 |

不需要买服务器、域名、数据库，也不需要安装任何依赖。想用自己的域名也可以以后在 GitHub Pages 设置里绑定。

## 每天怎么更新内容

1. 打开后台地址，用 GitHub Token 登录（首次需要按页面里的“如何获取 Token”生成一个；之后浏览器会记住并自动连接）。
2. 在左侧 **今日发布品种** 里勾选今天要发布的 5 个品种（7 选 5，正好 5 个；点击品种名称可切换右侧编辑对象）。
3. 在右侧编辑该品种的文字：日期、周期、方向、信心程度、标题、走势摘要、关键支撑、关键压力、未来情景、判断失效条件、关联逻辑。
4. 在“K线图片管理”里上传图片（每个品种 1—6 张，自动压缩为 JPG；可设封面、调整顺序、删除）。
5. 在“首页设置”里可以改首屏标题、导语，以及右侧“今日重点”卡片显示哪个品种。
6. 想看效果可点顶部 **预览草稿**（只在你本机可见，不会公开）。
7. 点击顶部 **发布更新**。后台会把文字和图片提交到 GitHub 仓库的 `gh-pages` 分支，GitHub Pages 约 1 分钟后自动更新网站。

> 编辑内容会先自动保存在你当前浏览器的本地草稿（IndexedDB）里，不会立刻公开；只有“发布更新”成功后访客才能看到。被替换掉的旧内容会保留在“历史版本”中（每个品种最多 5 个），可以恢复为草稿后重新发布。

## 如何获取后台 Token（首次一次）

1. 打开 <https://github.com/settings/personal-access-tokens/new>（GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token）。
2. Token name 随便填（如 `commodity-admin`），Expiration 选一个方便的时间（过期后重新生成替换即可）。
3. **Repository access** 选 `Only select repositories`，只勾选 `dushilouge/commodity-analysis`。
4. **Repository permissions** 里找到 `Contents`，设为 `Read and write`（`Metadata` 会自动变为只读，不用改）；其他权限都不需要。
5. 点 Generate token，复制 `github_pat_…` 粘贴到后台登录框，点“连接 GitHub 并进入后台”。

Token 只保存在你本机浏览器的 localStorage 中，只直接访问 `api.github.com`。

## 本地预览

```powershell
node tools/serve.mjs
```

然后打开 <http://127.0.0.1:5173/>，后台在 <http://127.0.0.1:5173/admin.html>。

- 后台点“仅本地预览”可以离线编辑，内容只保存在本机浏览器，不会公开。
- 直接双击打开 `index.html` 也能看到页面（使用 `assets/seed.js` 里的示例数据）；但后台的 GitHub 登录/发布功能需要页面运行在 http(s) 下。
- 重新生成默认示例K线图：`node tools/make-charts.mjs`

## 分支与文件结构

- `gh-pages` 分支：**对外发布的网站**，GitHub Pages 从这里构建；后台“发布更新”会写入该分支的 `data/site.json` 和 `images/`。修改页面样式/脚本后也要更新到这个分支才会生效。
- `main` 分支：源代码存放处（与 gh-pages 内容相同，便于浏览）。
- 仓库默认分支保持 `main`，后台登录框里的“分支”默认已填 `gh-pages`（在 `assets/config.js` 中配置）。

```
index.html                 前台首页（展示）
admin.html                 管理后台
assets/
  config.js                仓库配置（repo、branch）
  styles.css               前台 + 后台样式
  store.js                 数据规范化、校验、IndexedDB 草稿、GitHub API
  app.js                   前台渲染逻辑
  admin.js                 后台逻辑（编辑、图片、发布、历史、备份）
  seed.js                  默认示例数据（站点加载失败时兜底）
  charts/*.svg             示例K线图（程序绘制，非真实行情）
data/site.json             网站的全部公开内容（后台发布时更新）
images/                    后台上传的图片（发布时写入）
tools/                     本地预览服务器与示例图生成脚本
```

## 常见问题

- **发布后多久生效？** 通常 30—90 秒，GitHub Pages 构建完成后刷新页面即可；发布成功后后台会提示。
- **发布失败怎么办？** 看后台底部的错误提示：401 是 Token 无效/过期；403 是 Token 没给 Contents 写权限或请求太频繁；409 是线上内容被别处更新了，先点“恢复为线上”再改。网络原因失败时直接再点一次“发布更新”即可（已上传的图片会复用）。
- **Token 会泄露吗？** 只存在你自己的浏览器里，直接发给 GitHub；请不要在公共电脑上勾选记住或使用后点“退出登录”清除。
- **换电脑/清浏览器缓存后内容会丢吗？** 已发布的内容在 GitHub 仓库里不会丢；只有尚未发布的本地草稿存在浏览器中，重要修改请及时发布，或用“导出备份 JSON”留档。
- **如何用自己的域名？** 仓库 Settings → Pages → Custom domain 里绑定，然后按提示在域名服务商处添加 CNAME 解析（免费域名服务另行申请）。

## 说明与风险提示

- 默认内容为示例数据（K线图为程序生成的示意图，非真实行情），页面会标注“示例内容”。正式使用时直接在后台上传真实复盘图文并发布，修改过的品种会自动取消示例标记。
- 本站内容仅作研究记录与展示，不构成任何投资建议。期货及衍生品交易风险较高，请独立判断并自行承担风险。

# 发布到 GitHub

## 首次发布源码

1. 登录 GitHub，打开 https://github.com/new 。
2. 仓库名填写 `bilibili-study-guard`。描述建议：`A Chromium extension with an editable Bilibili creator allowlist for focused learning.`
3. 想公开展示就选择 Public。不要初始化 README、.gitignore 或 License，本地已有这些文件。
4. 创建后复制仓库 HTTPS 地址，例如 `https://github.com/你的用户名/bilibili-study-guard.git`。
5. 在本地仓库配置 `origin` 并推送 `main`。已有 `origin` 时先核对其地址，不要直接覆盖。

```powershell
git remote add origin https://github.com/你的用户名/bilibili-study-guard.git
git push -u origin main
```

如果 Git Credential Manager 打开浏览器要求登录，由账号本人完成登录。不要把密码、令牌写入仓库、聊天或 remote URL。

Git 历史包含提交者姓名与邮箱，推送会同时上传这些历史元数据。当前历史作者配置与新提交一致；如希望改用 GitHub noreply 邮箱，应在首次推送前决定如何处理已有历史。

## 发布安装包

本地 `releases/` 目录被 Git 忽略，安装包应作为 GitHub Release 附件上传，而不是提交进源码。

1. 在仓库页进入 Releases → Draft a new release。
2. 标签填写 `v1.2.0`，目标选择当前完整功能对应的提交，标题填写 `v1.2.0 — 自定义学习名单`。若标签已存在，先确认它是否指向当前代码；替换附件不会自动更新标签。
3. 把 `CHANGELOG.md` 中本版本的条目复制到发布说明。
4. 在完成 Edge、Chrome 手动验收前勾选 Pre-release，保留“浏览器验收待完成”的说明。
5. 上传 `releases/bilibili-study-guard-v1.2.0.zip` 后发布。新安装不预置 UP 主，已有用户升级保留本地名单。

用户下载 ZIP 后必须先解压，再在扩展页“加载解压缩的扩展”中选择含 `manifest.json` 的目录。浏览器不能直接把 ZIP 当作已上架扩展安装。

## 每次更新

同步更新 `manifest.json`、`package.json` 的版本与 CHANGELOG，运行测试和校验后提交并推送，再创建对应版本的 Release。

```powershell
node --test tests/*.test.js
node scripts/validate.mjs
```

公开源码前可检查 `git status --short` 和 `git diff --cached`。截图、PDF、Word 展示材料也会随仓库公开，应由项目所有者确认内容适合公开。

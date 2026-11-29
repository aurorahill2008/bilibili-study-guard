# 发布 v1.2.1

准备目录：`D:\Claude\work\bilibili-study-guard-release-v1.2.2`，分支 `release/v1.2.2`（目录与分支名称保留，不代表发布版本）。
桌面“校外学习”实际是指向 D 盘的目录联接。本次使用独立克隆，未改原目录或浏览器数据。

## 验证与打包

需要可在终端运行的 Node.js 与 Python 3，无第三方依赖。找不到命令时先将已有运行时加入 PATH。

```powershell
Set-Location 'D:\Claude\work\bilibili-study-guard-release-v1.2.2'
python scripts/package_release.py
```

脚本运行全部测试、静态校验与空默认名单检查；解压 ZIP 后逐文件比较、检查版本和 JavaScript。仅含 11 个运行文件，包含 focus.js，不含文档、截图、Git 历史或个人配置。已有同名 ZIP 时停止；重建前先把旧包移到别处。

## 浏览器验收（尚未执行）

Chrome、Edge 各使用独立测试用户配置，不登录同步账号。将 ZIP 解压到稳定目录，在扩展页开启开发者模式，加载含 manifest.json 的文件夹。

| 操作 | 预期 |
| --- | --- |
| 首次打开 | 空名单；B 站视频和空间默认拦截 |
| 添加作者、访问其视频和空间、再移除 | 添加后放行，移除后打开页重新校验 |
| 设置几分钟后的专注，先暂停 | B 站临时放行，社交网站仍拦截 |
| 保存相同或修改后的定时、关闭再开启 | 当前暂停结束，次数不返还 |
| 专注开始时保留非名单页面打开 | 恢复拦截，定时编辑锁定 |
| 专注中添加或移除作者 | 名单操作后定时按钮保持锁定 |
| 暂停自然到期、提前恢复、浏览器重启 | 恢复守护，同一时段次数仍已使用 |
| 跨午夜定时 | 边界正确，下一个非专注时段获得新次数 |

原安装升级：不要卸载或更换加载目录。先记录原名单，再经本人确认将新版运行文件复制到原目录，重新加载扩展并刷新旧主页、B 站标签页，核对名单保留。本次未覆盖原安装，未完成这一手动验证；自动测试已覆盖旧名单保留。

## 选择并提交文件

此次不提交此前生成的作品集修改，不使用 `git add .`。历史仓库已有截图、PDF、Word 等展示材料，它们仍包含在源码历史中；本次未审查二进制材料，但安装 ZIP 不含它们。文本示例 UID 不是预置名单。

以下命令逐条执行，每条成功后再继续：

```powershell
git status --short
git add -- manifest.json package.json background.js policy.js focus.js guard.js home.html home.css home.js social.html README.md CHANGELOG.md docs/publishing.md scripts/validate.mjs scripts/package_release.py tests/background.test.js tests/policy.test.js tests/focus.test.js tests/ui.test.js
git diff --cached --stat
git diff --cached --check
git diff --cached
git commit -m "fix: prepare v1.2.1 focus guard public release"
```

检查暂存区只含上述文件。`releases/` 已被忽略，不把安装 ZIP 提交进源码。提交者姓名和邮箱会随提交公开。

## 推送源码

2026-11-29 复查发现旧的 v1.2.1 标签指向早期代码，但没有对应 Release。版本已从 1.2.2 改为 1.2.1；必须经项目所有者确认后，将旧标签重新指向版本修正提交，并清理误建的 v1.2.2 标签。标签修正前不要发布。推送前检查：

```powershell
git remote -v
git fetch origin
git log --oneline HEAD..origin/main
git ls-remote --tags origin refs/tags/v1.2.1
```

origin 应为 `https://github.com/aymyc10086-crypto/bilibili-study-guard.git`。提交差异应无输出；标签输出必须与待发布提交核对，禁止直接使用指向旧代码的标签。

```powershell
git push origin HEAD:main
git rev-parse HEAD
```

由本人完成凭据管理器的登录。推送被拒绝时停止，不使用强制推送。未暂存的展示材料修改不会进入这次提交。

## 创建 GitHub Release

1. 打开 [Releases](https://github.com/aymyc10086-crypto/bilibili-study-guard/releases)，点击 Draft a new release。
2. 确认旧标签已获批准修正，然后选择 `v1.2.1`，核对标签提交等于上一步输出的 HEAD。不要另行创建同名标签。
3. 标题使用 `v1.2.1 — 定时专注与暂停缓冲`，复制 CHANGELOG 中 1.2.1 的条目与验证状态作为说明。
4. 上传 `releases/bilibili-study-guard-v1.2.1.zip`，说明先解压再加载扩展。用户应选择此附件，而非自动生成的 Source code ZIP。
5. 双浏览器验收未完成时勾选 This is a pre-release，保留“35 项测试和静态校验通过，完整浏览器验收待完成”的说明；也可先保存草稿。
6. 核对提交、附件、说明后由本人点击发布；完成 Chrome、Edge 验收后再取消预发布标记。

参考 [GitHub 官方发布步骤](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)。

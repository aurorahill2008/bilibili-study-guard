# Bilibili Study Guard

一个通过人机协作完成的 Chromium Manifest V3 扩展：只保留指定 B 站学习账号的视频和个人空间，并在导航层面拦截抖音、微博和小红书。

> 项目定位是个人自律工具，不是不可卸载的家长控制或企业安全产品。

![学习主页](docs/screenshots/study-home.png)

## 为什么做这个项目

B 站同时包含学习资源和强推荐娱乐内容。单纯屏蔽整个网站会丢失有价值的课程，只依赖意志力又容易被首页、热门和推荐视频带走注意力。因此，本项目采用“作者白名单 + 默认拒绝”的策略：只有能够确认属于三个学习账号的视频才会显示。

允许的账号：

| 创作者 | UID | 主题 |
| --- | ---: | --- |
| 江协科技 | `383400717` | 单片机、嵌入式与电子技术 |
| 硬件茶谈 | `14871346` | 电脑硬件原理与装机知识 |
| 穗穗西语 | `700855596` | 西班牙语课程与日常表达 |

## 核心能力

- 在 `document_start` 隐藏 B 站页面，判定完成前不显示内容，避免视频短暂闪现。
- 从视频 URL 提取 BV 号，通过 B 站公开接口查询 `owner.mid`，只放行白名单作者。
- API 超时、异常、无作者数据或扩展通信失败时默认拦截，即 fail-closed。
- 监听 B 站单页应用的历史记录更新，重新判断无刷新跳转。
- 使用 `declarativeNetRequest` 拦截抖音、微博、小红书及常用短链。
- 不读取登录 Cookie；作者查询只提交公开 BV 号。

## 架构

```mermaid
flowchart LR
    A[浏览器导航] --> B{B 站页面?}
    B -- 否 --> C[DNR 社交网站规则]
    B -- 是 --> D[document_start 隐藏页面]
    D --> E{允许的个人空间?}
    E -- 是 --> F[显示页面]
    E -- 否 --> G{视频页?}
    G -- 否 --> H[学习主页]
    G -- 是 --> I[CHECK_VIDEO]
    I --> J[B 站公开 API 查询 owner.mid]
    J --> K{UID 在白名单?}
    K -- 是 --> F
    K -- 否或异常 --> H
```

`policy.js` 是唯一策略来源；`guard.js` 负责页面级判断，`background.js` 负责跨域 API 查询与 SPA 导航通知，`rules.json` 负责浏览器导航层面的静态拦截。

## 安装

1. 在 Edge 打开 `edge://extensions`，或在 Chrome 打开 `chrome://extensions`。
2. 开启“开发者模式”。
3. 选择“加载解压缩的扩展”，并选择本项目目录。
4. 安装后不要移动或删除项目目录。

## 验证

本项目只依赖 Node.js 运行测试，不需要安装第三方包：

```bash
node --test tests/*.test.js
node scripts/validate.mjs
node scripts/verify-api.mjs
```

手动验收矩阵：

| 场景 | 预期结果 |
| --- | --- |
| 三个指定作者的视频与个人空间 | 正常显示 |
| 其他作者的视频 | 跳转学习主页 |
| 首页、热门、搜索、直播、番剧 | 跳转学习主页 |
| API 超时或返回异常 | 默认拦截 |
| 抖音、微博、小红书 | 跳转本地提示页 |
| 普通非 B 站网站 | 不受影响 |

## 人机协作说明

项目由用户提出真实需求、确定允许名单和验收标准，并完成两款浏览器的部署与实际验证；AI 工具协助比较实现方案、生成初版代码、定位安装与导航问题、补充测试和整理文档。详细过程见 [AI 协作记录](docs/ai-collaboration.md)。

这种分工强调“会定义问题、会判断方案、会验证结果”，而不是把 AI 生成代码描述成完全独立手写。

## 项目展示材料

- [可编辑 Word 项目速览](output/docx/bilibili-study-guard-project-brief.docx)
- [两页 PDF 项目速览](output/pdf/bilibili-study-guard-project-brief.pdf)
- [简历与联系导师文案](docs/resume-and-email.md)
- [导师可能追问的问题](docs/interview-notes.md)

## 限制与改进方向

- 用户仍可手动停用扩展，或换用未安装扩展的浏览器。
- 依赖 B 站公开接口和页面 URL 结构；平台变更后需要更新。
- 当前白名单写在本地策略文件中，后续可增加带校验的设置页。
- 目前只放行视频和个人空间，不放行直播、番剧和专栏。

## License

[MIT](LICENSE)

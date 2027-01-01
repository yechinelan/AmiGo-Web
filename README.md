# AmiGO Lite · 阿米诺斯文明人生模拟器

当前版本：**dev-beta-2209**（定义在 [src/version.ts](src/version.ts)，显示在个人中心「关于我们」与致谢名单末尾）

以阿米诺斯维基世界观（19 世纪架空工业国家卡罗尼亚帝国）为背景的 Web 人生模拟游戏。前端采用 **React 19 + TypeScript + Vite + Tailwind CSS v4**，后端基于 **Cloudflare Workers + D1** 自建账号、云存档、社交动态墙与赛季排行榜，支持简体中文、繁体中文与英文三语切换及 **Bilibili Toy SDK** 登录同步。

## 一、文档导航

| 类别 | 文档 | 说明 |
| --- | --- | --- |
| 开发与运维 | [guides/ARCHITECTURE.md](guides/ARCHITECTURE.md) | 完整目录结构、前端规则库、组件与 Worker 后端模块说明 |
| 开发与运维 | [guides/DEPLOY.md](guides/DEPLOY.md) | Cloudflare Workers / D1 / Resend 上线部署核对清单 |
| 开发与运维 | [guides/FEATURES.md](guides/FEATURES.md) | 已完成全部系统功能、开发测试工具与已归档功能清单 |
| 经济与系统设计 | [ECONOMY_DESIGN.md](ECONOMY_DESIGN.md) | 卡罗尼亚帝国经济体系、物价指数、税制、奴隶与私装设计 |
| 经济与系统设计 | [FARM_DESIGN.md](FARM_DESIGN.md) | 帝国农场经营系统设计与三档农庄数值规则 |
| 经济与系统设计 | [SOVIET_ECONOMY_DESIGN.md](SOVIET_ECONOMY_DESIGN.md) | 第二赛季阿米诺斯苏维埃时期（1920.02–1991.05）体制预设 |
| 经济与系统设计 | [FEDERAL_ECONOMY_DESIGN.md](FEDERAL_ECONOMY_DESIGN.md) | 第三赛季阿米诺斯联邦共和国时期（1991.05 起）与三赛季衔接设计 |
| 验证与存储 | [SIMULATION_REPORT.md](SIMULATION_REPORT.md) | 20 种子 × 50 年无头长周期数值压测报告与调优复验对照 |
| 验证与存储 | [worker/SAVE_DESIGN.md](worker/SAVE_DESIGN.md) | 云存档白名单、历史快照、多设备冲突对比与导出删除规范 |
| 多语言与历史档案 | [src/i18n/README.md](src/i18n/README.md) | 简繁英三语包维护说明与后续语言扩展范围 |
| 多语言与历史档案 | [archive/undefined.md](archive/undefined.md) / [archive/bug.md](archive/bug.md) | 只读历史决策记录（文中「第 N 题」索引）与早期缺陷修复归档 |

## 二、技术栈与本地运行

- **前端**：React 19、TypeScript 5.8、Vite 6、Tailwind CSS v4（`@tailwindcss/vite`）、`motion`、`lucide-react`、`simple-icons`、`recharts`、`howler`、`i18next`、`relationship.js`、`@fontsource` 自托管字体。
- **后端**：Cloudflare Workers（`worker/`，Hono 路由）+ D1 数据库 + Resend 邮件验证；另支持 Bilibili Toy SDK 资料同步。

```bash
npm install
cp .dev.vars.example .dev.vars   # 后端本地环境变量（开发模式邮件链接输出到控制台）
npm run db:migrate:local         # 首次运行及新增迁移后在本地 D1 建表
npm run build                    # 后端托管 dist/，首次启动前构建一次
npm run worker:dev               # 终端 1：启动后端（端口 8787）
npm run dev                      # 终端 2：启动前端（端口 3000，/api 转发到 8787）
npm run lint                     # 类型检查（前端 + Worker）
npm test                         # 单元测试：前端规则库（happy-dom）+ Worker 接口（workerd + 内存 D1）
```

- 在 `.env.local` 设置 `VITE_SKIP_AUTH=true` 可跳过登录直接调试（仅开发模式生效）；右下角紫色扳手为开发测试工具，不打入生产构建。
- 上线前请逐项核对 [guides/DEPLOY.md](guides/DEPLOY.md)。

## 三、游戏流程

```text
[1. 登录]
  App 加载 -> /api/auth/me 检测会话（离线回退本地缓存）
    ├─ 未登录 ──> AuthScreen（邮箱 / B 站）
    ├─ 邮箱未验证 ──> EmailVerificationScreen
    └─ 已登录 ──> 主界面（顶部栏 + 角色 / 功能 / 推演 / 日志 / 家族，支持切换简洁模式）

[2. 一生与世代]
  出生登记（8 岁，随机八大阶层与家族出身）
    └─ 推进月份：工资/零花/房租/实业/农场 -> 生活费/居家/车马/税单 -> 银行/黄金/股市 -> 健康疾病 -> 家族/推演/历史大事件/拍卖会
         ├─ 16 岁起正式就业或入读高等学府，18 岁起置产、成婚、办厂、置办农庄
         ├─ 1920.02 帝国覆亡切入苏维埃时期（废爵、解放奴籍、缴械私装、俄资清算与土改）
         └─ 寿终或健康归零 -> 遗产税与析产 -> 子孙或手足继承延续家族，或重开人生
```

## 四、未完成与待办概览

详细进展统一在 **GitHub Issues** 跟踪（历史背景见 [archive/undefined.md](archive/undefined.md) 与 [archive/bug.md](archive/bug.md)，已实装清单见 [guides/FEATURES.md](guides/FEATURES.md)）：

- **待确认默认值**：赛季积分公式评估（Issue `#9`）。
- **功能中心待实现入口**：社区地图 `map_srv`（一期北城地图与 S3 联邦地区扩展，Issue `#34`）。
- **玩法与小游戏扩展**：文娱休闲其余五项小游戏与动画（Issue `#35`）、赛马第三期联机与排行（Issue `#45`）、小游戏次数与练习模式（Issue `#42`）。
- **第二赛季（阿米诺斯苏维埃，S2）**：核心经济与配给体系（Issue `#53`）、金融整并/NEP/税制与三次币改（Issue `#54`）、住房分配/政治身份档案与集体化（Issue `#55`）、历史大事件与赛季开放（Issue `#56`），详见 [SOVIET_ECONOMY_DESIGN.md](SOVIET_ECONOMY_DESIGN.md)。
- **第三赛季（阿米诺斯联邦共和国，S3）**：休克转型/诺镑换币与私有化（Issue `#57`）、四大支柱/央行调息/按揭与基金（Issue `#58`）、现代税制/社保与 `6+3+3` 教育（Issue `#59`）、`INOGA` 两院制国会竞选（Issue `#21`）、历史大事件/《战国传》献宝与赛季开放（Issue `#60`），详见 [FEDERAL_ECONOMY_DESIGN.md](FEDERAL_ECONOMY_DESIGN.md)。
- **平台、安全与运维**：线上正式部署（Issue `#19`，核对 [guides/DEPLOY.md](guides/DEPLOY.md)）、B 站账号自动云同步评估（Issue `#26`，已提供全账号 JSON 导入导出）、赛季成绩客户端防伪进一步加固（Issue `#39`）、世界观虚构语言（conlang）后续扩展（Issue `#38`）。

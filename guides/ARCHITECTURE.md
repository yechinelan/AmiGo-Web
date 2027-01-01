# 项目结构与核心模块说明

本文记录 AmiGO Lite 的代码目录组织、顶层应用入口、前端规则库及 Cloudflare Workers 后端模块职责。功能明细见 [FEATURES.md](FEATURES.md)，部署步骤见 [DEPLOY.md](DEPLOY.md)。

## 一、项目结构

```text
.
├── index.html                        # HTML 入口，引入 Bilibili Toy SDK 脚本
├── public/audio/                     # 背景音乐（bgm/）与界面音效（sfx/），全部为 CC0，来源见 CREDITS.md
├── phone.html                        # 开发用手机尺寸预览页（390×844 iframe），不进入构建产物
├── metadata.json                     # AI Studio 应用元信息
├── package.json                      # 依赖与脚本
├── vite.config.ts                    # Vite 配置（React、Tailwind 插件，/api 转发到 8787）
├── wrangler.toml                     # Cloudflare Workers 部署配置（静态资源 + D1 绑定）
├── vitest.config.ts                  # 测试配置：web（前端规则库）与 worker（后端接口）两组
├── scripts/vitest.mjs                # npm test 入口（修正 Windows 小写盘符后启动 vitest）
├── .github/workflows/ci.yml          # GitHub Actions：类型检查、测试、构建
├── .env.example / .dev.vars.example  # 前端 / 后端环境变量模板
├── guides/                           # 项目开发与运维指南（ARCHITECTURE / DEPLOY / FEATURES）
├── archive/                          # 只读历史记录档案（bug.md / undefined.md）
├── ECONOMY_DESIGN.md                 # 卡罗尼亚帝国经济体系、税制、奴隶与私装设计文档
├── FARM_DESIGN.md                    # 帝国农场经营系统设计与数值文档
├── SOVIET_ECONOMY_DESIGN.md          # 第二赛季阿米诺斯苏维埃时期体制设计预设
├── FEDERAL_ECONOMY_DESIGN.md         # 第三赛季阿米诺斯联邦共和国体制与三赛季衔接设计文档
├── SIMULATION_REPORT.md              # 无头长周期数值模拟压测与调优复验报告
├── worker/                           # 后端
│   ├── SAVE_DESIGN.md                # 服务器存档数据边界、历史快照与冲突策略文档
│   ├── migrations/
│   │   ├── 0001_init.sql             # 用户、会话、邮件令牌、存档、限流
│   │   ├── 0002_completions.sql      # 全成就完成名次（致谢名单）
│   │   ├── 0003_seasons.sql          # 赛季成绩
│   │   ├── 0004_season_moderation.sql # 赛季作弊标记、管理员隐藏与举报
│   │   ├── 0005_social_posts.sql     # 社交动态墙与动态举报
│   │   ├── 0006_social_feed_interactions.sql # 好友可见性、表态回应、异步回复与好友关系
│   │   └── 0007_save_history.sql     # 云端存档历史快照（保留最近 5 份）
│   ├── test/                         # Worker 接口测试（赛季排行、云存档与历史快照、社交动态墙与好友、账号）
│   └── src/
│       ├── index.ts                  # /api/* 路由入口（认证、赛季与全成就），其余请求交给前端静态文件
│       ├── saveRoutes.ts             # 云存档读写、版本冲突、历史快照回退、导出、删除与注销账号路由
│       ├── socialRoutes.ts           # 社交动态墙、表态回应、异步回复、好友与管理员审核路由
│       └── crypto.ts                 # PBKDF2 密码哈希、随机令牌与 SHA-256
└── src/
    ├── main.tsx / index.css          # 挂载入口与全局样式
    ├── version.ts                    # 游戏版本号
    ├── i18n/                         # 简中/繁中/英文多语言（i18next），locales/ 存放 33 组命名空间，index.test.ts 校验完整性
    ├── App.tsx                       # 主应用：组合各功能 hook、GameAppProvider、登录关卡、主界面、弹窗与开发工具
    ├── App.test.ts                   # 应用外壳冒烟测试：已登录进入主界面、未登录停在登录首屏
    ├── contexts/
    │   └── GameAppContext.tsx        # 顶层游戏上下文，集中提供游戏状态、派生值与操作回调
    ├── hooks/                        # useGameState、useGameDerived、useToast、useMaintenance、useAuctionActions、
    │                                 #   useCredits、useAntibodies、useGodMode、useSeason、useSuccession、
    │                                 #   useSimpleMode / useSimpleAutoHandle / useSimpleCards / useSimpleStocks、
    │                                 #   useOverlays、useAuth、useMonthAdvance、useLifeCycle、usePlayerActions、
    │                                 #   useAchievementWatch、useAvatar、useSettings
    ├── data/
    │   ├── currencies.ts             # 货币定义（帝国卢布、苏维埃卢布、诺镑）
    │   ├── seasons.ts                # 赛季定义（开放 S1，预留 S2/S3 规划元数据）与按年月货币分派
    │   ├── fixedFamilies.ts          # 固定家族列表（皇族、贵族与历史固定姓氏）
    │   └── credits.ts                # 致谢名单内容
    ├── utils/
    │   └── sensitiveWords.ts         # 昵称长度校验与分类敏感词匹配（词库位于 lib/sensitiveWordList.ts）
    ├── lib/                          # 游戏纯函数规则库与客户端服务封装
    │   ├── storage.ts / settings.ts / audio.ts
    │   ├── authClient.ts / cloudSave.ts / saveSchema.ts
    │   ├── socialPost.ts / feedClient.ts / devMockFeed.ts
    │   ├── sensitiveWordList.ts / testCode.ts / bilibiliToy.ts
    │   ├── monthTick.ts / monthly.ts / allowance.ts
    │   ├── cpi.ts / livingCost.ts / tax.ts / estateTax.ts
    │   ├── retainers.ts / slavery.ts / education.ts / company.ts / farm.ts / org.ts
    │   ├── bank.ts / gold.ts / stockMarket.ts / stockTrading.ts
    │   ├── jobs.ts / housing.ts / homeUpkeep.ts / vehicles.ts / visa.ts / hospital.ts / disease.ts / welfare.ts
    │   ├── lineage.ts / family.ts（拆分于 family/）/ familyDisplay.ts / kinship.ts / familyRank.ts / kinJobs.ts / guardianship.ts
    │   ├── names.ts / traits.ts / reputation.ts / heirlooms.ts / historicalEvents.ts / royalRevolution.ts
    │   ├── eraProfile.ts / season.ts / simEvents.ts / lifeLog.ts / lifeLogMigration.ts
    │   ├── achievements.ts / gacha.ts / gifts.ts / clothingCoupon.ts / leisure.ts / prison.ts / court.ts / simpleMode.ts
    ├── features/
    │   └── horse-racing/             # 皇家御马场 3D 赛马小游戏与马厩养成（引擎、3D 赛道、马厩、繁育与音效）
    └── components/
        ├── OverlayHost.tsx           # 顶层弹窗分发壳，拆分在 overlays/（EconomyOverlays、LifeOverlays、SystemOverlays）
        ├── ToastBanner.tsx / AuthGate.tsx / GameWorkspace.tsx / CloudConflictDialog.tsx / DevTools.tsx
        ├── AuthScreen.tsx / AuthModal.tsx / LanguageSwitcher.tsx / EmailVerificationScreen.tsx / AvatarSelectModal.tsx
        ├── RoleTab.tsx / FunctTab.tsx / SimTab.tsx / LogTab.tsx / FamilyTab.tsx / SimpleModeView.tsx
        ├── feed/                     # 社交动态墙组件：SocialFeedPanel、PostComposer、PostRepliesSection、FriendsPanel、FeedModerationPanel
        ├── BirthModal.tsx / MarriageModal.tsx / SuccessionModal.tsx / AuctionModal.tsx / HeirloomDetailModal.tsx
        ├── CreditsRoll.tsx / AboutUs.tsx / CalendarModal.tsx / HospitalModal.tsx / WelfareModal.tsx
        ├── LicenseModal.tsx / LeisureModal.tsx / PrisonModal.tsx / CourtModal.tsx / MovementModal.tsx
        ├── JobModal.tsx / job/       # 就业招聘（含童工、奴籍与声望/学识门槛）
        ├── TaxModal.tsx / CostModal.tsx / RetainersModal.tsx / EducationModal.tsx / CompanyModal.tsx / FarmModal.tsx / OrgModal.tsx
        ├── HousingModal.tsx / housing/ / StockModal.tsx / stock/ / WealthChartModal.tsx
        ├── VisaModal.tsx / visa/ / ImmigrationModal.tsx / GenderRightsModal.tsx / HistoricalFlag.tsx
        ├── TopBar.tsx / BottomNav.tsx / ShopModal.tsx / ProfileModal.tsx / SeasonRankPanel.tsx / profile/
        ├── BankModal.tsx / bank/     # 多银行存取借贷与 bank/GoldVaultPanel.tsx 实物黄金储藏柜台
        └── DevToolsPanel.tsx         # 开发测试工具（仅开发模式）
```

## 二、核心模块说明

### 1. 主应用（`src/App.tsx` 及界面控制层）

| 组件 / 函数 | 作用 |
| :--- | :--- |
| `App()` | 根组件。游戏进度状态由 `hooks/useGameState.ts` 的 reducer 统一管理并自动存档，派生状态集中在 `hooks/useGameDerived.ts`，通过 `contexts/GameAppContext.tsx` 提供给子界面；账号状态由 `hooks/useAuth.ts` 与 `components/AuthGate.tsx` 管理；全屏弹窗由 `hooks/useOverlays.ts` 与 `components/OverlayHost.tsx`（及 `overlays/` 分组）调度。 |
| `handleNextMonth()`（`hooks/useMonthAdvance.ts`） | 推进一个月：读取存档快照，调用 `lib/monthTick.ts` 的纯函数 `advanceMonth` 完成全部月度结算，再将新状态与日志、成就、存档写回本地；健康归零时进入传承流程。 |
| `handleRegisterBirth()`（`hooks/useLifeCycle.ts`） | 出生登记：随机抽取家族阶层与出身（起始资产、父母家条件、家人），将主角姓氏对齐家族姓，初始年龄 8 岁。 |
| `handleSuccession()`（`hooks/useSuccession.ts`） | 角色去世后由继承人接续（未成年进入监护托管），可选将前任大事写入家族大事记。 |
| `handleResetLife()` / `handleLogout()` | 重置人生（保留账号级数据、改名记录与成就）；退出登录（已验证邮箱账号先同步云端再清空本地存档）。 |
| `ProfileModal`（`components/ProfileModal.tsx`、`components/profile/`） | 个人中心：名片资料、赛季排行榜、成就与致谢名单重播、系统设置、云存档管理、礼包兑换、关于我们；改名敏感词校验与冻结、慈善捐款。 |
| `ShopModal` / `BankModal` | 服饰商城、宝箱必出计数抽奖与理发店；多银行开户、存取借贷、流水与实物黄金储藏买卖柜台（`bank/GoldVaultPanel.tsx`）。 |

### 2. 游戏规则库（`src/lib/`、`src/data/`）

| 文件 | 作用 |
| :--- | :--- |
| `monthTick.ts` | 每月结算纯函数 `advanceMonth`：输入状态快照与确定性随机数源 `rng`，返回下月新状态与副作用清单（日志、成就、存档写回）。 |
| `monthly.ts` | 按年龄的自然健康衰减、5 年工龄薪酬梯度与滞后通胀折算（无条件基本俸禄归零）、未成年父母家舒适度、老年住房加成打折。 |
| `cpi.ts` / `livingCost.ts` | 1870–1920 帝国物价指数与历史冲击曲线；按阶层、配偶子女与 25 岁以下全职高等学府在读豁免计算月度生活费、婚嫁费及家奴/仆从抵扣（详见 [ECONOMY_DESIGN.md](../ECONOMY_DESIGN.md)）。 |
| `tax.ts` / `estateTax.ts` | 每年 1 月人头税、阶梯所得税、多套房产税与战时附加税结算及欠税管理；代际传承流动资金遗产印花税与非继承人成年子女分产。 |
| `retainers.ts` / `slavery.ts` | 府邸家奴、自由仆从（700 ₽/月，抵扣 15%）、马场/庄园奴工（马场 +25%、豪宅维护 -15%）、私兵与死士管理及 1920.02 强制解放缴械；玩家奴隶出身与债奴的 65% 主人抽成、赎身与逃亡规则。 |
| `education.ts` / `company.ts` / `farm.ts` / `org.ts` | 三级教育学府（14 所院校、五专业与童工旁听）；三类企业（作坊、商行、纺织厂与 1920.02 国有化）；三档农场（`acreageScale` 1×/3×/5×、四季轮作、地力、粮仓、灾害与 1920.02 土改，详见 [FARM_DESIGN.md](../FARM_DESIGN.md)）；五大社团政党与 1920.02 解散/功勋。 |
| `bank.ts` / `gold.ts` / `stockMarket.ts` / `stockTrading.ts` | 存贷利率（3.2%–6.0% 存、8.5%–13.0% 贷、3 倍年收入信贷上限、1920.02 俄资清算）；实物黄金储藏（CPI 与动乱避险溢价、±4% 双向点差、跨时代纸币换币上限豁免）；股市每月 20 交易日推进、开户资格与双向 0.3% 印花税撮合。 |
| `jobs.ts` / `housing.ts` / `homeUpkeep.ts` / `vehicles.ts` | 正式岗位目录与声望/学识/奴籍应聘校验；6 类房源目录（6.5%–7.9% 毛租金、平时 8%/动乱 25% 空置率与 18 岁门槛）；居家开销（自住 0.2%、出租/空置 0.1%、战乱 ×1.5、连续欠费超 6 月收回）；驾照、9 类车马/马场（1% 保养、马场 0.5%–1.1% 分红与 ×1.35 战乱倍数）、车夫（雇佣 850 ₽×CPI 或奴隶车夫平时 0.5%/战时 5% 逃跑）。 |
| `visa.ts` / `hospital.ts` / `disease.ts` / `welfare.ts` | 签证目录与耗时 1 个月的出境游历；医院治疗、保养与疫苗接种；四年龄段 14 种疾病与抗体遗传；帝国时期教会救济。 |
| `lineage.ts` / `family.ts`（`family/`）/ `kinship.ts` / `familyRank.ts` / `kinJobs.ts` / `guardianship.ts` | 八大阶层与晋升降级；族谱视图、婚姻生育、领养、情人、包办婚姻、好感衰减分家、逼宫与多代传承；`relationship.js` 亲属称谓计算；家族资产净值与排行（凝聚 30%、财力 40%、影响 30%）；成年家人职业与未成年继承监护。 |
| `heirlooms.ts` / `historicalEvents.ts` / `royalRevolution.ts` | 29 件传家宝（含典籍详情、由来与未来剧情预告）、委托拍卖与普通古玩；1878.09–1920.02 共 8 件历史大事件与一战兵役；皇族与贵族五幕革命剧本及三档终局。 |
| `eraProfile.ts` / `season.ts` / `simEvents.ts` / `lifeLog.ts` / `achievements.ts` | 三赛季时代策略与按年月分派货币/跨时代换币；赛季分期积分与连续存档成就墙；推演事件池；多语言人生日志与旧存档迁移；33 项成就与致谢名单。 |
| `leisure.ts` / `prison.ts` / `court.ts` / `gacha.ts` / `gifts.ts` / `clothingCoupon.ts` / `simpleMode.ts` | 文娱休闲与 3D 赛马联动；服刑与 10 年前科；法院上诉起诉；宝箱必出计数抽奖与礼物背包；服饰 7 折券；简洁模式规则。 |
| `data/fixedFamilies.ts` / `data/currencies.ts` / `data/credits.ts` | 固定 NPC 与可出生家族表；帝国卢布、苏维埃卢布、诺镑货币元数据；全成就致谢名单。 |

### 3. 账号、云存档与后端接口（`src/lib/`、`worker/`）

| 文件 | 作用 |
| :--- | :--- |
| `authClient.ts` | 封装 `/api/auth/*` Cookie 会话、全成就名次登记、赛季排行上报与读取、服务端测试码作弊登记及举报管理。 |
| `cloudSave.ts` / `saveSchema.ts` | 已验证邮箱账号的云存档同步、离线重连冲突对比、历史快照回退、JSON 备份导出导入及前后端共用的结构与大小校验（详见 [worker/SAVE_DESIGN.md](../worker/SAVE_DESIGN.md)）。 |
| `socialPost.ts` / `feedClient.ts` / `devMockFeed.ts` | 社交动态墙与好友系统的数据校验、接口客户端及开发免登录模拟数据。 |
| `worker/src/index.ts` / `saveRoutes.ts` / `socialRoutes.ts` | Cloudflare Workers + D1 后端路由：认证、发信、限流、赛季排行审核、云存档乐观锁与最近 5 份历史快照、注销账号、动态墙/表态/异步回复/好友与管理员审核。 |
| `bilibiliToy.ts` / `utils/sensitiveWords.ts` | B 站 Toy SDK 登录与资料同步（B 站榜已下线，统一使用自建赛季排行）；昵称长度校验与分类敏感词过滤。 |

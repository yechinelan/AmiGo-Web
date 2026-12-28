# 上线部署清单

本清单汇总 AmiGO Lite 每次发布到 Cloudflare Workers 与 D1 生产环境前必须核对的步骤。首次部署需逐项完成全部 9 步；后续常规版本更新至少核对第 2、6、7、8、9 步。

当前 [wrangler.toml](../wrangler.toml) 已填入生产环境的 `database_id`、`APP_URL`、`MAIL_FROM`、`RESEND_TEMPLATE_ID` 与 `ADMIN_EMAILS`（建议按第 5 步将 `ADMIN_EMAILS` 迁入 Wrangler Secret 并移除 `[vars]` 中的明文值）。本地 `.wrangler/` 中的 D1 数据（账号、存档、赛季成绩、举报、社交动态）只存在于本机，部署时不会上传，线上 D1 从空库开始；本地创建的测试账号（如 `admin@local.test`）在线上不存在，管理员必须在线上用真实邮箱重新注册并完成验证。

## 部署检查项

1. **Cloudflare 准备（仅首次）**：运行 `npx wrangler login` 与 `npx wrangler d1 create amigo-web`，将输出的 `database_id` 填入 [wrangler.toml](../wrangler.toml)。
2. **数据库迁移**：执行 `npm run db:migrate:remote`，将 `worker/migrations/` 中尚未应用的迁移写入线上 D1，包含 `0004_season_moderation.sql`（赛季审核）、`0005_social_posts.sql` 与 `0006_social_feed_interactions.sql`（社交动态墙、表态、回复与好友关系）以及 `0007_save_history.sql`（云存档历史快照）。未应用最新迁移时，对应接口会因缺少表或字段报错。
3. **域名（仅首次）**：在 Cloudflare 后台为 Worker 绑定自有域名（`*.workers.dev` 在中国大陆无法访问），并将 [wrangler.toml](../wrangler.toml) 中的 `APP_URL` 改为该地址，邮件链接依赖该配置。
4. **发信服务（仅首次）**：运行 `npx wrangler secret put RESEND_API_KEY`（禁止将密钥写入仓库），并填写 [wrangler.toml](../wrangler.toml) 中的 `MAIL_FROM`。两者缺一则不会真正发信，玩家无法验证邮箱，也就无法使用云存档与赛季排行。发信域名须在 Resend 后台完成验证并配置 SPF、DKIM 记录，配置后实测 QQ、163 邮箱能否正常收到验证邮件。
5. **赛季排行管理员**：配置管理员邮箱（逗号分隔）。建议运行 `npx wrangler secret put ADMIN_EMAILS` 设为密钥，并删除 [wrangler.toml](../wrangler.toml) 中 `[vars]` 的 `ADMIN_EMAILS` 明文行，防止管理员邮箱随仓库公开；Worker 读取密钥与普通变量的方式一致，无需改代码。管理员账号须在线上注册并通过邮箱验证，登录后可在个人中心排行榜中处理举报、隐藏或恢复成绩。留空则无人可处理举报。
6. **关闭开发模式**：确认线上未设置 `DEV_MODE`（该变量只应出现在本地 `.dev.vars` 中，不会随 `wrangler deploy` 上传），否则接口响应会直接返回邮箱验证与重置密码链接，导致账号冒用风险。前端的开发测试工具、`VITE_SKIP_AUTH` 免登录与手机预览页 `phone.html` 仅在 `npm run dev` 下生效，`vite build` 产物中不包含。
7. **版本号与测试兑换码**：核对 [src/version.ts](../src/version.ts) 的 `APP_VERSION`。以 `dev-beta` 或 `beta-dev` 开头时，测试兑换码 `ZWZ666` 在线上可用（成绩会被排行排除，但玩家可获得无限现金与全部成就）；面向公众的正式版本必须改为不带这两个前缀的版本号。大版本切换赛季时，同步在 [src/data/seasons.ts](../src/data/seasons.ts) 末尾新增赛季定义。
8. **构建与发布**：先运行 `npm run lint` 与 `npm test`，全部通过后执行 `npm run deploy`（先运行 `vite build`，再运行 `wrangler deploy`）。
9. **上线后抽检**：在线上注册一个账号并完成邮箱验证；验证云存档保存与读取；打开个人中心排行榜「本赛季」确认正常加载；用管理员账号登录，确认排行榜底部出现「排行管理」区域。

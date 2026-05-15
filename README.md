# Phishing Email Outlook Add-in

用于分析用户举报邮件并一键转发给 SOC 的 Outlook 插件骨架。

当前已支持：

- 读取当前邮件完整 mail header
- 解析 SPF / DKIM / DMARC / ARC
- 提取 mail route 的首个 IPv4 与对应 RDNS
- 提取 `header from`、`mail from`、`return-path`、`reply-to`
- 对比 `return-path` / `mail from`
- 对比 `header from` / `reply-to`
- 判断发件人邮箱 `@` 前本地部分更接近 Base64 / 哈希 / 随机串 / 正常
- 提取正文 URL
- 提取正文二维码中的 URL
- 提取附件中的 URL
- 提取附件二维码中的 URL
- 计算附件 SHA-256
- 调用 VirusTotal 检测 URL / IP / 域名 / 文件哈希
- 使用附件 SHA-256 调用 VirusTotal 检测
- 可选调用 ThreatBook 检测 IP / 域名
- 可选调用 AI 对主题和正文做语义分析
- 输出人类可读的汇总结论和处置建议
- 一键将当前邮件举报到 `.env` 配置的 SOC 邮箱
- 举报时自动分析邮件，并将分析摘要写入草稿正文
- 如果当前邮件包含 `.eml` 附件，则优先分析该附件邮件

## 启动

1. `npm install`
2. 复制 `.env.example` 为 `.env`
3. 按需填写：
   - `VT_API_KEY=` 可选
   - `THREATBOOK_API_KEY=` 可选
   - `AI_API_KEY=` 可选
   - `AI_API_URL=` 可选
   - `AI_MODEL=` 可选
   - `SOC_MAIL_ADDRESS=` 默认 SOC 收件邮箱，可选
   - `PORT=4000`
4. 启动前端：`npm run dev:web`
5. 启动后端：`npm run dev:api`
6. 将 `manifest.xml` sideload 到 Outlook

## 使用方式

- 插件界面只保留一个按钮：`Report to SOC`
- 点击后会自动执行：
  - 采集当前邮件
  - 在后台运行分析
  - 从后端读取 `.env` 中的 `SOC_MAIL_ADDRESS`
  - 打开一封新的邮件草稿
  - 将分析摘要写入正文
  - 将当前邮件作为附件带给 SOC

## AI 语义分析

如果同时配置了：

- `AI_API_KEY`
- `AI_API_URL`
- `AI_MODEL`

系统会对 `subject + email body` 做语义分析，并输出以下 summary：

- 邮件意图
- 要求执行的动作
- 是否索要敏感凭证
- 是否使用社工策略
- 是否涉及财务或账号安全场景

未配置时，这部分显示为 `disabled`。

## 说明

- 插件界面不会显示 snapshot 或分析结果
- 插件不会在界面显示 SOC 邮箱地址
- 如果未配置 `SOC_MAIL_ADDRESS`，点击 `Report to SOC` 会报错
- 如果未配置 `THREATBOOK_API_KEY`，ThreatBook 会被直接跳过，报告中显示为 `disabled`
- 如果未配置 `VT_API_KEY`，VirusTotal 会被直接跳过或附件上传显示为 `skipped`
- 如果未完整配置 `AI_API_KEY / AI_API_URL / AI_MODEL`，AI 语义分析会被跳过
- `.msg` 附件当前未做深度解析，优先支持 `.eml`

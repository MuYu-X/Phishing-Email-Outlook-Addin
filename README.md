# Phishing Email Outlook Add-in

<<<<<<< HEAD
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
=======
An Outlook add-in for phishing reporting and lightweight email triage.

## 1. Idea Behind the Add-in

Most users can tell that an email feels suspicious, but they usually do not have a fast and structured way to report it to a SOC team.

This add-in was designed to make that workflow simple:

- The user opens a suspicious email in Outlook
- The user clicks one button: `Report to SOC`
- The add-in collects the current message snapshot
- The backend analyzes headers, URLs, attachments, and social-engineering indicators
- A draft email to SOC is automatically created
- The original email is attached
- The analysis summary is inserted into the draft body

The goal is not to replace a full mail security platform. The goal is to reduce reporting friction, improve triage quality, and give analysts a safer and more structured starting point.

## 2. Implemented Features

- Outlook reporting workflow
- Email header analysis
- IOC and content extraction
- Archive and attachment analysis
- Homograph detection
- HTML smuggling detection
- Hidden content detection
- Threat intelligence integration
- AI-based social engineering assessment
- Server-side JSON result retention

## 3. Deployment and Configuration

### Requirements

- Node.js 18+
- npm
- Outlook with Office add-in support
- HTTPS localhost certificate for local Office add-in development

Optional local certificate helper:

```powershell
npx office-addin-dev-certs install
```

### Install

```powershell
npm install
```

### Environment Configuration

Copy `.env.example` to `.env` and configure as needed:

```env
VT_API_KEY=
THREATBOOK_API_KEY=
AI_API_KEY=
AI_API_URL=
AI_MODEL=
SOC_MAIL_ADDRESS=
VITE_DEV_PORT=3000
PORT=4000
```

### Environment Variables

- `VT_API_KEY`
  - Optional
  - Enables VirusTotal lookups

- `THREATBOOK_API_KEY`
  - Optional
  - Enables ThreatBook lookups

- `AI_API_KEY`
  - Optional
  - Enables AI analysis

- `AI_API_URL`
  - Optional
  - Chat-completions compatible endpoint

- `AI_MODEL`
  - Optional
  - AI model name

- `SOC_MAIL_ADDRESS`
  - Required for the reporting workflow

- `VITE_DEV_PORT`
  - Frontend development port
  - Default: `3000`

- `PORT`
  - Backend API port
  - Default: `4000`

### Local Development

Run frontend and backend together:

```powershell
npm run dev
```

Or separately:

```powershell
npm run dev:web
npm run dev:api
```

### Validation

```powershell
npm run check
npm run build
```

### Outlook Sideload

Use `manifest.xml` to sideload the add-in into Outlook.

Typical test flow:

1. Start the project
2. Open Outlook
3. Sideload `manifest.xml`
4. Open an email
5. Launch the add-in
6. Click `Report to SOC`

### Production / Server Deployment Notes

For a real deployment, you will typically need to:

1. Host the frontend on a stable HTTPS domain
2. Host the backend API on a reachable server
3. Update `manifest.xml` URLs
4. Re-deploy or re-sideload the updated manifest

## 4. Disclaimer

This project is provided for research, internal security workflow improvement, and educational use.

- It is not a full email security gateway
- It does not guarantee detection of all phishing or malicious content
- Threat intelligence and AI outputs may be incomplete, wrong, or outdated
- Users are responsible for validating results before taking security or business actions

This repository currently does not include a final open-source license file.

If you plan to publish it on GitHub, it is recommended to add a formal license such as:

- MIT License
- Apache License 2.0
- BSD 3-Clause License

If you want the simplest permissive option, MIT is usually the easiest choice.
>>>>>>> e94c6b30ad53fca1431be7a629e352ffd0b7bfdd

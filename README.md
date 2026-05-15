# Phishing Email Outlook Add-in

## 中文

### 功能实现

- 邮件头与发件人分析
- URL、跳转链与二维码提取
- 附件、压缩包与附带邮件分析
- 威胁情报与 AI 分类分析
- Outlook 一键上报 SOC

### 如何配置

- 环境变量与 API 配置：`.env`
- 环境变量示例：`.env.example`
- 插件清单与地址配置：`manifest.xml`
- 钓鱼演练规则：`config/phishing-simulation-rules.json`

### 分析原理

- 先提取邮件头、发件人、正文、URL、二维码和附件等基础信息
- 再对域名、IP、URL、文件哈希和跳转链进行关联分析
- 对可疑附件、压缩包、附带邮件和隐藏内容做进一步提取与检测
- 结合威胁情报结果与 AI 语义判断，输出钓鱼、营销垃圾或正常邮件结论

### 未完成

- Microsoft Graph 接入

### 许可证

MIT License — 自由使用，商业或个人均可。

## English

### Features

- Email header and sender analysis
- URL, redirect-chain, and QR-code extraction
- Attachment, archive, and attached-email analysis
- Threat-intel and AI-based classification
- One-click SOC reporting from Outlook

### Configuration

- Environment variables and API settings: `.env`
- Environment template: `.env.example`
- Add-in manifest and endpoint settings: `manifest.xml`
- Phishing simulation rules: `config/phishing-simulation-rules.json`

### Analysis Principles

- Extract core signals from headers, sender data, body content, URLs, QR codes, and attachments
- Correlate domains, IPs, URLs, file hashes, and redirect chains
- Perform deeper inspection on suspicious attachments, archives, attached emails, and hidden content
- Combine threat-intel results and AI semantic judgment to classify the message as phishing, marketing/spam, or normal

### Pending

- Microsoft Graph integration

### License

MIT License — free for personal and commercial use.

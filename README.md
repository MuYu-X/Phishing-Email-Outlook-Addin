# Phishing Email Outlook Add-in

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

# IntelliView Pro

IntelliView Pro is an enterprise-ready AI interview, coding assessment, and candidate evaluation platform built with **React + Vite** on the frontend, **Node.js + Express** on the backend, **MongoDB Atlas** for cloud persistence, and an optional **Docker sandbox runner** for isolated code execution.

---

## Architecture Overview

```text
                         +-------------------------------+
                         |       Amazon CloudFront       |
                         |   (HTTPS Edge & Custom Domain)|
                         +---------------+---------------+
                                         |
            +----------------------------+----------------------------+
            | /* (SPA & Static Assets)                                | /api/* & /upload-resume
            v                                                         v
+-----------------------+                                 +-----------------------+
|      Amazon S3        |                                 |      Amazon EC2       |
|  (Private OAC Bucket) |                                 |   Nginx + PM2 (Node)  |
|    frontend/dist      |                                 | + Docker Code Runner  |
+-----------------------+                                 +-----------+-----------+
                                                                      |
                                                                      v
                                                          +-----------------------+
                                                          |     MongoDB Atlas     |
                                                          |   Users, Companies,   |
                                                          |   Sessions, Resumes,  |
                                                          |  Audit Logs, Docs     |
                                                          +-----------------------+
```

### Core Capabilities

- **Strict Three-Role Isolation**:
  - **Candidate** (`/candidate/login`, `/candidate/dashboard`): Mock AI interviews, resume-personalized RAG questions, assigned assessments, multi-language coding editor (`Python 3`, `C++17`, `Java 17`), autosaved session recovery, closed-book proctoring warnings, and completed-only Report History.
  - **Company / Recruiter** (`/company/login`, `/company/register`, `/company/verification`, `/company/dashboard`): Company registration enters `PENDING` verification until approved by an Admin; approved companies create multi-round assessments, coding questions with hidden test cases, candidate assignments, and review reports.
  - **Admin** (`/admin/login`, `/admin/dashboard`): Platform-wide analytics, company approval/rejection/suspension workflows, candidate account management, audit logs, proctoring logs, notifications, and TOTP Multi-Factor Authentication (MFA). Admin accounts cannot register publicly and are created solely via CLI (`npm run create-admin`).
- **MongoDB Atlas Persistence (Zero Local Storage)**: All users, company profiles, verification documents, interview sessions, autosaved drafts, resume RAG chunks, coding answers, notifications, and audit logs live in MongoDB Atlas.
- **JWT + Cookie Security**: Authentication issues signed `HS256` JWTs stored strictly in `HttpOnly` (`iv_session`) cookies paired with double-submit CSRF tokens (`iv_csrf` + `X-CSRF-Token`) and server-enforced RBAC + resource ownership checks. No tokens or sensitive user objects are stored in `localStorage`.

---

## Project Structure

```text
interview/
├── .github/workflows/
│   └── deploy-aws.yml              # GitHub Actions CI + S3/CloudFront & EC2 auto-deploy
├── backend/
│   ├── package.json
│   ├── .env.example
│   ├── scripts/
│   │   └── createAdmin.js          # Secure CLI to bootstrap the first Admin account
│   ├── src/
│   │   ├── app.js                  # Express app, auth portals, AI/coding endpoints
│   │   ├── auth.js                 # JWT, HttpOnly cookies, CSRF, RBAC, MFA, audit helpers
│   │   ├── db.js                   # MongoDB Atlas client, index & signing secret manager
│   │   ├── adminRoutes.js          # Admin approval, user management, audit & analytics APIs
│   │   ├── portalRoutes.js         # Candidate & Company portal APIs
│   │   └── interviewRoutes.js      # Session recovery, autosave drafts, proctoring & reports
│   ├── test/                       # Backend integration & unit tests
│   └── runner/                     # Dockerized sandbox runner for Python 3, C++17, Java 17
├── deploy/
│   ├── ec2/
│   │   ├── bootstrap.sh            # First-time Ubuntu EC2 setup script
│   │   └── ecosystem.config.cjs    # PM2 production process configuration
│   └── nginx/
│       └── intelliview.conf        # Nginx reverse proxy (with SSE streaming support)
├── frontend/
│   ├── package.json
│   ├── .env.example
│   ├── src/                        # React + Tailwind CSS + Motion + CodeMirror UI
│   └── tests/                      # Frontend routing & visibility unit tests
└── README.md
```

---

## Role Login URLs

| Role | Sign In | Registration / Bootstrap | Post-Login Destination |
| --- | --- | --- | --- |
| **Candidate** | `/candidate/login` | `/candidate/register` | `/candidate/dashboard` |
| **Company** | `/company/login` | `/company/register` | `/company/dashboard` (or `/company/verification` while `PENDING`/`REJECTED`) |
| **Admin** | `/admin/login` | CLI only (`npm run create-admin`) | `/admin/dashboard` |

---

## Local Development Setup

### Prerequisites
- **Node.js 22+** and **npm**
- **MongoDB Atlas** connection URI (`mongo_db`)
- Optional: **Docker Desktop** (required only for live coding execution in the isolated sandbox)

### 1. Configure Environment Variables

Copy the templates:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

Minimum required values in `backend/.env`:
- `mongo_db`: Your MongoDB Atlas connection string
- `MONGODB_DB_NAME`: Database name (defaults to `intelliview_pro`)
- `JWT_SECRET`: Random 32+ character secret (`openssl rand -hex 32`)
- `GROQ_API_KEY`: API key for AI interview generation and report evaluation

### 2. Install Dependencies & Run Locally

```bash
# Terminal 1 — Backend (http://localhost:8000)
cd backend
npm install
npm run dev

# Terminal 2 — Frontend (http://localhost:5173)
cd frontend
npm install
npm run dev
```

Optional isolated coding runner (Terminal 3):

```bash
export RUNNER_API_KEY="replace-with-long-random-runner-secret"
docker compose -f backend/runner/compose.yaml up --build
```

Match `RUNNER_URL=http://127.0.0.1:8090` and the same `RUNNER_API_KEY` inside `backend/.env`.

### 3. Create Your First Admin & Sign In

Public registration cannot create Admin accounts. Run the interactive CLI inside `backend/`:

```bash
cd backend
npm run create-admin
```

Enter:
1. Admin full name
2. Admin email address
3. Admin password (minimum 12 characters) + confirmation

Then open **`/admin/login`** (for example, `http://localhost:5173/admin/login` or `https://<your-cloudfront-domain>/admin/login`) and sign in with that email and password.

---

## Verification & Test Commands

Run from `backend/` (requires Atlas network access in `.env`):

```bash
cd backend
npm test
```

Run from `frontend/`:

```bash
cd frontend
npm run lint
npm run build
node --test tests/*.test.js
```

---

## AWS Production Deployment Guide (EC2 + S3 + CloudFront + GitHub CI/CD)

Using **Amazon CloudFront** in front of both **Amazon S3** (frontend) and **Amazon EC2** (backend) serves everything under one HTTPS origin. That keeps `HttpOnly` (`iv_session`) and CSRF (`iv_csrf`) cookies same-site (`SameSite=Lax; Secure`) with minimal latency.

### Step 1: Prepare MongoDB Atlas
1. In MongoDB Atlas **Network Access**, whitelist your **EC2 Elastic IP** (and avoid `0.0.0.0/0` in production if possible).
2. Create a dedicated database user with readWrite access to `intelliview_pro`.

### Step 2: Provision & Bootstrap EC2 (Backend)
1. Launch an **Ubuntu 22.04 / 24.04 LTS** EC2 instance (`t3.small` or larger recommended if also running Docker coding sandboxes) and attach an **Elastic IP**.
2. Security Group Inbound Rules:
   - `22` (SSH): Your IP + GitHub Actions deploy access
   - `80` (HTTP) and/or `443` (HTTPS): CloudFront origin access
3. SSH into EC2 and run the included bootstrap script:
   ```bash
   REPO_URL="https://github.com/<your-username>/<your-repo>.git" \
     bash <(curl -fsSL https://raw.githubusercontent.com/<your-username>/<your-repo>/main/deploy/ec2/bootstrap.sh)
   ```
   *(Or clone your repository to `/opt/intelliview-pro` first and run `bash /opt/intelliview-pro/deploy/ec2/bootstrap.sh`.)*
4. Edit `/opt/intelliview-pro/backend/.env` with your production values:
   - `NODE_ENV=production`
   - `TRUST_PROXY=1`
   - `mongo_db=<your-atlas-uri>`
   - `JWT_SECRET=<32+-char-random-secret>`
   - `COOKIE_SAMESITE=lax`
   - `COOKIE_SECURE=true`
   - `CORS_ORIGINS=https://<your-cloudfront-domain>` (add your custom domain if attached)
   - `GROQ_API_KEY`, `GEMINI_API_KEY`, `RUNNER_API_KEY`
5. Start the backend with PM2 and enable auto-start on reboot:
   ```bash
   pm2 start /opt/intelliview-pro/deploy/ec2/ecosystem.config.cjs
   pm2 save
   pm2 startup   # Execute the sudo command printed by PM2
   ```
6. Verify backend health locally on EC2:
   ```bash
   curl -fsS http://127.0.0.1:8000/api/health
   ```
7. Create your production Admin account:
   ```bash
   cd /opt/intelliview-pro/backend
   npm run create-admin
   ```
8. *(Optional)* Start the Docker sandbox runner on EC2 if assessments include coding problems:
   ```bash
   cd /opt/intelliview-pro
   docker compose -f backend/runner/compose.yaml up -d --build
   ```

### Step 3: Create S3 Bucket (Frontend Static Hosting)
1. Create a private S3 bucket (e.g., `intelliview-pro-frontend`) with **Block All Public Access** enabled.
2. Do not enable S3 website hosting — CloudFront will access the bucket securely via **Origin Access Control (OAC)**.

### Step 4: Configure CloudFront Distribution (Unified Edge)
1. **Origin 1 (Default — S3)**:
   - Origin domain: `<your-s3-bucket>.s3.<region>.amazonaws.com`
   - Origin access: **Origin Access Control (OAC)** (apply the generated S3 bucket policy to allow CloudFront read access)
   - Default root object: `index.html`
   - **Custom Error Responses** (required for React Router SPA routes such as `/candidate/dashboard`, `/company/login`, `/admin/login`):
     - `403 Forbidden` -> Customize Error Response -> Response page path `/index.html`, HTTP Response Code `200`
     - `404 Not Found` -> Customize Error Response -> Response page path `/index.html`, HTTP Response Code `200`
2. **Origin 2 (API — EC2)**:
   - Origin domain: Your EC2 public DNS (`ec2-xx-xx-xx-xx.compute.amazonaws.com` or `api.yourdomain.com`)
   - Protocol: `HTTP Only` port `80` (or `HTTPS Only` port `443` if you configure TLS with Certbot on EC2)
   - Increase origin response timeout if needed (`60s` recommended for AI evaluation/report endpoints)
3. **Cache Behaviors for Origin 2 (EC2)** — add both behaviors above Default (`*`):
   - Path pattern 1: `/api/*`
   - Path pattern 2: `/upload-resume`
   - Allowed HTTP methods: `GET, HEAD, OPTIONS, PUT, POST, PATCH, DELETE`
   - Cache policy: `CachingDisabled`
   - Origin request policy: `AllViewerExceptHostHeader` *(forwards `Cookie`, `X-CSRF-Token`, `Content-Type`, and client headers)*
4. Update `CORS_ORIGINS` in `/opt/intelliview-pro/backend/.env` to match your CloudFront HTTPS URL (`https://<id>.cloudfront.net`), then run `pm2 reload intelliview-backend --update-env`.

### Step 5: Enable GitHub Actions Auto-Deploy (`.github/workflows/deploy-aws.yml`)

Every push to `main` automatically runs lint, tests, frontend build, syncs `frontend/dist` to S3, invalidates CloudFront cache, and updates + reloads the backend on EC2.

Add the following **Repository Secrets** (`GitHub Repo -> Settings -> Secrets and variables -> Actions -> Secrets`):

| Secret Name | Value |
| --- | --- |
| `AWS_ACCESS_KEY_ID` | IAM user access key with S3 (`PutObject`, `ListBucket`, `DeleteObject`) + CloudFront (`CreateInvalidation`) permissions |
| `AWS_SECRET_ACCESS_KEY` | IAM secret key |
| `AWS_REGION` | AWS region of your S3 bucket (e.g., `ap-south-1`, `us-east-1`) |
| `S3_BUCKET_NAME` | Target S3 bucket name |
| `CLOUDFRONT_DISTRIBUTION_ID` | CloudFront distribution ID |
| `EC2_HOST` | EC2 Elastic IP or public hostname |
| `EC2_USER` | SSH username (e.g., `ubuntu`) |
| `EC2_SSH_KEY` | Private SSH key (`.pem`) authorized on EC2 (`~/.ssh/authorized_keys`) |

Optional **Repository Variables** (`Actions -> Variables`):

| Variable Name | Value |
| --- | --- |
| `VITE_BACKEND_URL` | Leave empty (`""`) for unified CloudFront `/api/*` routing, or set `https://api.yourdomain.com` if hosting API separately |
| `VITE_GOOGLE_CLIENT_ID` | Google Identity Services client ID (if enabling Google Sign-In) |
| `EC2_APP_DIR` | Repository path on EC2 (defaults to `/opt/intelliview-pro`) |

*(Note: After deploying the Nginx config changes in `deploy/nginx/intelliview.conf`, if you modify Nginx later, sync it on EC2 with `sudo cp /opt/intelliview-pro/deploy/nginx/intelliview.conf /etc/nginx/sites-available/intelliview && sudo nginx -t && sudo systemctl reload nginx`.)*

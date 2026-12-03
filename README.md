# Freshman Guide | RRCE Student Portal (Static + Turso + GitHub Pages)

A **100% static**, responsive Student Portal & Freshman Guide connecting directly to **Turso (libSQL)** over HTTPS (`libsql://fr-sushantmnaik.aws-ap-south-1.turso.io`), ready to deploy directly to **GitHub Pages**.

## Host Statically on GitHub Pages

1. In your GitHub repository (`sushantmnaik/hello-world-`), go to **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Go to **Settings → Secrets and variables → Actions → New repository secret**:
   - Name: `TURSO_AUTH_TOKEN` → Value: your Turso database auth token
   - *(Optional)* Name: `TURSO_DATABASE_URL` → Value: `libsql://fr-sushantmnaik.aws-ap-south-1.turso.io` (already defaulted)
3. Push to `master` (or `main`). The workflow in `.github/workflows/deploy.yml` runs tests, builds `_site/` with `env.js` from your GitHub Secrets, and deploys directly to GitHub Pages.

## Local Development with `.env`

1. Put your token in `.env` (gitignored):
   ```env
   TURSO_DATABASE_URL=libsql://fr-sushantmnaik.aws-ap-south-1.turso.io
   TURSO_AUTH_TOKEN=your_turso_auth_token_here
   ```
2. Run `npm run build` to generate `env.js` (also gitignored), then serve the folder statically (VS Code Live Server, `npx serve`, or `python -m http.server`).

> **Security Note**: Because this app is **static-only** (no backend server), any `TURSO_AUTH_TOKEN` bundled into `env.js` on a public GitHub Pages site can be inspected by visitors in browser DevTools. Use a scoped/read-only token or keep it for personal/demo use; for public production writes, use a serverless API proxy in front of Turso.

## Demo Accounts (Auto-Seeded on First Connect)

- **Student**: Admission No `RRCE2026CSE001` · Password `student123`
- **Admin**: Admission No `ADMIN001` · Password `admin123`

## Running Tests

```bash
npm test
```

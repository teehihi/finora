# Single-host deployment reference (Phase 6)

This is a self-hosted reference, not evidence of a public deployment. The Compose file builds Expo Web and NestJS from the same commit, runs PostgreSQL 17, applies committed Prisma migrations once, and serves HTTPS through Caddy. The API remains the only process permitted to read the database or document volume. Keep one API replica: its in-process 15-minute notification sweep and rate limit are not distributed. The baseline notification channel is in-app. External email requires verified SMTP delivery and user opt-in; push delivery is not implemented.

The production API is private to the Compose network. `TRUST_PROXY_HOPS=1` trusts only Caddy's immediate forwarded client address for authentication and rate limiting. Do not publish port 3000 directly or add another proxy hop without reviewing this setting and Caddy's trusted-proxy configuration.

## Prepare

1. Point a domain's DNS A/AAAA record to the host; permit inbound TCP 80/443 and UDP 443. Install Docker Engine with Compose v2. Protect the host and backups.
2. `cp deploy/.env.production.example deploy/.env.production`, replace the domain, database password, long random auth secret and SMTP settings. The API rejects the example credential strings and short database passwords at startup; this check does not prove that replacement secrets are random. Keep this file out of Git and set owner-only permissions. Keep `AI_PROVIDER=mock` until a server-only key and payload minimization have been verified. The app follows `AI_PROVIDER` for all submitted questions. Only `EXPO_PUBLIC_API_URL` enters the web bundle; the build argument is the public HTTPS origin. Never put secrets in `EXPO_PUBLIC_*`.
3. Use a URL-safe random database password, or percent-encode special characters in the `DATABASE_URL` expression before deploying. Set `SMTP_MODE=starttls` or `tls` with a real host; keep `FINORA_REMINDER_EMAIL_ENABLED=false` until delivery is tested. Local document storage is a persistent Docker volume; back it up with the database.
4. Run `docker compose --env-file deploy/.env.production -f deploy/compose.production.yaml config --quiet` and inspect the resolved config without publishing its secrets. Then run `docker compose --env-file deploy/.env.production -f deploy/compose.production.yaml up -d --build --wait`. The `migrate` service must exit successfully before the API starts.
5. Check `https://<domain>/health`, the web login, registration, owner-scoped document access, OCR with Vietnamese and English test files, and in-app reminders. Check TLS and Caddy certificate logs. The API health endpoint verifies database reachability; it does not prove SMTP, OCR, LLM or reminder delivery. Test those separately before inviting users.

The API image includes `pdftotext`, `pdftoppm`, Tesseract and Vietnamese/English traineddata. `DOCUMENT_OCR_LANGS=vie+eng` is set by the image. The process runs as the non-root `node` user. The document and database volumes survive `docker compose down`. Do not run `down -v` against user data. Caddy's certificate data is also persistent.

## Split deployment: Vercel web, EC2 API, RDS PostgreSQL

Use this layout when the EC2 instance must stay small. Vercel serves only the Expo web export; EC2 runs the NestJS API behind Caddy; Amazon RDS owns PostgreSQL. The deployment files are `vercel.json`, `deploy/compose.production.api-rds.yaml`, `deploy/Dockerfile.api`, and `deploy/Caddyfile.api`.

1. In Vercel, import the repository with the repository root as the project root. Use the Vercel-provided `*.vercel.app` origin for the app; no purchased domain is required. Set `EXPO_PUBLIC_API_URL` to that exact Vercel origin for Production. The checked-in `vercel.json` builds the Expo web export and rewrites `/api/*` to the API host, keeping browser auth requests same-origin.
2. The API can use an `sslip.io` hostname that encodes the EC2 public IPv4 address, for example `finora-api.16-179-199-214.sslip.io` for `16.179.199.214`. Keep this hostname in `vercel.json` and `FINORA_API_DOMAIN` synchronized. Since EC2's default public IPv4 can change after stop/start, use an Elastic IP or update both values if it changes.
3. Create a PostgreSQL 17 RDS instance in the same region and VPC as EC2. On the AWS Free Plan, the current RDS offer permits PostgreSQL on `db.t3.micro` or `db.t4g.micro` with Single-AZ deployment. Set Public access to No. Allow TCP 5432 on the RDS security group only from the EC2 security group; never open it to `0.0.0.0/0`.
4. On EC2, allow inbound TCP 80/443 to Caddy and TCP 22 only from the operator's IP. Do not publish API port 3000. Outbound SMTP uses TCP 587; it is not an inbound rule.
5. Copy `deploy/.env.production.api.example` to `deploy/.env.production.api`, then set the RDS `DATABASE_URL` with `sslmode=require`, a URL-safe/percent-encoded password, `FINORA_API_DOMAIN`, the exact Vercel origin in both `BETTER_AUTH_URL` and `WEB_ORIGINS`, SMTP credentials, and a generated `BETTER_AUTH_SECRET`. Keep secrets out of Git and Vercel. Use a replacement Gmail app password because the previous value was disclosed in chat.
6. Wait until RDS reports Available, then run from the repository root on EC2: `docker compose --env-file deploy/.env.production.api -f deploy/compose.production.api-rds.yaml up -d --build --wait`. The migration service runs before the API starts. Local uploads remain on the EC2 document volume; keep one API replica and back that volume up separately.
7. Deploy Production in Vercel and verify the Vercel origin, API HTTPS at `https://<sslip-host>/health`, same-origin `/api/*` proxy, OTP email, login/session persistence, and a synthetic document upload. Google OAuth callback, if enabled, is `https://<your-vercel-project>.vercel.app/api/auth/callback/google`.

To build the Android installer from this repository, generate the Android project
with `pnpm --filter @finora/app exec expo prebuild --platform android --no-install`.
Build `:app:assembleRelease` with the generated Gradle wrapper and set
`EXPO_PUBLIC_API_URL` to the production API origin when running Gradle. Use the
Finora release key to sign the APK, and keep the key available for future updates.

For the Android download on the sign-in page, publish the signed APK and set
`EXPO_PUBLIC_ANDROID_APK_URL` in Vercel to its public HTTPS download URL, then rebuild
the web app. A GitHub Release asset works for public distribution. For a local
web export, place a signed APK at `apps/app/public/downloads/finora.apk` before
running `pnpm --filter @finora/app build` directly. If neither source is available,
the button reports that the APK is pending.
On iPhone, Safari can add Finora as a
standalone web app using the sign-in page instructions and `manifest.webmanifest`.
If the production web domain changes, update the canonical and social URLs in
`apps/app/public/index.html`.

RDS's current Free Tier documentation lists PostgreSQL with `db.t3.micro`/`db.t4g.micro` and excludes multi-AZ on the Free Plan. Check the AWS console's estimate before creating it because storage, backups, public IPv4, and usage beyond the Free Plan offer may consume credits.

## Backups and recovery

Schedule an encrypted, access-controlled daily `pg_dump -Fc` plus a copy of the `document_data` volume. Keep at least one off-host copy and a retention policy approved by the operator. For example, from an authorized host shell, stream `docker compose --env-file deploy/.env.production -f deploy/compose.production.yaml exec -T postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"'` into a timestamped file on encrypted storage. Never put a database password in the command or log. Test restoration into a separate database and verify documents, migrations, auth and ownership before considering the backup usable. Recovery into an existing production database is an interactive operator action, not part of startup.

## Operations and limits

- JSON application logs use Pino with coarse request/provider metadata. Route them to a restricted retention system; do not add prompts, cookies, tokens or document text. No external error-monitoring service is configured.
- Scale the API only after moving its per-user rate counter and reminder scheduler to shared, atomic infrastructure. One API replica with `restart: unless-stopped` is the supported shape of this reference.
- Rebuild the web image when its public API origin changes. Native app binaries need their own signed build and device verification; this Compose setup serves only Expo Web.
- Production SMTP, public TLS, DNS, load, backup restore, native device behavior and hosted AI remain deployment checks. A successful local image build or Compose syntax check does not establish production readiness.

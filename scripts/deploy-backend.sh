#!/usr/bin/env bash
# Deploys the whole Beyond backend to the Supabase project named in .env.backend:
# database migrations, the allowlisted email, Edge Function secrets and Edge Functions.
# Usage (from the beyond/ folder):  bash scripts/deploy-backend.sh [.env.backend]
# First time on a machine: run `npx supabase login` once.
set -euo pipefail

ENV_FILE="${1:-.env.backend}"
[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE (copy .env.backend.example)"; exit 1; }

# Read only the values the script needs (nothing is exported to child programs),
# and strip Windows line endings (a hidden \r breaks values).
val() {
  grep -E "^$1[[:space:]]*=" "$ENV_FILE" | head -1 | tr -d '\r' \
    | sed -E 's/^[^=]*=[[:space:]]*//; s/[[:space:]]*$//; s/^"(.*)"$/\1/'
}
PROJECT_REF=$(val SUPABASE_PROJECT_REF)
DB_PASSWORD=$(val SUPABASE_DB_PASSWORD)
ALLOWED=$(val ALLOWED_EMAIL | tr -d "'\"[:space:]")
[ -n "$PROJECT_REF" ] || { echo "SUPABASE_PROJECT_REF is empty in $ENV_FILE"; exit 1; }
[ -n "$DB_PASSWORD" ] || { echo "SUPABASE_DB_PASSWORD is empty in $ENV_FILE"; exit 1; }
[ -n "$ALLOWED" ] || { echo "ALLOWED_EMAIL is empty in $ENV_FILE"; exit 1; }

echo "1/5 Linking project $PROJECT_REF"
npx supabase link --project-ref "$PROJECT_REF" --yes >/dev/null

echo "2/5 Applying database migrations"
npx supabase db push --remote --yes -p "$DB_PASSWORD" >/dev/null

echo "3/5 Setting the allowed email"
npx supabase db query --remote --yes \
  "insert into public.app_config (allowed_email) values ('$ALLOWED') on conflict (id) do update set allowed_email = excluded.allowed_email" >/dev/null

echo "4/5 Uploading Edge Function secrets and the scheduler secret"
# Not named TMP: on Windows TMP is the system temp-folder variable every child program inherits.
SECRETS_FILE=$(mktemp)
trap 'rm -f "$SECRETS_FILE"' EXIT
for k in GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GEMINI_API_KEY GROQ_API_KEY OPENROUTER_API_KEY VAPID_KEYS_B64; do
  v=$(val "$k")
  [ -n "$v" ] && printf '%s=%s\n' "$k" "$v" >> "$SECRETS_FILE"
done
# A fresh random secret for the inbox timer (pg_cron -> inbox-scan), on every deploy.
# It goes to the function secrets and to Vault; it is never printed or stored in the repo.
CRON_SECRET=$(openssl rand -hex 32)
printf 'CRON_SECRET=%s\n' "$CRON_SECRET" >> "$SECRETS_FILE"
npx supabase secrets set --env-file "$SECRETS_FILE" --yes >/dev/null
npx supabase db query --remote --yes \
  "select public.svc_set_vault_secret('beyond_project_url', 'https://$PROJECT_REF.supabase.co'); select public.svc_set_vault_secret('beyond_cron_secret', '$CRON_SECRET');" >/dev/null
unset CRON_SECRET

echo "5/5 Deploying Edge Functions"
npx supabase functions deploy --use-api --no-verify-jwt --yes >/dev/null

echo "Done. Backend is live on $PROJECT_REF."

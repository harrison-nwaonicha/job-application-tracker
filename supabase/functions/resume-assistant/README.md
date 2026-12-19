# Resume assistant configuration (local-only)

The `resume-assistant` Supabase Edge Function is not configured or deployed in this workspace. The browser UI is gated to signed-in account mode and per-request consent, but the AI feature must not be represented as live until an isolated staging deployment is configured and tested.

## Required function environment

The Supabase Edge Function runtime must provide its standard project settings: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Keep `SUPABASE_SERVICE_ROLE_KEY` server-side; never place it in browser JavaScript, HTML, local storage, a public build, or a checked-in environment file.

Configure these additional function secrets/settings through Supabase's secure project environment controls, not ordinary chat or source control:

- `OPENAI_API_KEY` — provider credential; server-side secret only.
- `RESUME_AI_MODEL` — a provider-supported Chat Completions model name selected by the project owner.
- `RESUME_AI_ALLOWED_ORIGIN` — the exact trusted app origin (scheme and hostname, with no path or trailing slash). Do not use `*`.

The provider endpoint is fixed in the function source at `https://api.openai.com/v1/chat/completions`. Never add the provider credential to frontend configuration. The app invokes only the authenticated Supabase function.

## Database and function prerequisites

1. Review `supabase/migrations/20261219012400_resume_ai_daily_usage.sql` and apply it only to an explicitly authorized isolated staging project. It creates a private quota table and a `SECURITY DEFINER` atomic claim function. Do not apply it to production without separate explicit approval.
2. Deploy `resume-assistant` with `verify_jwt = true` from `supabase/config.toml` and configure the function settings above through the secure Supabase environment interface.
3. Verify valid and invalid JWTs, exact-origin CORS, empty-body `OPTIONS` responses, oversized request rejection, raw text limits, sanitized role context, and that exactly 50 concurrent/successful daily claims are allowed per user for each UTC date.
4. Verify with two isolated signed-in test accounts that usage is isolated by `user_id`, and that unauthenticated, wrong-origin, and over-quota calls never reach the provider.
5. Verify with provider access that all three supported actions work, suggestions remain ephemeral until the user accepts them, and failures never mutate saved CV data. Inspect function logs for accidental CV text or secret exposure.

The implementation caps the request body at 128 KiB, CV text at 2,500 characters, advert text at 12,000 characters, and usage at 50 requests per user per UTC day. Function-generated suggestions are returned to the client but are not persisted by the function.

## Current state

No provider credential is configured, no database migration has been applied, and no function has been deployed or called. The remaining signed-in integration, quota, cross-user, provider and production-readiness checks require authorized staging access and must happen before advertising this as an active AI feature.

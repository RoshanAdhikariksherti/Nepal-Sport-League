# NSL WhatsApp OTP proxy (Cloudflare Worker) — deploy guide

`send-whatsapp-otp` / `verify-whatsapp-otp` return **503** unless the request
carries a trusted `cf-connecting-ip` + a matching `x-otp-proxy-secret`. The app
can't hold that secret, so this Worker injects both and forwards to Supabase.

> **Draft** — review before deploying. It only relays the two OTP endpoints to
> one fixed Supabase host (not an open proxy).

## Files
- `whatsapp-otp-proxy.js` — the Worker.
- `wrangler.toml` — config (`SUPABASE_FUNCTIONS_URL`, `ALLOWED_ORIGINS` vars;
  `OTP_TRUSTED_PROXY_SECRET` secret).

## 1. Prereqs
```bash
npm i -g wrangler        # or use npx wrangler
wrangler login           # or: npx wrangler login
```

## 2. Generate ONE shared secret (use the SAME value in both places)
```bash
openssl rand -hex 32      # 64 chars, >= 32 required by the function
```

## 3. Set it on BOTH sides
```bash
# Supabase edge functions (production)
supabase secrets set OTP_TRUSTED_PROXY_SECRET=<the value above>

# Cloudflare Worker (from this proxy/ folder)
cd proxy
npx wrangler secret put OTP_TRUSTED_PROXY_SECRET   # paste the same value
```

## 4. Edit config, then deploy
Open `wrangler.toml`, confirm `SUPABASE_FUNCTIONS_URL` and `ALLOWED_ORIGINS`.
```bash
npx wrangler deploy
```
Note the printed URL, e.g. `https://nsl-whatsapp-otp-proxy.<your-sub>.workers.dev`.

## 5. Point the app at the Worker
In the app `.env` (and your web/host env), set the proxy origin (trailing `/`,
path must be `/`):
```
EXPO_PUBLIC_WHATSAPP_PROXY_URL=https://nsl-whatsapp-otp-proxy.<your-sub>.workers.dev/
```
`src/lib/whatsapp-auth-client.ts` builds `<origin>/functions/v1/<name>` from this,
so the Worker must be reachable at `/functions/v1/send-whatsapp-otp` and
`/functions/v1/verify-whatsapp-otp` (this Worker routes exactly those).

## 6. Smoke test
```bash
curl -i -X POST \
  https://nsl-whatsapp-otp-proxy.<your-sub>.workers.dev/functions/v1/send-whatsapp-otp \
  -H "apikey: <SUPABASE_ANON_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"phone":"+9779800000001"}'
```
- `401/400/429` from the function = **proxy is working** (headers reached it).
- `503 service_unavailable` = secret mismatch or missing IP → check step 3.
- `upstream_unreachable` / `proxy_misconfigured` = Worker env not set.

## Notes / gotchas
- **IP trust is Cloudflare-backed**: CF overwrites inbound `cf-connecting-ip`, so
  clients can't spoof it. The Worker forwards that value to Supabase.
- The Worker forwards `apikey` and `authorization` untouched. The OTP functions
  have `verify_jwt=false` (config.toml), so no user JWT is needed for send; verify
  uses its own flow.
- Keep `OTP_TRUSTED_PROXY_SECRET` identical on both sides; a length mismatch alone
  makes `trustedClientIp()` reject (constant-time length check).
- If you deploy the Worker to a custom domain, set `routes` in `wrangler.toml`.
- This Worker does NOT replace the WhatsApp creds themselves
  (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME`,
  `OTP_HASH_SECRET`) — set those on Supabase too (docs/DEPLOY_HOSTED.md §B).

## Troubleshooting — `wrangler tail` + real send-whatsapp-otp smoke test

Run the two log streams in **separate terminals** while you trigger a request, so
you can see the hop that fails (Worker → edge function → Meta).

```bash
# Terminal 1 — live Worker logs (from proxy/)
npx wrangler tail nsl-whatsapp-otp-proxy

# Terminal 2 — live edge-function logs (production)
supabase functions logs send-whatsapp-otp --limit 50
```

> The Worker logs only on failure paths today (`proxy_misconfigured`,
> `missing_client_ip`, `upstream_unreachable` are returned as JSON, not printed).
> To see per-request detail in `wrangler tail`, add a `console.log({ fnName,
> clientIp, status })` before the `fetch(upstreamUrl, …)` call and redeploy. The
> edge function already writes `console.error(...)` on its failure branches, so
> `supabase functions logs` is the more informative stream.

### Real smoke test (valid Nepali number)
```bash
curl -i -X POST \
  https://nsl-whatsapp-otp-proxy.<your-sub>.workers.dev/functions/v1/send-whatsapp-otp \
  -H "apikey: <SUPABASE_ANON_KEY>" \
  -H "Content-Type: application/json" \
  -H "Origin: https://nepalsportleague.com" \
  -d '{"phone":"+9779800000001"}'
```

### Response matrix
| HTTP | Body / signal | Meaning | Where to look |
|---|---|---|---|
| `200` | `{ "sent": true, ... }` | Worker forwarded, function reached Meta | success |
| `503` `service_unavailable` | from function | **`x-otp-proxy-secret` mismatch/absent** or no valid `cf-connecting-ip` | Worker headers vs `supabase secrets get OTP_TRUSTED_PROXY_SECRET` |
| `503` `service_unavailable` | from function (later line) | WhatsApp creds missing (`WHATSAPP_ACCESS_TOKEN`/`PHONE_NUMBER_ID`) or OTP store/RPC error | `supabase functions logs` |
| `400` `Enter a valid mobile number.` | from function | phone not a valid `+977` 10-digit mobile | request body |
| `429` | rate limit / cooldown | per-IP or per-number limit hit (`reserve_phone_otp_with_ip`) | wait, or test from a different IP |
| `405` `method_not_allowed` | Worker | not POST | use `-X POST` |
| `404` `not_found` | Worker | wrong path | must be `/functions/v1/send-whatsapp-otp` |
| `502` `upstream_unreachable` | Worker | `SUPABASE_FUNCTIONS_URL` wrong / egress blocked | `wrangler tail`, check var |
| `500` `proxy_misconfigured` | Worker | secret or URL var unset | `npx wrangler secret list` |
| CORS error in browser (curl works) | — | origin not in `ALLOWED_ORIGINS` | add the web origin |

### Correlating a failure
1. If `curl` returns **503** but `wrangler tail` shows the request reached the
   Worker → the problem is **header mismatch** at the function. Confirm both:
   ```bash
   supabase secrets get OTP_TRUSTED_PROXY_SECRET   # value A
   npx wrangler secret list                         # OTP_TRUSTED_PROXY_SECRET set? (value B)
   ```
   A and B must be byte-identical (length must match — the function does a
   constant-time length check first, so a trailing newline in one of them breaks it).
2. If `curl` returns **502/500** → the Worker never reached Supabase. Check
   `SUPABASE_FUNCTIONS_URL` and that the Worker has egress (it does by default).
3. If `curl` returns **200** but no WhatsApp arrives → delivery reached Meta but the
   **template is not approved** or the number isn't opted in. Check
   `supabase functions logs send-whatsapp-otp` for a Meta `graph.facebook.com`
   error, and the template status in the Meta console.
4. If the **app** fails but `curl` works → `EXPO_PUBLIC_WHATSAPP_PROXY_URL` is not
   the Worker origin (must be exactly `https://<worker>/` with path `/`), or the
   web origin isn't in `ALLOWED_ORIGINS`.

### `verify-whatsapp-otp`
Same proxy path (`/functions/v1/verify-whatsapp-otp`), same two headers. If send
works but verify 503s, it is almost always the `OTP_HASH_SECRET` differing between
the two functions, or the code/phone mismatch — not the proxy.

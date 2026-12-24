# Shop agent

1. Copy `app`, `lib` into your Next.js 15 project (keep your own `layout.tsx` if you have one).
2. `npm i @anthropic-ai/sdk @supabase/supabase-js`
3. Run `supabase/001_schema.sql` (skip if already run), then `002_reliability.sql`.
4. Create the owner's user in Supabase Auth; add a `shop_settings` row and products.
5. Env vars, on top of your existing ones: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `AT_USERNAME`, `AT_API_KEY`, `OTP_SECRET`, `CRON_SECRET` (long random strings for the last two).
6. Verify both numbers at `/settings`.
7. Call `GET /api/cron` every minute with header `Authorization: Bearer <CRON_SECRET>`.
   On Vercel's Hobby plan use an external scheduler or Supabase pg_cron.

## Stock, activation and calls
- Run `supabase/003_activation.sql`. Add products at `/stock`, verify numbers at `/settings`, then switch the agent on.
- Env vars: `APP_URL` (your https address, no trailing slash), `VAPI_SECRET`, `VAPI_MODEL_PROVIDER`, `VAPI_MODEL`
  (a model listed in your Vapi dashboard).
- In Vapi, add a Kenyan number over SIP. Leave its assistant empty, set its Server URL to `APP_URL/api/voice`
  and send the header `x-vapi-secret` with your `VAPI_SECRET`.
- To have calls to the shop's usual number answered, forward unanswered and busy calls to the agent's number.
  Forwarding every call would send transfers to the owner straight back to the agent.

## Reports and install
- Also copy `public` and run `supabase/004_reports.sql`.
- Reports are at `/`. The daily SMS summary is sent by the cron job after 6 pm Kenyan time.
- Install: Android and desktop Chrome/Edge use "Install app"; on iPhone use Safari, Share, Add to Home Screen.

# Production checkout staging (not enabled)

Separate PayPal Live integration for both brands. Sandbox remains unchanged. Production D1 database warta-checkout-live exists; products and orders tables initialized. The Worker is not deployed by this directory and PAYMENTS_ENABLED remains off.

## Before real payments
- Verify Live PayPal Malaysia Business account status and receiving settings for USD and MYR, and create dedicated Live app. Configure PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_MERCHANT_ID and PAYPAL_WEBHOOK_ID in Worker secrets; never in Git or chat. Create webhook at /webhook for capture completed, refunded and reversed. Test signature validation and reconciliation with real sandbox event fixtures before enabling. Existing public links remain unchanged until acceptance.
- Create two PRIVATE Supabase buckets warta-books-live and mjmbr-articles-live (application/pdf, 50 MB maximum, no public access or public read policy). Keep original sandbox buckets separate. Configure SUPABASE_SECRET_KEY as a Worker secret.
- Confirm approved book prices and existing article licenses. No paid-only restrictions inconsistent with prior open-access or distribution terms. The current CSV is private and stays outside Git.
- Deploy with PAYMENTS_ENABLED=off; configure a trusted checkout domain, rate limits, tested refund/recovery support, and a buyer receipt/support route; verify access denial, bad and duplicate webhooks, replay handling, payment pending/declined/refunded, object missing, and correct delivery. The browser-bound download lasts 24 hours; automated cross-browser recovery is not implemented. Do not turn on production before these checks. Never send credentials via query strings or expose paid files through public GitHub.
- Once accepted, enable only verified and authorized catalog rows and explicitly switch worker to live; connect site buttons to /checkout?sku=SKU. No test SKU can be sold on the live worker.

## New publication workflow

The same PayPal REST app supports both brands without creating per-product PayPal links. A trusted publishing operator runs publish.py using a CSV containing sku,brand,title,currency,amount,url,source_pdf (and optional sha256,bytes,object_key). Use a unique stable SKU, book-N or article-N; USD book price as approved; article MYR 15.00.

Dry run validates the PDF bytes, SHA and price. --apply uploads to private storage, reads the bytes back and writes the catalog row disabled. --apply --enable explicitly enables verified rows; do not use before production acceptance. Only run in a trusted private environment with scoped Cloudflare D1 Write token and server-only Supabase key provided via environment; do not hardcode or commit secrets. Use --root for local sources, --journal-zip for existing journal archive. Add the public metadata page with checkout link using the same SKU after successful import. Existing product records and immutable older PDF versions remain in place unless explicitly updated. A future CMS/publishing pipeline can invoke this helper after editorial approval; it is NOT currently wired into either public site's publishing process.

Tests: node --test *.test.mjs. These are offline checks, not live payment tests. No public deployment is implied.

For the GitHub copy, set LIVE_D1_ID, CLOUDFLARE_ACCOUNT_ID and SUPABASE_URL explicitly using production values. Copy wrangler.example.toml to a private wrangler.toml.

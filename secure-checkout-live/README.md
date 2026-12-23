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

## Production update (2026-12-23)
Production activated: PAYMENTS_ENABLED=live; 21 books and 145 articles enabled. Both public website checkout links and live checkout pages verified. Live order creation was tested for USD and MYR without capture. Real-money capture/download/refund have not been tested. Deployed Worker bundle contains scheduled intake registration, cron every 15 minutes.
The bundle is the deployment source; previous module and seed are historical staging files. Do not rerun seed or use the default off configuration to overwrite live settings. 
### Future publishing
1. Publish normal public metadata with a unique stable catalogue number/article ID, title, legitimate sale approval and price. For Warta Saya, assets/books.json must contain catalogNumber, currency=USD, plannedAccess=paid, priceUsd (two decimal places), priceSource=Publisher-confirmed USD price. MJMBR assets/article-catalog.json must contain title and path, and the ID must appear in assets/paid-pdf-articles.json following rights clearance.
2. Upload the PDF to the private production bucket, to intake/book-N.pdf or intake/article-ID.pdf. Never upload paid PDFs to public GitHub. Do not overwrite intake files or reuse IDs.
3. Every 15 minutes the Worker checks the latest 100 intake entries per brand, validates metadata, PDF signature and size up to 50,000,000 bytes, writes a SHA-256 named immutable copy, HEAD-checks it and inserts a new enabled D1 product. At most one new item per brand per tick. Existing records are not updated or reactivated. If a job fails, no new purchase is enabled. After verifying registration, archive/remove intake copies through the dashboard to keep the queue under 100 and avoid duplicated storage.
4. For large files or a CPU/time-limit error, use the existing trusted publishing helper instead. Worker free-tier scheduled CPU is limited; production registration with a real new publication not yet tested.
5. A full single-click publishing system still requires a trusted CMS/publisher that uploads the PDF and writes the editorial metadata together. The existing static sites do not have that authoring interface.

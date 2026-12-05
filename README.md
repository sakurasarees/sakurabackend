# Sakura Commerce API

Modular Node.js/Express API for the Sakura saree store. Uses MongoDB/Mongoose, Redis, Cloudinary, Razorpay and Resend.

## Runtime requirements

- Node.js 20.19 or newer
- MongoDB replica set (MongoDB Atlas is suitable). Checkout, returns and product/media updates use transactions.
- Redis for distributed API/auth rate limiting and catalogue caching in production
- Cloudinary for production product images/videos
- Razorpay keys and webhook secret for online payments
- Resend API key and verified sender for email OTP and transactional email

## Local setup

```bash
cp .env.example .env
# Set MONGO_URI, independent JWT secrets, and optional Cloudinary/Razorpay/Resend settings
npm install
npm run indexes
npm run seed
npm run dev
```

The local server listens on `http://localhost:5000`. Health endpoints are `/health` and `/health/ready`; the dynamic sitemap endpoint is `/sitemap.xml`.

`npm run seed` creates a development admin using `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`. The seed script intentionally refuses to run in production. Change the sample credentials before using a shared environment.

## Implemented API areas

| Prefix | Capabilities |
|---|---|
| `/api/v1/auth` | Registration, password login, refresh-token rotation, logout, profile, password changes and address book |
| `/api/v1/otp` | Email OTP login and password reset using Resend; 6-digit codes, expiry, attempt caps and resend cooldown |
| `/api/v1/products` | Public full-text catalogue search, filters, sorting, pagination; admin product CRUD, media upload, reorder, staged removal and archive |
| `/api/v1/vendors` | Admin-managed vendor CRUD/archival; vendors do not have separate accounts |
| `/api/v1/cart` | Persistent customer cart with stock/price refresh and quantity limits |
| `/api/v1/orders` | Server-priced checkout, stock decrement in a transaction, COD, order history, cancellation, tracking, return requests and admin return review |
| `/api/v1/payments` | Razorpay order verification, signed webhook processing, event deduplication and admin refund operation |
| `/api/v1/shipping` | Six-digit pincode validation, configured serviceability allowlist, shipping fee and estimated delivery window |
| `/api/v1/coupons` | Admin coupon management, validation, global usage limits and one-use-per-customer redemption |
| `/api/v1/wishlist` | Authenticated persistent wishlist |
| `/api/v1/reviews` | Delivered-order verified reviews and admin moderation/rating aggregation |
| `/api/v1/admin/analytics` | Revenue, order status, daily sales and top-product aggregation |
| `/api/v1/audit-logs` | Admin mutation audit history |
| `/api/v1/media` | Failed Cloudinary/local media cleanup visibility and retry |

## Product media policy

- Maximum 5 images and 2 videos per product, enforced by Multer field limits, server-side validation and Mongoose validators.
- Images: JPEG, PNG and WebP, maximum 15 MB before upload.
- Videos: MP4, WebM and QuickTime MOV, maximum 100 MB each.
- Uploads use disk-backed temporary storage, per-MIME streaming size limits, MIME allowlisting and file-signature checks. Cloudinary is used in production; local files are only a development fallback.
- The frontend uses `browser-image-compression` to produce WebP images (target 1.2 MB, max 2000 px). Cloudinary applies delivery transformations.
- Existing media removals/reordering are committed with the product update. Failed Cloudinary cleanup is stored in a database-backed retry queue. Media referenced by historical order snapshots is retained.

## Production configuration

The production environment validator refuses startup unless HTTPS storefront URLs, Redis, Cloudinary, Razorpay + webhook credentials, Resend and a serviceable-pincode configuration are present. It also rejects weak/equal JWT secrets and `TRUST_PROXY=true`.

Generate two independent random secrets of at least 32 characters. Configure `TRUST_PROXY` as the exact trusted proxy hop count (for example `1`) when behind a known reverse proxy; do not trust all proxies.

Example additional settings:

```env
NODE_ENV=production
CLIENT_URL=https://store.example.com
PUBLIC_SITE_URL=https://store.example.com
CORS_ORIGINS=https://admin.example.com
TRUST_PROXY=1
MONGO_URI=mongodb+srv://...
REDIS_URL=rediss://...
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
RAZORPAY_KEY_ID=...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
RESEND_API_KEY=...
EMAIL_FROM=Sakura <orders@example.com>
SERVICEABLE_PINCODES=273001,273002
SHIPPING_FEE_RUPEES=60
FREE_SHIPPING_THRESHOLD_RUPEES=1999
PAYMENT_HOLD_MINUTES=15
RETURN_WINDOW_DAYS=7
```

`SERVICEABLE_PINCODES` is currently a static allowlist, not a live courier aggregation API. Connect a shipping provider (for example Shiprocket/Delhivery) before promising live serviceability, rates or tracking. The configured estimated delivery window is indicative only.

## Database indexes

Run `npm run indexes` after deployment and before accepting traffic. It creates declared indexes without dropping unrelated indexes. Resolve duplicate SKU/email/coupon/media identifiers before applying unique indexes. Production disables automatic Mongoose index creation.

## Tests and checks

```bash
npm run validate
```

This runs ESLint, JavaScript syntax checks, and the included Node test suite, which covers commerce calculations, pincode validation, signature comparison, media signatures, upload MIME/size limits and image/video count caps. The API also requires integration tests against a replica-set MongoDB and Razorpay sandbox before launch; see the release checklist below.

## Important release gates / limitations

- The current Vite storefront is a client-rendered SPA. It updates product metadata, canonical URLs and Product JSON-LD at runtime and the API exposes a sitemap, but this is not equivalent to server-side rendering. Use Next.js or a prerendered public storefront if organic SEO is a major acquisition channel. The admin can remain Vite.
- Shipping is currently allowlist + configured fee, not a live carrier integration.
- Uploaded files are signature-checked but not antivirus-scanned. Add a malware scanning/quarantine service before public uploads at scale.
- Payment refunds are intentionally guarded by a `processing` state. Ambiguous gateway timeouts must be reconciled in the Razorpay dashboard before retrying; do not blindly retry an uncertain refund.
- No live secrets/provider accounts are included. Sandbox payment/webhook tests, Resend sender verification, Cloudinary tests, staging load tests, backup restore drills and a production WAF/CDN are deployment tasks.
- A successful unit test run does not prove transaction/concurrency behavior. Run the full integration and load test plan against your actual replica-set topology before launch.

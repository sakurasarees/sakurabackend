# Sakura production-readiness implementation notes

## Existing application capabilities found in the supplied repositories

### Backend
- Express API with versioned `/api/v1` routes.
- MongoDB/Mongoose models for users, products, carts, orders, coupons, reviews, vendors, OTPs, notifications, audit logs, payment webhook events and media cleanup.
- Email/password and email OTP authentication, short-lived access JWTs, HttpOnly refresh cookie, refresh rotation and token-version invalidation.
- Product CRUD, catalogue search/filter/sort/pagination, Cloudinary/local development media handling, media signature checks, maximum 5 images and 2 videos.
- Cart, checkout, order history, cancellation, returns, shipping quote, Razorpay order/payment verification/webhook/refund.
- Admin vendor/coupon/review/return/audit/media-cleanup/analytics routes.
- Helmet, CORS allowlist, Mongo operator sanitization, HPP, rate limiting, request validation, structured logging, health route, sitemap, Redis cache/rate-limit support and background job loops.

### Frontend
- React + Vite + MUI + Redux Toolkit and React Router.
- Home, product catalogue/detail, login/register/forgot password, cart, checkout, account, orders, wishlist.
- Admin dashboard, product management, vendors, coupons, review moderation, audit logs, return requests and media cleanup.
- Razorpay checkout, email OTP UI, responsive MUI layouts, PWA manifest/service worker, product metadata and Product JSON-LD.

## Changes made in this pass

### Backend
1. Email OTP login now consumes the OTP using a conditional atomic `findOneAndUpdate`; concurrent requests cannot both consume the same valid OTP.
2. Password-reset OTP consumption is also atomic and failed-attempt increments use a conditional atomic update.
3. Refund initiation now atomically claims `refundStatus=processing` before calling Razorpay, preventing two concurrent admin requests from issuing duplicate refunds. Ambiguous provider/network outcomes remain in `processing` for reconciliation; explicit 4xx rejections are marked failed.
4. Return requests now use one conditional atomic update checking delivered status, return-window cutoff and existing request state.
5. Raw request-body bytes are retained only for the Razorpay webhook, not for every JSON API request.
6. Added regression tests for these source-level invariants.

### Frontend
1. Product-card images now use semantic `<img>` rendering with `loading=lazy`, async decoding and descriptive alt text instead of CSS background images.
2. Added reusable route-level SEO metadata handling and applied it to the home and catalogue pages.
3. Added `noindex,nofollow` metadata while customer-private and admin route guards are mounted.
4. Checkout now reuses a session-scoped idempotency UUID when a request times out before its result is known, reducing duplicate order creation on retry. The key is removed after the server confirms order creation.
5. Added dependency-free static regression checks.

## Verification performed

### Backend
- `node scripts/checkSyntax.js`: passed; 76 JavaScript files checked, zero syntax failures.
- `node --test`: passed; 13 tests, 0 failures.
- Existing unit tests cover price selection, coupon discount cap, shipping threshold, Indian pincode validation, timing-safe signature comparison, media count limits, media signatures and upload MIME/size allowlists.
- Added source regression tests cover atomic OTP consumption, atomic refund claim, atomic return-request claim and webhook-only raw-body retention.

### Frontend
- `npm run test:static`: passed; lazy image attributes, alt text, product structured data/canonical metadata, private-route noindex and checkout idempotency are present.
- Full Vite production build was not run: `npm ci` timed out repeatedly while fetching npm packages, and offline installation reported a missing cached `browser-image-compression` tarball. No build pass is claimed.

## Deployment / production gates still requiring real infrastructure

- Run full `npm ci`, `npm run build` and frontend/browser tests in CI with registry access.
- Run MongoDB replica-set integration tests; transactions require a replica set or sharded cluster, not a standalone MongoDB server.
- Configure and verify Redis, Cloudinary, Razorpay live/test credentials, webhook secret, Resend sender and real shipping pincode/serviceability source.
- Perform Razorpay webhook replay, late-payment-after-expiry, refund reconciliation and inventory concurrency tests against provider sandbox plus MongoDB replica set.
- Add malware scanning and media content inspection (dimensions, duration, codec) before production publishing.
- Add real shipping carrier integration/tracking. Current shipping serviceability is a configured pincode allowlist and static ETA, not a carrier API.
- Add deployment-specific WAF/CDN, backups and restore drill, centralized monitoring/alerts, CI dependency/container scanning, and load tests.
- Current backend workers run as intervals in the API process. They use database claim/lease patterns, but for larger horizontal deployments move them to dedicated worker processes and validate lease recovery under crash conditions.
- Product pages currently update metadata client-side. Search-engine-grade SEO/social previews need SSR or prerendered HTML per product/category; client-side metadata alone is insufficient for reliable crawler previews.
- Email OTP is implemented; SMS OTP provider integration is not included.
- Multi-device sessions currently share a single refresh-token hash per user; implement a separate session collection if concurrent device sessions are a product requirement.

## Release status

This pass improves important race conditions and frontend SEO/performance behavior, but the product is **not certified production-ready**. The full frontend build, database-backed integration tests, provider sandbox tests, malware scanning and load testing remain release gates.

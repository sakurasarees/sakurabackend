# Sakura media and checkout release verification

## Implemented in this change

- Cloudinary image variants are generated on upload: 240px thumbnail, 480px small, 900px medium, 1800px large. Variants and source dimensions are persisted on product media.
- Existing Cloudinary media without saved variants gets responsive transformation URLs at render time.
- Catalogue images use `srcSet`, `sizes`, async decode, lazy loading, and high fetch priority for the first two visible products. Failed card images fall back to the Sakura mark.
- Product detail uses a high-priority responsive main image, responsive thumbnails, adjacent-image preloading and an on-demand high-resolution dialog. Failed main images show the existing fallback.
- Product videos remain `preload=none` with poster images so the full video is not downloaded just by browsing the product page.
- Checkout retains the same session idempotency key until COD is completed or Razorpay verification succeeds. Dismissed/failed payment attempts can reuse the pending order on retry.

## Automated tests run in this repository

- Backend: `npm test` (14 tests passed).
- Backend: `npm run check` (77 JavaScript files syntax-checked, 0 failures).
- Frontend: `npm test` (static regression and media URL/delivery tests passed).
- Frontend production bundle: not run in this environment because `vite` is not installed and `npm ci` timed out. Run `npm ci && npm run build` in CI or a connected machine.

## Required staging tests (not simulated by unit tests)

### Media
1. Upload JPEG, PNG and WebP source files at representative 1–15 MB sizes; verify all 4 Cloudinary variants return HTTP 200 and `Content-Type: image/avif`, `image/webp`, or supported fallback.
2. Verify 320/480/900/1800 `srcSet` selection at 360px, 768px, 1440px and 1920px viewports.
3. Verify the initial catalogue image is prioritized, below-fold images are lazy, and zoom loads the 1800px rendition only after opening.
4. Verify broken Cloudinary URLs trigger the product-card/main-image fallback.
5. Upload videos and confirm the poster loads while video bytes remain unrequested until playback. Measure playback start and seeking on 4G and slow 3G profiles.
6. Check Cloudinary transformation status for eager video renditions; asynchronous transformations may be unavailable immediately after upload.

### Checkout
1. COD: successful order, cart clear, duplicate-click prevention.
2. Razorpay: success, failure, modal dismissal, script blocked, browser reload, and network loss after order creation.
3. Replay the same idempotency key: exactly one order must exist and the same pending gateway order must be returned.
4. Replay webhook event ID: exactly one payment state transition and one notification.
5. Invalid webhook signature and amount/currency/order mismatch must be rejected.
6. Concurrent purchase of final stock: only one checkout succeeds; stock never becomes negative.
7. Payment captured after expiry/cancellation: order enters refund reconciliation and inventory is not re-reserved.
8. Coupon limit under concurrent requests: usage count must not exceed configured limit.

### Performance
- Run `k6 run -e BASE_URL=https://staging.example.com tests/load/catalog.k6.js` against staging only.
- Run Lighthouse mobile on home, listing and product detail; target LCP <= 2.5s, INP <= 200ms, CLS <= 0.1.
- Capture real Web Vitals and Cloudinary image/video transfer sizes. Do not infer these metrics from local builds.

## Not included / external requirements

- Adaptive HLS/DASH video playback requires a configured streaming profile and an HLS-capable player (for broad Chrome/Firefox support). Current delivery is poster + progressive video with deferred loading; do not describe it as adaptive streaming.
- SSR/prerendering is not added; product SEO metadata is client-rendered. For reliable crawler previews, move the public storefront to SSR/SSG or add a verified prerender deployment.
- Actual carrier rates/tracking, email/SMS delivery, Razorpay sandbox and Cloudinary CDN performance require live provider credentials and staging infrastructure.

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const latency = new Trend('catalog_latency');
const failures = new Rate('catalog_failures');
const baseUrl = __ENV.BASE_URL;
if (!baseUrl) throw new Error('Set BASE_URL, e.g. BASE_URL=https://staging.example.com');

export const options = {
  scenarios: {
    catalogue_browse: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '1m', target: 10 },
        { duration: '2m', target: 30 },
        { duration: '2m', target: 60 },
        { duration: '1m', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
    catalog_latency: ['p(95)<500'],
    catalog_failures: ['rate<0.01'],
  },
};

export default function () {
  const response = http.get(`${baseUrl}/api/v1/products?page=1&limit=12&sort=-createdAt`, {
    headers: { Accept: 'application/json' },
    tags: { endpoint: 'catalog-list' },
  });
  latency.add(response.timings.duration);
  const ok = check(response, {
    'catalogue returns 200': (r) => r.status === 200,
    'catalogue payload has items': (r) => {
      try { return Array.isArray(r.json('items')); } catch { return false; }
    },
  });
  failures.add(!ok);
  sleep(1);
}

// Static-only Cloudflare Worker for the Educational Demo subdomain.
// Zero /api/* routes, zero cookies, zero storage bindings, zero analytics, strict hash-based CSP, camera disabled.
import DEMO_HTML from '../../dist/demo/index.html';
import META from '../../dist/demo/hash.json';

const CSP = [
  "default-src 'none'",
  `script-src 'sha256-${META.scriptSha256}'`,
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "media-src 'none'",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'"
].join('; ');

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { 'allow': 'GET, HEAD', 'cache-control': 'no-store' } });
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return new Response(request.method === 'HEAD' ? null : DEMO_HTML, {
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'content-security-policy': CSP,
          'x-frame-options': 'DENY',
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'no-referrer',
          'permissions-policy': 'camera=(), microphone=(), geolocation=()',
          'strict-transport-security': 'max-age=31536000; includeSubDomains',
          'cache-control': 'no-store'
        }
      });
    }
    return new Response('Not Found', { status: 404, headers: { 'cache-control': 'no-store' } });
  }
};

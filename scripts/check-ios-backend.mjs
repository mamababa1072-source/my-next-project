const apiBaseUrl = process.env.VITE_API_BASE_URL?.replace(/\/+$/, '');
if (!apiBaseUrl) throw new Error('VITE_API_BASE_URL must be set.');

const appOrigin = 'capacitor://localhost';

async function request(path, options = {}) {
  try {
    return await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    const reason = error?.cause?.code || error?.message || String(error);
    throw new Error(`${options.method || 'GET'} ${path} could not reach the production API (${reason}).`);
  }
}

async function getJson(path) {
  const response = await request(path, {
    headers: { 'X-ELU-Mobile': '1' },
  });
  if (!response.ok) throw new Error(`GET ${path} returned HTTP ${response.status}.`);
  return response.json();
}

const directHealth = await request('/api/health');
if (!directHealth.ok) throw new Error(`Direct API health check returned HTTP ${directHealth.status} at ${directHealth.url}.`);
if (!directHealth.headers.get('content-type')?.includes('application/json')) {
  throw new Error(`Direct API health check did not reach the JSON API (HTTP ${directHealth.status}, ${directHealth.headers.get('content-type') || 'no content type'} at ${directHealth.url}).`);
}
const directHealthPayload = await directHealth.json();
if (directHealthPayload.ok !== true) throw new Error('Direct API health endpoint did not report ok.');
console.log(`PASS direct API health (${directHealth.url})`);

const preflight = await request('/api/home', {
  method: 'OPTIONS',
  headers: {
    Origin: appOrigin,
    'Access-Control-Request-Method': 'GET',
    'Access-Control-Request-Headers': 'authorization,content-type,x-elu-mobile',
  },
});
const preflightAllowOrigin = preflight.headers.get('access-control-allow-origin');
const allowedHeaders = (preflight.headers.get('access-control-allow-headers') || '')
  .toLowerCase().split(',').map((header) => header.trim());
const preflightAllowed = preflight.status >= 200 && preflight.status < 300
  && preflightAllowOrigin === appOrigin
  && ['authorization', 'content-type', 'x-elu-mobile'].every((header) => allowedHeaders.includes(header));
if (preflightAllowed) {
  console.log(`PASS browser CORS preflight (HTTP ${preflight.status})`);
} else {
  console.warn(`WARN browser CORS is unavailable (HTTP ${preflight.status}, Access-Control-Allow-Origin=${preflightAllowOrigin || '(missing)'}); the native app uses CapacitorHttp to make these requests without WebView CORS.`);
}

const config = await getJson('/api/config');
if (!Array.isArray(config.categories)) throw new Error('Store config did not return categories.');
console.log(`PASS store config (${config.categories.length} categories)`);

const home = await getJson('/api/home');
for (const key of ['categories', 'featured', 'bestsellers', 'offers', 'android']) {
  if (!Array.isArray(home[key])) throw new Error(`Home payload field "${key}" is not an array.`);
}
console.log(`PASS home payload (${home.categories.length} categories)`);

const categories = await getJson('/api/categories');
if (!Array.isArray(categories.categories)) throw new Error('Categories endpoint returned an invalid payload.');
console.log(`PASS categories endpoint (${categories.categories.length} categories)`);

const products = await getJson('/api/products?limit=1');
if (!Array.isArray(products.items)) throw new Error('Products endpoint returned an invalid payload.');
console.log(`PASS products endpoint (${products.items.length} product sample)`);

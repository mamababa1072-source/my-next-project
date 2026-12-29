const apiBaseUrl = process.env.VITE_API_BASE_URL?.replace(/\/+$/, '');
if (!apiBaseUrl) throw new Error('VITE_API_BASE_URL must be set.');

const appOrigin = 'capacitor://localhost';
const requestHeaders = {
  Origin: appOrigin,
  'X-ELU-Mobile': '1',
};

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
    headers: requestHeaders,
  });
  if (!response.ok) throw new Error(`GET ${path} returned HTTP ${response.status}.`);
  if (response.headers.get('access-control-allow-origin') !== appOrigin) {
    throw new Error(`GET ${path} did not allow the Capacitor app origin.`);
  }
  if (response.headers.get('access-control-allow-credentials') !== 'true') {
    throw new Error(`GET ${path} did not allow credentialed app requests.`);
  }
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

const nativeHealth = await request('/api/health', { headers: requestHeaders });
const nativeHealthAllowOrigin = nativeHealth.headers.get('access-control-allow-origin');
if (nativeHealthAllowOrigin !== appOrigin) {
  throw new Error(`Native GET ${nativeHealth.url} returned HTTP ${nativeHealth.status} with Access-Control-Allow-Origin=${nativeHealthAllowOrigin || '(missing)'}.`);
}
console.log(`PASS native GET CORS (${nativeHealth.status})`);

const preflight = await request('/api/home', {
  method: 'OPTIONS',
  headers: {
    Origin: appOrigin,
    'Access-Control-Request-Method': 'GET',
    'Access-Control-Request-Headers': 'authorization,content-type,x-elu-mobile',
  },
});
if (preflight.status < 200 || preflight.status >= 300) {
  throw new Error(`Capacitor CORS preflight returned HTTP ${preflight.status}.`);
}
const preflightAllowOrigin = preflight.headers.get('access-control-allow-origin');
if (preflightAllowOrigin !== appOrigin) {
  throw new Error(`CORS preflight for ${preflight.url} returned HTTP ${preflight.status} with Access-Control-Allow-Origin=${preflightAllowOrigin || '(missing)'}.`);
}
const allowedHeaders = (preflight.headers.get('access-control-allow-headers') || '')
  .toLowerCase().split(',').map((header) => header.trim());
for (const header of ['authorization', 'content-type', 'x-elu-mobile']) {
  if (!allowedHeaders.includes(header)) throw new Error(`CORS preflight does not allow ${header}.`);
}
console.log(`PASS Capacitor CORS preflight (HTTP ${preflight.status})`);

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

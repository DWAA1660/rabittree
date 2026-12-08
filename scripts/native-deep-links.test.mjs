import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyHostedAssociations } from './check-native-associations.mjs';
import { androidManifest, associations, iosEntitlements, iosProject, linkHost } from './native-deep-links.mjs';

const host = 'rabbit.example.test';
const fingerprint = Array(32).fill('AA').join(':');
const env = {
  RABBITTREE_APP_LINK_HOST: host,
  VITE_PUBLIC_URL: `https://${host}/`,
  VITE_API_BASE_URL: 'https://api.example.test',
  RABBITTREE_ANDROID_SHA256: fingerprint,
  RABBITTREE_IOS_APP_ID_PREFIX: 'ABCDEF0123',
};

test('generates scoped app associations for the intended signed packages', () => {
  const { assetlinks, apple } = associations(env);
  assert.deepEqual(assetlinks[0].target, {
    namespace: 'android_app',
    package_name: 'com.rabbittree.app',
    sha256_cert_fingerprints: [fingerprint],
  });
  assert.deepEqual(apple.applinks.details[0], {
    appIDs: ['ABCDEF0123.com.rabbittree.app'],
    components: ['/r/*', '/rt/*', '/routes/*', '/p/*', '/transfer/*'].map((pattern) => ({ '/': pattern })),
  });
});

test('rejects cross-host, unsafe and incomplete setup', () => {
  assert.throws(() => linkHost({ ...env, VITE_PUBLIC_URL: 'https://other.example.test' }), /match/);
  for (const malformed of ['*.example.test', 'rabbit.example.test:444', 'https://rabbit.example.test', 'rabbit.example.test/"', '127.0.0.1']) {
    assert.throws(() => linkHost({ ...env, RABBITTREE_APP_LINK_HOST: malformed }), /hostname/);
  }
  assert.throws(() => associations({ ...env, RABBITTREE_ANDROID_SHA256: '' }), /fingerprints/);
  assert.throws(() => associations({ ...env, RABBITTREE_IOS_APP_ID_PREFIX: '' }), /App ID prefix/);
});

test('Android filter only opts into verified HTTPS shared routes and is idempotent', () => {
  const original = '<manifest><application><activity android:name=".MainActivity" android:launchMode="singleTask">\n</activity></application></manifest>';
  const applied = androidManifest(original, host);
  assert.match(applied, /android:autoVerify="true"/);
  assert.match(applied, /android:scheme="https" android:host="rabbit\.example\.test"/);
  assert.deepEqual([...applied.matchAll(/android:pathPrefix="([^"]+)"/g)].map((m) => m[1]),
    ['/r/', '/rt/', '/routes/', '/p/', '/transfer/']);
  assert.equal(androidManifest(applied, host), applied);
  assert.throws(() => androidManifest(applied, 'other.example.test'), /regenerate/i);
});

test('iOS ties its associated domains entitlement to both build configurations', () => {
  const original = '\tproject debug\n\t\tCODE_SIGN_STYLE = Automatic;\n\tproject release\n\t\tCODE_SIGN_STYLE = Automatic;\n';
  const applied = iosProject(original);
  assert.equal(applied.split('\t\tCODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n').length - 1, 2);
  assert.equal(iosProject(applied), applied);
  assert.match(iosEntitlements(host), /com\.apple\.developer\.associated-domains/);
  assert.match(iosEntitlements(host), /<string>applinks:rabbit\.example\.test<\/string>/);
});

const json = (data) => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json; charset=utf-8' } });

test('preflight checks the two exact public URLs without following redirects', async () => {
  const { assetlinks, apple } = associations(env);
  const requests = [];
  const result = await verifyHostedAssociations(env, (url, options) => {
    requests.push(String(url));
    assert.equal(options.redirect, 'manual');
    return json(url.pathname.endsWith('assetlinks.json') ? assetlinks : apple);
  });
  assert.equal(result, host);
  assert.deepEqual(requests.sort(), [
    `https://${host}/.well-known/apple-app-site-association`,
    `https://${host}/.well-known/assetlinks.json`,
  ]);
});

test('preflight rejects redirects and SPA fallback pages together', async () => {
  await assert.rejects(verifyHostedAssociations(env, (url) => url.pathname.endsWith('assetlinks.json')
    ? Response.redirect('https://wrong.example.test/assetlinks.json')
    : new Response('<html>RabbitTree</html>', { headers: { 'content-type': 'text/html' } })),
  (error) => /assetlinks\.json: expected HTTP 200 with no redirect, got 302/.test(error.message) &&
    /apple-app-site-association: expected Content-Type application\/json/.test(error.message));
});

test('preflight catches signing drift and unexpected iOS app-link scope', async () => {
  const { assetlinks, apple } = associations(env);
  assetlinks[0].target.sha256_cert_fingerprints.push(Array(32).fill('BB').join(':'));
  apple.applinks.details[0].components.push({ '/': '/*' });
  await assert.rejects(verifyHostedAssociations(env, (url) => json(url.pathname.endsWith('assetlinks.json') ? assetlinks : apple)),
    (error) => /Android signing fingerprints/.test(error.message) && /app ID or supported route scope/.test(error.message));
});

test('preflight rejects oversized and malformed responses', async () => {
  await assert.rejects(verifyHostedAssociations(env, (url) =>
    new Response(url.pathname.endsWith('assetlinks.json') ? ' '.repeat(131_073) : '<not JSON>',
      { headers: { 'content-type': 'application/json' } })),
  (error) => error.message.split('\n').length === 2 && /no larger than 131072 bytes/.test(error.message));
});

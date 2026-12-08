import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { associations, linkHost } from './native-deep-links.mjs';

const androidPath = '/.well-known/assetlinks.json';
const applePath = '/.well-known/apple-app-site-association';
const maxBytes = 128 * 1024;
const sameValues = (actual, expected) => actual.length === expected.length &&
  expected.every((entry) => actual.includes(entry));

async function responseJson(origin, path, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(new URL(path, origin), {
      redirect: 'manual',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error(`${path}: HTTPS request failed or timed out.`);
  }
  if (response.status !== 200 || response.redirected) {
    await response.body?.cancel();
    throw new Error(`${path}: expected HTTP 200 with no redirect, got ${response.status}.`);
  }
  if (response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    await response.body?.cancel();
    throw new Error(`${path}: expected Content-Type application/json.`);
  }

  const chunks = [];
  let size = 0;
  const reader = response.body?.getReader();
  if (!reader) throw new Error(`${path}: missing response body.`);
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error(`response exceeds ${maxBytes} bytes`);
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
  } catch {
    throw new Error(`${path}: expected a complete, valid JSON document no larger than ${maxBytes} bytes.`);
  } finally {
    reader.releaseLock();
  }
}

function verifyAndroid(document, expected) {
  const [{ relation: [relation], target }] = expected;
  const signingStatements = Array.isArray(document) && document.filter((statement) =>
    statement?.target?.namespace === target.namespace && statement.target.package_name === target.package_name &&
    Array.isArray(statement.relation) && statement.relation.includes(relation));
  const fingerprints = signingStatements && [...new Set(signingStatements.flatMap(
    (statement) => Array.isArray(statement.target.sha256_cert_fingerprints)
      ? statement.target.sha256_cert_fingerprints : [],
  ).map((value) => typeof value === 'string' ? value.toUpperCase() : value))];
  if (!fingerprints || !sameValues(fingerprints, target.sha256_cert_fingerprints)) {
    throw new Error(`${androidPath}: the RabbitTree app-link statement does not match the expected Android signing fingerprints.`);
  }
}

function verifyApple(document, expected) {
  const { appIDs: [appId], components } = expected.applinks.details[0];
  const details = document?.applinks?.details;
  const statements = Array.isArray(details) && details.filter((entry) =>
    entry?.appID === appId || (Array.isArray(entry?.appIDs) && entry.appIDs.includes(appId)));
  // Require the generated components form and the exact scope. An extra legacy
  // paths statement or a query/form constraint could change what iOS opens.
  const valid = statements?.length === 1 && Array.isArray(statements[0].appIDs) &&
    !Object.hasOwn(statements[0], 'appID') && !Object.hasOwn(statements[0], 'paths') &&
    Array.isArray(statements[0].components) &&
    statements[0].components.every((entry) => entry && Object.keys(entry).length === 1 && typeof entry['/'] === 'string') &&
    sameValues(statements[0].components.map((entry) => entry['/']), components.map((entry) => entry['/']));
  if (!valid) throw new Error(`${applePath}: the RabbitTree app ID or supported route scope does not match.`);
}

export async function verifyHostedAssociations(env = process.env, fetchImpl = fetch) {
  const host = linkHost(env);
  const expected = associations(env);
  const origin = `https://${host}`;
  const results = await Promise.allSettled([
    responseJson(origin, androidPath, fetchImpl).then((document) => verifyAndroid(document, expected.assetlinks)),
    responseJson(origin, applePath, fetchImpl).then((document) => verifyApple(document, expected.apple)),
  ]);
  const errors = results.filter((result) => result.status === 'rejected').map((result) => result.reason.message);
  if (errors.length) throw new Error(errors.join('\n'));
  return host;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 2) throw new Error('Usage: node scripts/check-native-associations.mjs');
    const host = await verifyHostedAssociations();
    console.log(`Hosted association files match for ${host}. OS verification and signed device testing are still required.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, '../../..');
const specPath = resolve(repositoryRoot, 'services/readings/openapi.yaml');

function decodePointerPart(value) {
  return value.replaceAll('~1', '/').replaceAll('~0', '~');
}

function resolveReference(document, reference) {
  if (!reference.startsWith('#/')) {
    throw new Error(`Unsupported reference: ${reference}`);
  }

  return reference.slice(2).split('/').reduce((value, part) => value[decodePointerPart(part)], document);
}

function resolveNode(document, value) {
  if (Array.isArray(value)) {
    return value.map((item) => resolveNode(document, item));
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (typeof value.$ref === 'string') {
    const referenced = resolveNode(document, resolveReference(document, value.$ref));
    const siblings = Object.fromEntries(
      Object.entries(value).filter(([key]) => key !== '$ref').map(([key, item]) => [key, resolveNode(document, item)]),
    );
    return { ...referenced, ...siblings };
  }
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolveNode(document, item)]));
}

function valueType(value) {
  if (Array.isArray(value)) {
    return 'array';
  }
  if (value === null) {
    return 'null';
  }
  if (Number.isInteger(value)) {
    return 'integer';
  }
  return typeof value;
}

function shownValue(value) {
  return value === undefined ? 'missing' : JSON.stringify(value);
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function isValidDateTime(value) {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    && !Number.isNaN(Date.parse(value));
}

function addMismatch(mismatches, path, expected, actualType, actualValue) {
  mismatches.push({ path, expected, actualType, actualValue });
}

function validateSchema(schema, value, path, mismatches) {
  if (schema.type) {
    const matches = schema.type === 'integer'
      ? Number.isInteger(value)
      : schema.type === 'number'
        ? typeof value === 'number' && Number.isFinite(value)
        : schema.type === 'array'
          ? Array.isArray(value)
          : schema.type === 'object'
            ? value !== null && typeof value === 'object' && !Array.isArray(value)
            : typeof value === schema.type;
    if (!matches) {
      addMismatch(mismatches, path, `expected ${schema.type}`, valueType(value), shownValue(value));
      return;
    }
  }

  if (schema.enum && !schema.enum.includes(value)) {
    addMismatch(mismatches, path, `expected one of ${JSON.stringify(schema.enum)}`, valueType(value), shownValue(value));
  }
  if (typeof schema.minimum === 'number' && typeof value === 'number' && value < schema.minimum) {
    addMismatch(mismatches, path, `expected minimum ${schema.minimum}`, valueType(value), shownValue(value));
  }
  if (schema.pattern && typeof value === 'string' && !new RegExp(schema.pattern).test(value)) {
    addMismatch(mismatches, path, `expected pattern ${schema.pattern}`, valueType(value), shownValue(value));
  }
  if (schema.format === 'date' && typeof value === 'string' && !isValidDate(value)) {
    addMismatch(mismatches, path, 'expected format date', valueType(value), shownValue(value));
  }
  if (schema.format === 'date-time' && typeof value === 'string' && !isValidDateTime(value)) {
    addMismatch(mismatches, path, 'expected format date-time', valueType(value), shownValue(value));
  }

  if (schema.type === 'object' && value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const property of schema.required ?? []) {
      if (!Object.hasOwn(value, property)) {
        const propertyPath = path ? `${path}.${property}` : property;
        addMismatch(mismatches, propertyPath, 'expected required field', 'missing', 'missing');
      }
    }
    for (const [property, propertySchema] of Object.entries(schema.properties ?? {})) {
      if (Object.hasOwn(value, property)) {
        const propertyPath = path ? `${path}.${property}` : property;
        validateSchema(propertySchema, value[property], propertyPath, mismatches);
      }
    }
  }

  if (schema.type === 'array' && Array.isArray(value)) {
    if (schema.items) {
      for (const item of value) {
        validateSchema(schema.items, item, `${path}[]`, mismatches);
      }
    }
  }
}

function operationSchema(document, path) {
  const operation = resolveNode(document, document.paths[path].get);
  return resolveNode(document, operation.responses['200'].content['application/json'].schema);
}

function groupedMismatchLines(mismatches, body) {
  const groups = new Map();
  for (const mismatch of mismatches) {
    const key = `${mismatch.path}\u0000${mismatch.expected}\u0000${mismatch.actualType}`;
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      groups.set(key, { ...mismatch, count: 1 });
    }
  }

  return [...groups.values()].map((group) => {
    const occurrence = group.path.startsWith('readings[]') && Array.isArray(body.readings)
      ? `${group.count} of ${body.readings.length} readings`
      : `${group.count} occurrence${group.count === 1 ? '' : 's'}`;
    return `  - ${group.path}: ${group.expected}, got ${group.actualType} (${group.actualValue}) in ${occurrence}`;
  });
}

async function fetchJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  let body;
  try {
    body = await response.json();
  } catch {
    body = await response.text();
  }
  return { response, body };
}

function endpointLabel(path) {
  return `GET ${path}`.padEnd(34, ' ');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    process.stderr.write('Usage: node .github/skills/meter-api-contract/check-contract.mjs <meterId>\n');
    return 2;
  }

  const meterId = args[0];
  const document = parse(await readFile(specPath, 'utf8'));
  const baseUrl = document.servers?.[0]?.url;
  if (!baseUrl) {
    process.stderr.write('No server URL is defined in services/readings/openapi.yaml\n');
    return 2;
  }

  process.stdout.write(`Contract check: meter ${meterId} against services/readings/openapi.yaml\n`);
  const meterPath = `/meters/${encodeURIComponent(meterId)}`;
  const readingsPath = `${meterPath}/readings`;
  let meterResult;
  let readingsResult;

  try {
    meterResult = await fetchJson(new URL(meterPath, baseUrl));
    if (meterResult.response.status === 404) {
      process.stdout.write(`${endpointLabel(meterPath)}NOT FOUND\n`);
      process.stdout.write('Result: ERROR (meter not found). Start it with npm run dev:readings.\n');
      return 2;
    }
    if (meterResult.response.status !== 200) {
      process.stdout.write(`${endpointLabel(meterPath)}HTTP ${meterResult.response.status}\n`);
      process.stdout.write('Result: ERROR. Start it with npm run dev:readings.\n');
      return 2;
    }

    readingsResult = await fetchJson(new URL(readingsPath, baseUrl));
    if (readingsResult.response.status !== 200) {
      process.stdout.write(`${endpointLabel(readingsPath)}HTTP ${readingsResult.response.status}\n`);
      process.stdout.write('Result: ERROR. Start it with npm run dev:readings.\n');
      return 2;
    }
  } catch {
    process.stdout.write(`Result: ERROR (readings service not reachable at ${baseUrl}). Start it with npm run dev:readings.\n`);
    return 2;
  }

  const meterMismatches = [];
  const readingsMismatches = [];
  validateSchema(operationSchema(document, '/meters/{meterId}'), meterResult.body, '', meterMismatches);
  validateSchema(operationSchema(document, '/meters/{meterId}/readings'), readingsResult.body, '', readingsMismatches);

  const meterGroups = groupedMismatchLines(meterMismatches, meterResult.body);
  const readingsGroups = groupedMismatchLines(readingsMismatches, readingsResult.body);
  process.stdout.write(`${endpointLabel(meterPath)}${meterGroups.length === 0 ? 'OK' : `${meterGroups.length} mismatch${meterGroups.length === 1 ? '' : 'es'}`}\n`);
  for (const line of meterGroups) {
    process.stdout.write(`${line}\n`);
  }
  process.stdout.write(`${endpointLabel(readingsPath)}${readingsGroups.length === 0 ? 'OK' : `${readingsGroups.length} mismatch${readingsGroups.length === 1 ? '' : 'es'}`}\n`);
  for (const line of readingsGroups) {
    process.stdout.write(`${line}\n`);
  }

  const mismatchCount = meterGroups.length + readingsGroups.length;
  if (mismatchCount === 0) {
    process.stdout.write('Result: OK (no mismatches)\n');
    return 0;
  }

  process.stdout.write(`Result: FAIL (${mismatchCount} mismatch${mismatchCount === 1 ? '' : 'es'})\n`);
  return 1;
}

process.exitCode = await main();

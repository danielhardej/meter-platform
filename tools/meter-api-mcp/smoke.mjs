import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, '../..');
const child = spawn('node', [
  'tools/meter-api-mcp/server.mjs',
  '--spec',
  'services/readings/openapi.yaml',
  '--read-only',
], { cwd: repositoryRoot, stdio: ['pipe', 'pipe', 'pipe'] });

const pending = new Map();
const output = createInterface({ input: child.stdout, crlfDelay: Infinity });
let nextId = 1;
let stderr = '';

child.stderr.setEncoding('utf8');
child.stderr.on('data', (chunk) => {
  stderr += chunk;
});

output.on('line', (line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }

  const handler = pending.get(message.id);
  if (handler) {
    pending.delete(message.id);
    handler(message);
  }
});

function request(method, params) {
  const id = nextId;
  nextId += 1;
  const response = new Promise((resolveResponse, reject) => {
    pending.set(id, resolveResponse);
    child.once('error', reject);
  });
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  return response;
}

async function runSmoke() {
  await request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'meter-api-smoke', version: '0.1.0' },
  });
  child.stdin.write(`${JSON.stringify({
    jsonrpc: '2.0',
    method: 'notifications/initialized',
  })}\n`);

  const listResponse = await request('tools/list', {});
  const tools = listResponse.result?.tools ?? [];
  const names = tools.map((tool) => tool.name);
  if (names.length !== 2 || !names.includes('get_meter') || !names.includes('list_meter_readings')) {
    throw new Error(`Unexpected tool list: ${names.join(', ')}`);
  }

  const callResponse = await request('tools/call', {
    name: 'list_meter_readings',
    arguments: { meterId: 'M-1001' },
  });
  if (callResponse.result?.isError === true) {
    throw new Error(callResponse.result.content?.[0]?.text ?? 'Tool call failed');
  }

  child.stdin.end();
  const [exitCode] = await once(child, 'exit');
  if (exitCode !== 0) {
    throw new Error(`MCP server exited with code ${exitCode}: ${stderr}`);
  }

  process.stdout.write('MCP smoke: 2 tools; list_meter_readings succeeded\n');
}

const timeout = setTimeout(() => {
  child.kill();
  process.stderr.write('MCP smoke timed out after 10 seconds\n');
  process.exitCode = 1;
}, 10_000);

try {
  await runSmoke();
} catch (error) {
  child.kill();
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
} finally {
  clearTimeout(timeout);
}

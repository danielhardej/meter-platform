import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { parse } from 'yaml';

function usage() {
  return 'Usage: node tools/meter-api-mcp/server.mjs --spec <path> [--read-only] [--base-url <url>] [--print-tools]';
}

function parseArguments(argv) {
  const options = { readOnly: false, printTools: false, spec: undefined, baseUrl: undefined };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--read-only') {
      options.readOnly = true;
    } else if (argument === '--print-tools') {
      options.printTools = true;
    } else if (argument === '--spec' || argument === '--base-url') {
      const value = argv[index + 1];
      if (!value) {
        throw new Error(`Missing value for ${argument}`);
      }
      if (argument === '--spec') {
        options.spec = value;
      } else {
        options.baseUrl = value;
      }
      index += 1;
    } else {
      throw new Error(`Unknown argument: ${argument}`);
    }
  }

  if (!options.spec) {
    throw new Error(usage());
  }
  return options;
}

function decodePointerPart(value) {
  return value.replaceAll('~1', '/').replaceAll('~0', '~');
}

function resolveReference(document, reference) {
  if (!reference.startsWith('#/')) {
    throw new Error(`Unsupported reference: ${reference}`);
  }

  return reference.slice(2).split('/').reduce((value, part) => value[decodePointerPart(part)], document);
}

function resolveNode(document, value, references = new Set()) {
  if (Array.isArray(value)) {
    return value.map((item) => resolveNode(document, item, references));
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (typeof value.$ref === 'string') {
    if (references.has(value.$ref)) {
      throw new Error(`Circular reference: ${value.$ref}`);
    }
    const nextReferences = new Set(references);
    nextReferences.add(value.$ref);
    const referenced = resolveNode(document, resolveReference(document, value.$ref), nextReferences);
    const siblings = Object.fromEntries(
      Object.entries(value).filter(([key]) => key !== '$ref').map(([key, item]) => [key, resolveNode(document, item, references)]),
    );
    return { ...referenced, ...siblings };
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, resolveNode(document, item, references)]),
  );
}

function toolName(operationId) {
  return operationId.replaceAll(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
}

function buildTools(document, readOnly) {
  const tools = [];

  for (const [path, pathItemValue] of Object.entries(document.paths ?? {})) {
    const pathItem = resolveNode(document, pathItemValue);
    for (const method of ['get', 'post', 'put', 'patch', 'delete', 'head', 'options']) {
      const operation = pathItem[method];
      if (!operation?.operationId || (readOnly && method !== 'get')) {
        continue;
      }

      const parameters = [...(pathItem.parameters ?? []), ...(operation.parameters ?? [])]
        .map((parameter) => resolveNode(document, parameter));
      const properties = {};
      const required = [];
      for (const parameter of parameters) {
        properties[parameter.name] = {
          ...resolveNode(document, parameter.schema ?? {}),
          ...(parameter.description ? { description: parameter.description } : {}),
        };
        if (parameter.required) {
          required.push(parameter.name);
        }
      }

      const requestBody = operation.requestBody ? resolveNode(document, operation.requestBody) : undefined;
      if (requestBody) {
        const content = requestBody.content?.['application/json'];
        if (content?.schema) {
          properties.body = resolveNode(document, content.schema);
          if (requestBody.required) {
            required.push('body');
          }
        }
      }

      const description = [operation.summary, operation.description].filter(Boolean).join(' ');
      tools.push({
        name: toolName(operation.operationId),
        description,
        method,
        path,
        pathParameters: parameters.filter((parameter) => parameter.in === 'path').map((parameter) => parameter.name),
        queryParameters: parameters.filter((parameter) => parameter.in === 'query').map((parameter) => parameter.name),
        requestBody: Boolean(requestBody),
        required,
        inputSchema: { type: 'object', properties, required },
        annotations: { readOnlyHint: method === 'get', openWorldHint: false },
      });
    }
  }

  return tools;
}

function protocolTool(tool) {
  return {
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
  };
}

function prettyBody(text) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

function createRequest(tool, baseUrl, argumentsValue) {
  let path = tool.path;
  for (const parameter of tool.pathParameters) {
    path = path.replace(`{${parameter}}`, encodeURIComponent(String(argumentsValue[parameter])));
  }

  const url = new URL(`${baseUrl.replace(/\/$/, '')}${path}`);
  for (const parameter of tool.queryParameters) {
    const value = argumentsValue[parameter];
    if (value !== undefined) {
      url.searchParams.set(parameter, String(value));
    }
  }

  const headers = {};
  const init = { method: tool.method.toUpperCase(), headers, signal: AbortSignal.timeout(10_000) };
  if (tool.requestBody) {
    headers['content-type'] = 'application/json';
    init.body = JSON.stringify(argumentsValue.body);
  }
  return { url, init };
}

async function callTool(tool, baseUrl, argumentsValue) {
  const { url, init } = createRequest(tool, baseUrl, argumentsValue);
  try {
    const response = await fetch(url, init);
    const text = prettyBody(await response.text());
    if (!response.ok) {
      return {
        isError: true,
        content: [{ type: 'text', text: `${response.status} ${response.statusText}\n${text}` }],
      };
    }
    return { content: [{ type: 'text', text }] };
  } catch {
    return {
      isError: true,
      content: [{
        type: 'text',
        text: `Readings service not reachable at ${url.toString()}. Start it with npm run dev:readings.`,
      }],
    };
  }
}

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function sendResult(id, result) {
  send({ jsonrpc: '2.0', id, result });
}

function sendError(id, code, message) {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const specPath = resolve(process.cwd(), options.spec);
  const document = parse(await readFile(specPath, 'utf8'));
  const tools = buildTools(document, options.readOnly);
  const baseUrl = options.baseUrl ?? document.servers?.[0]?.url;
  if (!baseUrl) {
    throw new Error('No base URL was provided and the OpenAPI spec has no server URL');
  }

  if (options.printTools) {
    for (const tool of tools) {
      process.stdout.write(`${tool.name} ${tool.method.toUpperCase()} ${tool.path} readOnly=${tool.annotations.readOnlyHint}\n`);
    }
    return;
  }

  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    let request;
    try {
      request = JSON.parse(line);
    } catch {
      sendError(null, -32700, 'Parse error');
      continue;
    }

    if (request.id === undefined) {
      continue;
    }

    if (request.method === 'initialize') {
      sendResult(request.id, {
        protocolVersion: request.params?.protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'meter-api', version: '0.1.0' },
      });
    } else if (request.method === 'ping') {
      sendResult(request.id, {});
    } else if (request.method === 'tools/list') {
      sendResult(request.id, { tools: tools.map(protocolTool) });
    } else if (request.method === 'tools/call') {
      const tool = tools.find((candidate) => candidate.name === request.params?.name);
      if (!tool) {
        sendError(request.id, -32602, 'Unknown tool');
        continue;
      }
      const argumentsValue = request.params?.arguments ?? {};
      const missing = tool.required.find((name) => argumentsValue[name] === undefined);
      if (missing) {
        sendError(request.id, -32602, `Missing required argument: ${missing}`);
        continue;
      }
      sendResult(request.id, await callTool(tool, baseUrl, argumentsValue));
    } else {
      sendError(request.id, -32601, 'Method not found');
    }
  }
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});

# Meter API MCP server

This directory contains a development and demo MCP server that generates tools from `services/readings/openapi.yaml`. It uses Node built-ins plus the `yaml` package and exposes one tool for each OpenAPI operation with an `operationId`.

Run it from the repository root:

```sh
node tools/meter-api-mcp/server.mjs --spec services/readings/openapi.yaml --read-only
```

Flags:

- `--spec <path>`: required OpenAPI document, resolved from the current working directory.
- `--read-only`: expose only GET operations.
- `--base-url <url>`: override the first OpenAPI server URL.
- `--print-tools`: print the generated tool names, methods, paths, and read-only status, then exit.

The server speaks newline-delimited JSON-RPC 2.0 over standard input and output. Keep standard output free of application logging when testing it as an MCP server.

This server is intended for development and demos. In production, Azure API Management would expose the managed API as a remote MCP server.

The exact enterprise allowlist command entry is:

```text
node tools/meter-api-mcp/server.mjs --spec services/readings/openapi.yaml --read-only
```

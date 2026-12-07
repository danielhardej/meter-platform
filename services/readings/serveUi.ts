import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';

export function registerBuiltUi(app: FastifyInstance, root: string): boolean {
  if (!existsSync(join(root, 'index.html'))) {
    return false;
  }

  /**
   * Conditional GET/HEAD /, /index.html, and each built asset's relative path.
  * Required/optional JSON fields: none. The helper adds no body or query
   * validation. Routes exist only when root/index.html exists; no wildcard.
  * Normal success: 200 with file contents and inferred content type; HEAD
  * omits the body. Conditional/range responses follow the static plugin's
  * HTTP semantics. There is no helper-specific validation error body.
   * Unregistered paths use the app's 404 application/problem+json response:
   * { type: "https://meter.example/problems/request-rejected",
   *   title: "Request rejected", status: 404, detail: "Route not found" }.
   */
  void app.register(fastifyStatic, {
    root,
    wildcard: false,
    index: ['index.html'],
  });
  return true;
}
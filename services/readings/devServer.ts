import { buildMeterApp } from './meterApp.js';

const port = Number.parseInt(process.env.PORT ?? '4010', 10);
const app = buildMeterApp();

await app.listen({ host: '0.0.0.0', port });
console.log(`readings dev server on http://localhost:${port}`);

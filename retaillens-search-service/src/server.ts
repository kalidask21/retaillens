import { buildApp } from './app.js';
const app = await buildApp({ logger: true });
try {
  await app.listen({
    port: Number(process.env.PORT || 8080),
    host: process.env.HOST || '127.0.0.1',
  });
} catch {
  app.log.error('Could not start server');
  process.exit(1);
}
for (const signal of ['SIGTERM', 'SIGINT'] as const)
  process.on(signal, () => {
    void app.close();
  });

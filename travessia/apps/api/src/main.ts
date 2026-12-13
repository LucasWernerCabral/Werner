import { loadEnv } from './env';
import { buildServer } from './server';

const env = loadEnv();
const { server, db } = buildServer(env);

server.listen(env.PORT, () => {
  console.log(JSON.stringify({ level: 'info', msg: `API da Travessia em http://localhost:${env.PORT}`, demoAuth: env.ALLOW_DEMO_AUTH }));
});

const shutdown = () => {
  server.close(() => void db.close().finally(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

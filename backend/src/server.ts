import { createApp } from './app';
import { disconnectDatabase } from './config/database';
import { getEnv } from './config/env';

async function startServer(): Promise<void> {
  const env = getEnv();
  const app = createApp({ corsOrigin: env.CORS_ORIGIN });

  const server = app.listen(env.PORT, () => {
    console.log(
      `FlowProof backend listening on port ${env.PORT} (${env.NODE_ENV})`,
    );
  });

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`Received ${signal}, shutting down FlowProof backend...`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void startServer();

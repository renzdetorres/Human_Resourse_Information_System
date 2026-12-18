import app from './app';
import { env } from './config/environment';
import { logger } from './utils';

const server = app.listen(env.PORT, () => {
  logger.info(`HRIS Employee Core Backend running on port ${env.PORT}`, {
    env: env.NODE_ENV,
    apiPrefix: env.API_PREFIX,
  });
});

function shutdown(signal: string): void {
  logger.info(`Received ${signal}. Shutting down gracefully...`);
  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

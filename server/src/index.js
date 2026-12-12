const app = require('./app');
const env = require('./config/env');
const prisma = require('./config/prisma');
const logger = require('./config/logger');
const { startScheduler } = require('./jobs/scheduler');

const server = app.listen(env.port, () => {
  logger.info(`VELORA API server listening on port ${env.port} (${env.nodeEnv})`);
  if (env.enableCronJobs) {
    startScheduler();
  }
});

async function shutdown(signal) {
  logger.info(`Received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

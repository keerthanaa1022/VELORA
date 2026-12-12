const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5433/velora_test?schema=public';
process.env.ENABLE_CRON_JOBS = 'false';
process.env.SEED_DEMO_DATA = 'true';

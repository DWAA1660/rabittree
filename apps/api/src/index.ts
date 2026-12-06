import { config } from './config.js';
import { createDatabase } from './db.js';
import { createApp } from './app.js';

const db = createDatabase(config.databasePath);
const app = createApp(db);

app.listen(config.port, '0.0.0.0', () => {
  console.log(`🐇 RabbitTree server listening on http://0.0.0.0:${config.port}`);
  console.log(`   Database: ${config.databasePath}`);
  console.log(`   Environment: ${config.nodeEnv}`);
});

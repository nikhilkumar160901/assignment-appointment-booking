import { createApp, buildServices } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './db/connection.js';
import { seedMentors } from './db/seedData.js';
import { silentNotifier } from './services/notifier.js';

const config = loadConfig();
const db = openDatabase(config.databasePath);

// First run: seed mentors automatically so `npm run dev` works out of the box.
const { mentorRepo } = buildServices({ db, config, notifier: silentNotifier });
if (mentorRepo.count() === 0) console.log(`[seed] Seeded ${seedMentors(mentorRepo)} mentors.`);

const server = createApp({ db, config }).listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port} (db: ${config.databasePath})`);
});

const shutdown = () => {
  server.close(() => {
    db.close();
    process.exit(0);
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

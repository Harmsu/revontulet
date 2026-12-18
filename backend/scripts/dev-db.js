// Paikallinen kehityskanta ilman UpCloudia: pysyvä embedded-postgres kansiossa .dev-pg (portti 54342).
// Käyttö: node scripts/dev-db.js  (jää käyntiin, Ctrl+C sammuttaa)
// .env: DATABASE_URL=postgresql://postgres:dev@localhost:54342/revontulet_dev, PGSSL=false
import fs from 'node:fs';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

const dir = path.resolve('.dev-pg');
const fresh = !fs.existsSync(dir);
const pg = new EmbeddedPostgres({
  databaseDir: dir, user: 'postgres', password: 'dev', port: 54342, persistent: true,
  onLog: () => {}, initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'io_method=sync'],
});
if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase('revontulet_dev');
console.log('Kehityskanta käynnissä: postgresql://postgres:dev@localhost:54342/revontulet_dev');
const stop = async () => { await pg.stop(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);

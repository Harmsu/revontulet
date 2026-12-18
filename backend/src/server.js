import 'dotenv/config';
import app from './app.js';

for (const key of ['DATABASE_URL', 'JWT_SECRET', 'APP_USERNAME', 'APP_PASSWORD_HASH']) {
  if (!process.env[key]) {
    console.error(`Puuttuva ympäristömuuttuja: ${key}`);
    process.exit(1);
  }
}
if (process.env.SOURCE_FIXTURE_DIR) console.warn('Datalähteet: tallennetut fixtuurit (SOURCE_FIXTURE_DIR), ei oikeaa NOAA/FMI-dataa');

const port = process.env.PORT || 3001;
app.listen(port, () => console.log(`Harmsun Revontulet backend kuuntelee portissa ${port}`));

// Express-sovellus ilman käynnistystä: server.js kuuntelee porttia, testit käyttävät suoraan.
import express from 'express';
import 'express-async-errors'; // Express 4: async-reittien virheet päätyvät virhekäsittelijään
import cors from 'cors';
import helmet from 'helmet';
import { authRouter, requireAuth } from './auth.js';
import { spaceRouter } from './routes/space.js';
import { locationsRouter } from './routes/locations.js';
import { settingsRouter } from './routes/settings.js';
import { sightingsRouter } from './routes/sightings.js';
import { backupRouter } from './routes/backup.js';
import { pool } from './db.js';
import { HttpError } from './validate.js';

const app = express();
app.set('trust proxy', 1); // Render on proxyn takana
app.use(helmet());
app.use(cors({
  origin: (process.env.CORS_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean),
  exposedHeaders: ['Content-Disposition'],
}));
// Varmuuskopion palautus voi olla isompi kuin muut pyynnöt
app.use('/api/backup/restore', express.json({ limit: '20mb' }));
app.use(express.json({ limit: '1mb' }));

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});

app.use('/api/auth', authRouter);
app.use('/api/locations', requireAuth, locationsRouter);
app.use('/api/settings', requireAuth, settingsRouter);
app.use('/api/sightings', requireAuth, sightingsRouter);
app.use('/api/backup', requireAuth, backupRouter);
app.use('/api', requireAuth, spaceRouter);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Ei löytynyt' }));

app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.extra });
  // express.json: rikkinäinen tai liian suuri pyyntö on asiakkaan virhe, ei palvelinvirhe
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Virheellinen pyyntö' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Pyyntö on liian suuri' });
  // Tietokannan rajoitteet, joita reitit eivät tarkistaneet itse
  if (err.code === '23514' || err.code === '22003' || err.code === '22007' || err.code === '22008') {
    return res.status(400).json({ error: 'Virheellinen arvo' });
  }
  console.error(err);
  if (res.headersSent) return res.destroy();
  res.status(500).json({ error: 'Palvelinvirhe' });
});

export default app;

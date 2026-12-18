-- Harmsun Revontulet: sijainnit, asetukset ja havaintopäiväkirja.
-- Kaikki ajat UTC:nä (TIMESTAMPTZ), käyttöliittymä näyttää Europe/Helsinki-ajassa.

CREATE TABLE locations (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  lat NUMERIC(8,5) NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lon NUMERIC(8,5) NOT NULL CHECK (lon BETWEEN -180 AND 180),
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Täsmälleen yksi aktiivinen sijainti (vähintään yksi varmistetaan reiteissä)
CREATE UNIQUE INDEX locations_one_active ON locations (is_active) WHERE is_active;

INSERT INTO locations (name, lat, lon, is_active) VALUES ('Oulu', 65.01236, 25.46816, true);

CREATE TABLE settings (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  bz_threshold NUMERIC(4,1) NOT NULL DEFAULT -7.0,
  speed_threshold INT NOT NULL DEFAULT 500,
  sustained_minutes INT NOT NULL DEFAULT 15,
  baseline_hours INT NOT NULL DEFAULT 6,
  dx_warn NUMERIC(5,1) NOT NULL DEFAULT -120,
  dx_alert NUMERIC(5,1) NOT NULL DEFAULT -300,
  cloud_max_pct INT NOT NULL DEFAULT 30,
  sun_max_elevation NUMERIC(4,1) NOT NULL DEFAULT -12,
  aperture_g NUMERIC(5,2) NOT NULL DEFAULT 3.0,
  click_rate_cap_hz INT NOT NULL DEFAULT 30,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO settings (id) VALUES (1);

CREATE TABLE sightings (
  id SERIAL PRIMARY KEY,
  observed_at TIMESTAMPTZ NOT NULL,
  location_id INT NULL REFERENCES locations ON DELETE SET NULL,
  location_name TEXT NOT NULL,
  lat NUMERIC(8,5) NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lon NUMERIC(8,5) NOT NULL CHECK (lon BETWEEN -180 AND 180),
  seen BOOLEAN NOT NULL,
  intensity SMALLINT NULL CHECK (intensity BETWEEN 1 AND 5),
  sky TEXT NULL CHECK (sky IN ('selkea', 'puolipilvinen', 'pilvinen')),
  notes TEXT NULL,
  space_snapshot JSONB NULL,
  cloud_forecast_pct NUMERIC(5,1) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (seen OR intensity IS NULL)
);
CREATE INDEX sightings_observed_idx ON sightings (observed_at DESC);

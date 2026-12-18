// NOAA OVATION -revontulisoikio kartalla. Sovellus ei ennusta itse: näytetään NOAA:n mallin tuote.
import { MapContainer, TileLayer, Rectangle, CircleMarker, Tooltip, useMap } from 'react-leaflet';
import { useEffect } from 'react';
import 'leaflet/dist/leaflet.css';
import { api } from '../api.js';
import { usePolling } from '../hooks.js';
import { time, date } from '../format.js';
import LocationSwitcher from '../components/LocationSwitcher.jsx';

// Arvo (todennäköisyys %) -> väri vihreä -> keltainen -> punainen
function color(v) {
  const t = Math.max(0, Math.min(1, (v - 5) / 45));
  const lerp = (a, b, k) => Math.round(a + (b - a) * k);
  const [r, g, b] = t < 0.5
    ? [lerp(61, 255, t * 2), lerp(220, 209, t * 2), lerp(151, 102, t * 2)]
    : [255, lerp(209, 107, (t - 0.5) * 2), lerp(102, 107, (t - 0.5) * 2)];
  return `rgb(${r},${g},${b})`;
}

function Recenter({ lat, lon }) {
  const map = useMap();
  useEffect(() => { map.setView([lat, lon], map.getZoom()); }, [map, lat, lon]);
  return null;
}

export default function MapView({ locations, onActivate, locVersion }) {
  const oval = usePolling(api.oval, 5 * 60 * 1000, { key: `oval${locVersion}` });
  const d = oval.data;
  const loc = d?.location ?? locations.find(l => l.is_active);
  return (
    <div className="container">
      <div className="topbar">
        <h1>Kartta</h1>
        <LocationSwitcher locations={locations} onActivate={onActivate} />
      </div>
      <section className="card">
        <h2>NOAA OVATION -malli</h2>
        <p className="small muted" style={{ margin: 0 }}>
          NOAA:n malli revontulten sijainnista ja voimakkuudesta noin 30–90 minuutin päähän.
          {d && <> Ennusteaika {date(d.forecast_time)} klo {time(d.forecast_time)} (havainto klo {time(d.observation_time)}).</>}
          {d?.stale && <span className="stale-note"> ⚠ Päivitys epäonnistui, näytetään edellinen.</span>}
        </p>
      </section>
      {oval.error && <p className="error" role="alert">{oval.error}</p>}
      {loc && (
        <div className="map-wrap">
          <MapContainer center={[loc.lat, loc.lon]} zoom={4} preferCanvas scrollWheelZoom attributionControl>
            <TileLayer
              className="dark-tiles"
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> -tekijät'
              maxZoom={10}
            />
            <Recenter lat={loc.lat} lon={loc.lon} />
            {d?.points.map(([lat, lon, v]) => (
              <Rectangle key={`${lat},${lon}`} bounds={[[lat - 0.5, lon - 0.5], [lat + 0.5, lon + 0.5]]}
                pathOptions={{ stroke: false, fillColor: color(v), fillOpacity: 0.25 + Math.min(0.4, v / 100) }} />
            ))}
            <CircleMarker center={[loc.lat, loc.lon]} radius={8}
              pathOptions={{ color: '#E8ECFF', weight: 3, fillColor: '#A58BFF', fillOpacity: 1 }}>
              <Tooltip permanent direction="right" offset={[10, 0]}>{loc.name}</Tooltip>
            </CircleMarker>
          </MapContainer>
        </div>
      )}
      <div className="legend" aria-label="Selite">
        <span>Heikko (5 %)</span><span className="scale" aria-hidden="true" /><span>Voimakas (50 %+)</span>
      </div>
      <p className="tiny muted">Malli: NOAA SWPC OVATION. Taustakartta: OpenStreetMap.</p>
    </div>
  );
}

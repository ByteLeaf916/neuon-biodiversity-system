import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L, { type LatLngExpression } from 'leaflet';


// Fix for missing default markers in React/Vite
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

const DefaultIcon = L.icon({
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});
L.Marker.prototype.options.icon = DefaultIcon;

// Type definition for your Express API data
export interface Observation {
  id: number;
  species_name: string;
  class_name: string;
  lat: number;
  lng: number;
  status: string;
}

interface ParkMapProps {
  data: Observation[];
}

function FitObservationBounds({ data }: ParkMapProps) {
  const map = useMap();
  useEffect(() => {
    if (data.length > 0) map.fitBounds(data.map(item => [item.lat, item.lng]), { padding: [30, 30], maxZoom: 16 });
  }, [data, map]);
  return null;
}

export default function ParkMap({ data }: ParkMapProps) {
  // Center map on Niah National Park
  const position: LatLngExpression = [3.8200, 113.7667];
  const cartoApiKey = import.meta.env.VITE_CARTO_API_KEY?.trim() || '';
  const tileUrl = `https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png${cartoApiKey ? `?key=${encodeURIComponent(cartoApiKey)}` : ''}`;

  return (
    <div className="h-96 w-full rounded-lg overflow-hidden shadow z-0 relative">
      <MapContainer center={position} zoom={14} style={{ height: '100%', width: '100%' }}>
        <TileLayer 
          attribution='&copy; OpenStreetMap contributors &copy; CARTO'
          url={tileUrl}
        />
        <FitObservationBounds data={data} />
        {data.map((item) => (
          <Marker key={item.id} position={[item.lat, item.lng]}>
            <Popup>
              <strong>{item.species_name}</strong><br />
              Class: {item.class_name}<br />
              Status: <span className="text-red-500 font-semibold">{item.status}</span>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
      {!cartoApiKey && (
        <p role="status" className="absolute left-3 right-3 top-3 z-[1000] rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 shadow">
          CARTO basemap key required. Set VITE_CARTO_API_KEY in the project root .env file and restart the web container.
        </p>
      )}
    </div>
  );
}

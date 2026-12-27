import L from 'leaflet';

// mapa base sin API key: gris claro de Esri, con los nombres en una capa aparte por encima de los poligonos
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/';

// rectangulo que contiene a Chile continental y su centro
export const VISTA_CHILE = [[-56, -76], [-17.5, -66]];
export const CENTRO_SANTIAGO = [-33.45, -70.65];

// se crea un mapa de Leaflet con el mapa base y las etiquetas
export function crearMapa(elemento, opciones = {}) {
  const mapa = L.map(elemento, { zoomSnap: 0.5, maxZoom: 17, ...opciones });
  L.tileLayer(`${ESRI}World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`, {
    attribution: 'Mapa base &copy; Esri · Límites: BCN', maxNativeZoom: 16, maxZoom: 17,
  }).addTo(mapa);
  mapa.createPane('etiquetas').style.zIndex = 450;
  mapa.getPane('etiquetas').style.pointerEvents = 'none';
  L.tileLayer(`${ESRI}World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, {
    pane: 'etiquetas', maxNativeZoom: 16, maxZoom: 17,
  }).addTo(mapa);
  // Leaflet solo escucha el tamano de la ventana: si cambia el del contenedor, se recalcula
  const observador = new ResizeObserver(() => mapa.invalidateSize());
  observador.observe(elemento);
  mapa.on('unload', () => observador.disconnect());
  return mapa;
}

// icono hecho con HTML (asi no se usan las imagenes por defecto de Leaflet, que Vite no encuentra)
export function icono(html, tamano) {
  return L.divIcon({ className: '', iconSize: [tamano, tamano], html });
}

// icono de una sede (cruz verde)
export const iconoSede = (seleccionada = false) => icono(`<div class="sede-ico${seleccionada ? ' sel' : ''}">✚</div>`, 26);

// GeoJSON guarda [longitud, latitud] y Leaflet usa [latitud, longitud]
export const aLatLng = punto => [punto.coordinates[1], punto.coordinates[0]];
export const aPunto = ({ lat, lng }) => ({ type: 'Point', coordinates: [Number(lng.toFixed(6)), Number(lat.toFixed(6))] });

// se escapa un texto antes de ponerlo en el HTML de un tooltip
export const esc = texto => String(texto ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// distancia en metros entre dos puntos (formula de haversine)
export function distanciaM(lat1, lng1, lat2, lng2) {
  const r = Math.PI / 180;
  const h = Math.sin((lat2 - lat1) * r / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lng2 - lng1) * r / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

// distancia legible: 850 m o 2,4 km
export const textoDistancia = m => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString('es-CL', { maximumFractionDigits: 1 })} km`);

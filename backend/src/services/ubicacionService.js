import * as repository from '../repositories/ubicacionRepository.js';
import { httpError, requerirTexto } from '../utils/validar.js';

// servicio publico de OpenStreetMap que convierte una direccion en coordenadas
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
// sus reglas de uso piden maximo una consulta por segundo y un User-Agent que identifique a la aplicacion
const ESPERA_MS = 1100;
let proximoTurno = 0;

// se espera el turno para no pasar de una consulta por segundo (si la fila es muy larga se rechaza)
async function esperarTurno() {
  const ahora = Date.now();
  const espera = Math.max(0, proximoTurno - ahora);
  if (espera > 10000) throw httpError(503, 'Hay muchas búsquedas de direcciones en curso, intenta en unos segundos.');
  proximoTurno = Math.max(ahora, proximoTurno) + ESPERA_MS;
  await new Promise(resolve => setTimeout(resolve, espera));
}

// se busca una direccion en Chile y se devuelven hasta 5 resultados como GeoJSON (el usuario confirma el punto en el mapa)
export async function geocodificar(query) {
  const direccion = requerirTexto(query.direccion, 'la dirección');
  if (direccion.length > 200) throw httpError(400, 'La dirección es demasiado larga.');
  await esperarTurno();

  const url = `${NOMINATIM_URL}?${new URLSearchParams({ q: direccion, format: 'jsonv2', countrycodes: 'cl', limit: '5' })}`;
  let resultados;
  try {
    const respuesta = await fetch(url, {
      headers: { 'User-Agent': 'RedVeterinaria-Lab2/1.0', 'Accept-Language': 'es' },
      signal: AbortSignal.timeout(8000),
    });
    if (!respuesta.ok) throw new Error(`Nominatim respondió ${respuesta.status}`);
    resultados = await respuesta.json();
  } catch (error) {
    console.error('[GEOCODIFICAR]', error.message);
    throw httpError(502, 'No se pudo consultar el servicio de mapas. Marca el punto directamente en el mapa.');
  }

  return {
    type: 'FeatureCollection',
    features: resultados.map(r => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [Number(r.lon), Number(r.lat)] },
      properties: { direccion: r.display_name },
    })),
  };
}

// los poligonos no cambian mientras corre el sistema, asi que se leen una vez y se guardan en memoria
let territorio = null;

// se piden las regiones, provincias y comunas como GeoJSON
export async function getTerritorio() {
  territorio ??= await repository.findTerritorio();
  return territorio;
}

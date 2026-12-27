import * as service from '../services/ubicacionService.js';

// se responden las coordenadas de una direccion (GeoJSON)
export async function getGeocodificar(req, res) {
  res.json(await service.geocodificar(req.query));
}

// se responden las regiones, provincias y comunas (GeoJSON)
export async function getTerritorio(req, res) {
  res.json(await service.getTerritorio());
}

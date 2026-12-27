import * as service from '../services/vigilanciaService.js';

// se responden los casos de la vista de vigilancia (GeoJSON)
export async function getCasos(req, res) {
  res.json(await service.getCasos());
}

// se responden los casos por comuna (GeoJSON)
export async function getCasosPorComuna(req, res) {
  res.json(await service.getCasosPorComuna(req.query));
}

// se refresca la vista de vigilancia
export async function postRefrescar(req, res) {
  res.json(await service.refrescarVigilancia());
}

// se responde el detalle de un tutor para el panel del mapa
export async function getTutor(req, res) {
  res.json(await service.getTutorVigilancia(req.params.id));
}

// se responden los focos de brote y los tutores a notificar
export async function getAlertaBrote(req, res) {
  res.json(await service.getAlertaBrote());
}

// se responden las alertas del tutor que inicio sesion
export async function getMisAlertas(req, res) {
  res.json(await service.getMisAlertas(req.user));
}

// se responde la configuracion de la alerta de brote
export async function getConfiguracion(req, res) {
  res.json(await service.getConfiguracion());
}

// se cambia la configuracion de la alerta de brote
export async function putConfiguracion(req, res) {
  res.json(await service.updateConfiguracion(req.body));
}

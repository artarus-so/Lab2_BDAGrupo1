import * as repository from '../repositories/vigilanciaRepository.js';
import { encontradoOrThrow, httpError, requerirFecha, requerirId, requerirIds } from '../utils/validar.js';

// se piden todos los casos de la vista de vigilancia (el mapa los filtra por fecha y enfermedad sin volver a pedir)
export function getCasos() {
  return repository.findCasos();
}

// se piden los casos por comuna entre ?desde y ?hasta, de las ?enfermedades=1,2 (sin ese parametro, todas)
export function getCasosPorComuna(query) {
  const desde = requerirFecha(query.desde, 'la fecha desde');
  const hasta = requerirFecha(query.hasta, 'la fecha hasta');
  const enfermedades = query.enfermedades ? requerirIds(String(query.enfermedades).split(','), 'Las enfermedades') : null;
  return repository.findCasosPorComuna(desde, hasta, enfermedades);
}

// se refresca la vista de vigilancia
export async function refrescarVigilancia() {
  const { actualizada } = await repository.refrescarVigilancia();
  return { mensaje: 'Vista de vigilancia actualizada.', actualizada };
}

// se pide el detalle de un tutor para el panel del mapa (404 si no existe)
export async function getTutorVigilancia(id) {
  const tutor = await repository.findTutorVigilancia(requerirId(id, 'Id de tutor'));
  return encontradoOrThrow(tutor, 'Tutor no encontrado.');
}

// se piden los focos de brote activos y los tutores a notificar, con la configuracion usada
export async function getAlertaBrote() {
  const [configuracion, focos, tutores] = await Promise.all([
    repository.findConfiguracion(),
    repository.findFocosBrote(),
    repository.findTutoresAlerta(null),
  ]);
  return { configuracion, focos, tutores };
}

// se piden las alertas del tutor que inicio sesion (se muestran cada vez que entra, mientras se cumplan)
export function getMisAlertas(user) {
  return repository.findTutoresAlerta(user.id_tutor);
}

// se pide la configuracion de la alerta de brote
export function getConfiguracion() {
  return repository.findConfiguracion();
}

// se valida y se cambia la configuracion de la alerta de brote (solo el admin)
export function updateConfiguracion(body) {
  const radio = enRango(body.brote_radio_m, 'El radio', 100, 50000);
  const dias = enRango(body.brote_dias, 'Los días', 1, 365);
  const casos = enRango(body.brote_casos, 'La cantidad de casos', 1, 1000);
  return repository.updateConfiguracion(radio, dias, casos);
}

// se valida un entero entre un minimo y un maximo
function enRango(valor, nombre, minimo, maximo) {
  const numero = requerirId(valor, nombre);
  if (numero < minimo || numero > maximo) throw httpError(400, `${nombre} debe estar entre ${minimo} y ${maximo}.`);
  return numero;
}

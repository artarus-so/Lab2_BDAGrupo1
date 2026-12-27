import * as repository from '../repositories/clinicaRepository.js';
import {
  encontradoOrThrow, httpError, opcionalId, paginacion, requerirFecha, requerirId, requerirTexto, requerirTipoAtencion,
} from '../utils/validar.js';

// se piden las citas: el tutor las de sus mascotas, el veterinario las suyas y el admin todas
export function getCitas(query, user) {
  return repository.findAllCitas(tutorDe(user), veterinarioDe(user), paginacion(query));
}

// se busca una cita; si no es del usuario da 404, asi tambien sirve para revisar permisos
export async function getCitaById(id, user) {
  const cita = await repository.findCitaById(requerirId(id, 'Id de cita'), tutorDe(user), veterinarioDe(user));
  return encontradoOrThrow(cita, 'Cita no encontrada.');
}

// se valida y se agenda una cita (con su ficha abierta)
export async function createCita(body, user) {
  const idMascota = requerirId(body.id_mascota, 'Id de mascota');
  const { idSede, idVeterinario, tipoAtencion, fechaHora } = validarDatosCita(body);
  await validarVeterinarioEnSede(idVeterinario, idSede);
  await validarHoraLibre(idVeterinario, fechaHora, tipoAtencion, null);
  await validarMascotaLibre(idMascota, fechaHora, tipoAtencion, null, tutorDe(user));
  const cita = await repository.insertCita(idMascota, idSede, idVeterinario, tipoAtencion, fechaHora, tutorDe(user));
  return encontradoOrThrow(cita, 'Mascota no encontrada.');
}

// se valida y se reprograma una cita
export async function updateCita(id, body, user) {
  const cita = await getCitaById(id, user);
  const { idSede, idVeterinario, tipoAtencion, fechaHora } = validarDatosCita(body);
  await validarVeterinarioEnSede(idVeterinario, idSede);
  await validarHoraLibre(idVeterinario, fechaHora, tipoAtencion, cita.id);
  await validarMascotaLibre(cita.id_mascota, fechaHora, tipoAtencion, cita.id, tutorDe(user));
  const actualizada = await repository.updateCita(cita.id, idSede, idVeterinario, tipoAtencion, fechaHora);
  return encontradoOrThrow(actualizada, 'La cita ya no está programada.');
}

// se cancela una cita programada
export async function cancelarCita(id, user) {
  const cita = await getCitaById(id, user);
  const cancelada = await repository.cancelarCita(cita.id);
  return encontradoOrThrow(cancelada, 'La cita ya no está programada.');
}

// se borra una cita (404 si no existe)
export async function deleteCita(id) {
  encontradoOrThrow(await repository.deleteCita(requerirId(id, 'Id de cita')), 'Cita no encontrada.');
}

// se piden las horas libres de un veterinario en una fecha para un tipo de atencion (?tipo, por defecto Sede)
// ?excluir = cita que se esta reprogramando (su propia hora cuenta como libre)
export function getBloquesDisponibles(idVeterinario, query) {
  const id = requerirId(idVeterinario, 'Id de veterinario');
  const tipo = requerirTipoAtencion(query.tipo ?? 'Sede');
  return repository.findBloquesDisponibles(id, requerirFecha(query.fecha), tipo, opcionalId(query.excluir, 'Id de cita'), paginacion(query));
}

// se piden las fichas (el tutor solo las de sus mascotas)
export function getFichas(query, user) {
  return repository.findAllFichas(tutorDe(user), paginacion(query));
}

// se busca una ficha (404 si no existe o no es del tutor)
export async function getFichaById(id, user) {
  const ficha = await repository.findFichaById(requerirId(id, 'Id de ficha'), tutorDe(user));
  return encontradoOrThrow(ficha, 'Ficha no encontrada.');
}

// se corrige el diagnostico de una ficha cerrada (el trigger 2 lo audita)
export async function updateFicha(id, body, user) {
  const diagnostico = requerirTexto(body.diagnostico, 'el diagnóstico');
  const tratamiento = requerirTexto(body.tratamiento, 'el tratamiento');
  const ficha = await repository.updateFichaCerrada(requerirId(id, 'Id de ficha'), diagnostico, tratamiento, user.id, veterinarioDe(user), validarEnfermedad(body));
  return encontradoOrThrow(ficha, 'Ficha no encontrada o todavía abierta (las fichas abiertas se cierran registrando la atención).');
}

// se valida y se registra una atencion con el procedimiento 1
export async function registrarAtencion(body, user) {
  const { id: idCita } = await getCitaById(body.id_cita, user);
  const diagnostico = requerirTexto(body.diagnostico, 'el diagnóstico');
  const tratamiento = requerirTexto(body.tratamiento, 'el tratamiento');
  const medicamentos = Array.isArray(body.medicamentos) ? body.medicamentos.map(id => requerirId(id, 'Id de medicamento')) : [];
  const cantidades = Array.isArray(body.cantidades) ? body.cantidades.map(cantidad => requerirId(cantidad, 'La cantidad')) : [];
  const idVacuna = opcionalId(body.id_vacuna, 'Id de plan de vacunación');

  await repository.registrarAtencion(idCita, diagnostico, tratamiento, user.id, medicamentos, cantidades, idVacuna, validarEnfermedad(body));
  return { mensaje: 'Atención registrada: ficha cerrada, recetas creadas e inventario descontado.' };
}

// se calcula y se devuelve (GeoJSON) la ruta de visitas a domicilio de un veterinario en una fecha (procedimiento 3)
// el veterinario solo puede pedir la suya
export async function calcularRuta(idVeterinario, body, user) {
  const id = requerirId(idVeterinario, 'Id de veterinario');
  if (user.rol === 'Veterinario' && user.id_veterinario !== id) throw httpError(403, 'Solo puedes ver tu propia ruta.');
  const fecha = requerirFecha(body.fecha);
  await repository.calcularRuta(id, fecha);
  return repository.findRuta(id, fecha);
}

// se piden las recetas (el tutor solo las de sus mascotas)
export function getRecetas(query, user) {
  return repository.findAllRecetas(tutorDe(user), paginacion(query));
}

// se busca una receta (404 si no existe o no es del tutor)
export async function getRecetaById(id, user) {
  const receta = await repository.findRecetaById(requerirId(id, 'Id de receta'), tutorDe(user));
  return encontradoOrThrow(receta, 'Receta no encontrada.');
}

// se piden los cambios auditados
export function getAuditorias(query) {
  return repository.findAllAuditoria(paginacion(query));
}

// se busca un cambio auditado (404 si no existe)
export async function getAuditoriaById(id) {
  const registro = await repository.findAuditoriaById(requerirId(id, 'Id de auditoría'));
  return encontradoOrThrow(registro, 'Registro de auditoría no encontrado.');
}

// se piden las estadisticas de la vista materializada, filtradas por ?id_sede y ?id_especie si vienen
export function getEstadisticas(query) {
  const idSede = opcionalId(query.id_sede, 'Id de sede');
  const idEspecie = opcionalId(query.id_especie, 'Id de especie');
  return repository.findEstadisticas(idSede, idEspecie, paginacion(query));
}

// se refresca la vista materializada
export async function refrescarEstadisticas() {
  await repository.refrescarEstadisticas();
  return { mensaje: 'Estadísticas actualizadas.' };
}

// el tutor solo ve lo suyo (null = sin filtro)
function tutorDe(user) {
  return user.rol === 'Tutor' ? user.id_tutor : null;
}

// el veterinario solo trabaja sobre sus citas (null = sin filtro)
function veterinarioDe(user) {
  return user.rol === 'Veterinario' ? user.id_veterinario : null;
}

// enfermedad contagiosa del diagnostico: id del catalogo, texto de una no listada, o ninguna
function validarEnfermedad(body) {
  const idEnfermedad = opcionalId(body.id_enfermedad, 'Id de enfermedad');
  const otra = typeof body.enfermedad_otra === 'string' && body.enfermedad_otra.trim() ? body.enfermedad_otra.trim() : null;
  if (idEnfermedad && otra) throw httpError(400, 'Elige una enfermedad del catálogo o escribe otra, no las dos.');
  if (otra && otra.length > 100) throw httpError(400, 'El nombre de la enfermedad es demasiado largo.');
  return { idEnfermedad, otra };
}

// se revisa que el veterinario trabaje en la sede elegida
async function validarVeterinarioEnSede(idVeterinario, idSede) {
  if (!(await repository.veterinarioEstaEnSede(idVeterinario, idSede))) {
    throw httpError(400, 'El veterinario elegido no atiende en esa sede.');
  }
}

// se revisa que la hora este entre las horas libres del veterinario (al reprogramar no cuenta la misma cita)
async function validarHoraLibre(idVeterinario, fechaHora, tipoAtencion, idCitaActual) {
  const [, hora, minutos] = fechaHora.match(/[T ](\d{2}):(\d{2})/);
  const ultima = tipoAtencion === 'Domicilio' ? 16 : 17;
  if (minutos !== '00' || Number(hora) < 9 || Number(hora) > ultima) {
    throw httpError(400, tipoAtencion === 'Domicilio'
      ? 'Las visitas a domicilio se agendan a una hora en punto entre las 09:00 y las 16:00 (ocupan también la hora siguiente por el traslado).'
      : 'Las citas se agendan a una hora en punto entre las 09:00 y las 17:00.');
  }
  const { pasada, libre } = await repository.revisarHora(idVeterinario, fechaHora, tipoAtencion, idCitaActual);
  if (pasada) throw httpError(400, 'Esa hora ya pasó. Elige una hora futura.');
  if (!libre) {
    throw httpError(409, 'El veterinario no está libre a esa hora: tiene otra cita, o una visita a domicilio con su traslado. Elige una de sus horas libres.');
  }
}

// se revisa que la mascota no tenga otra cita que se cruce con esa hora
async function validarMascotaLibre(idMascota, fechaHora, tipoAtencion, idCitaActual, idTutor) {
  const otra = await repository.findCitaMascotaEnHora(idMascota, fechaHora, tipoAtencion, idCitaActual, idTutor);
  if (otra) throw httpError(409, `Esta mascota ya tiene una cita a las ${otra.hora} con ${otra.veterinario} que se cruza con esa hora.`);
}

// se validan los datos que se piden al agendar y al reprogramar
function validarDatosCita(body) {
  return {
    idSede: requerirId(body.id_sede, 'Id de sede'),
    idVeterinario: requerirId(body.id_veterinario, 'Id de veterinario'),
    tipoAtencion: requerirTipoAtencion(body.tipo_atencion),
    fechaHora: requerirFechaHora(body.fecha_hora),
  };
}

// se valida una fecha y hora AAAA-MM-DD HH:MM (o con T, como la manda un input datetime-local)
function requerirFechaHora(valor) {
  const fechaHora = requerirTexto(valor, 'la fecha y hora');
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(fechaHora)) {
    throw httpError(400, 'La fecha y hora debe tener el formato AAAA-MM-DD HH:MM.');
  }
  return fechaHora;
}

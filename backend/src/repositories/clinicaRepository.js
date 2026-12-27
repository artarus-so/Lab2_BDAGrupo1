import { pool } from '../config/db.js';

// se buscan las citas; idTutor e idVeterinario = null no filtran
export async function findAllCitas(idTutor, idVeterinario, pagina) {
  const { rows } = await pool.query(
    `SELECT c.id_cita AS id, c.id_mascota, m.nombre_mascota AS mascota, t.nombre_tutor AS tutor,
            c.id_sede, s.nombre AS sede, c.id_veterinario, v.nombre_veterinario AS veterinario,
            c.tipo_atencion, to_char(c.fecha_hora, 'YYYY-MM-DD HH24:MI') AS fecha_hora, c.estado
     FROM "CITA_MEDICA" c
     JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
     JOIN "TUTOR" t ON t.id_tutor = m.id_tutor
     JOIN "SEDE" s ON s.id_sede = c.id_sede
     JOIN "VETERINARIO" v ON v.id_veterinario = c.id_veterinario
     WHERE ($1::int IS NULL OR m.id_tutor = $1)
       AND ($2::int IS NULL OR c.id_veterinario = $2)
     ORDER BY c.fecha_hora DESC
     LIMIT $3 OFFSET $4`,
    [idTutor, idVeterinario, pagina.limite, pagina.offset],
  );
  return rows;
}

// se busca una cita por su id, con los mismos filtros
export async function findCitaById(id, idTutor, idVeterinario) {
  const { rows } = await pool.query(
    `SELECT c.id_cita AS id, c.id_mascota, m.nombre_mascota AS mascota, t.nombre_tutor AS tutor,
            c.id_sede, s.nombre AS sede, c.id_veterinario, v.nombre_veterinario AS veterinario,
            c.tipo_atencion, to_char(c.fecha_hora, 'YYYY-MM-DD HH24:MI') AS fecha_hora, c.estado
     FROM "CITA_MEDICA" c
     JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
     JOIN "TUTOR" t ON t.id_tutor = m.id_tutor
     JOIN "SEDE" s ON s.id_sede = c.id_sede
     JOIN "VETERINARIO" v ON v.id_veterinario = c.id_veterinario
     WHERE c.id_cita = $1
       AND ($2::int IS NULL OR m.id_tutor = $2)
       AND ($3::int IS NULL OR c.id_veterinario = $3)`,
    [id, idTutor, idVeterinario],
  );
  return rows[0] ?? null;
}

// se agenda la cita y se crea su ficha abierta en una sola sentencia
export async function insertCita(idMascota, idSede, idVeterinario, tipoAtencion, fechaHora, idTutor) {
  const { rows } = await pool.query(
    `WITH cita AS (
       INSERT INTO "CITA_MEDICA" (id_mascota, id_sede, id_veterinario, tipo_atencion, fecha_hora, estado)
       -- los ::int y ::timestamp van porque en un INSERT ... SELECT PostgreSQL no adivina el tipo de los parametros
       SELECT id_mascota, $2::int, $3::int, $4::varchar, $5::timestamp, 'Programada'
       FROM "MASCOTA"
       -- si la mascota no es del tutor no se inserta nada
       WHERE id_mascota = $1 AND ($6::int IS NULL OR id_tutor = $6)
       RETURNING *
     ), ficha AS (
       INSERT INTO "FICHA_CLINICA" (id_cita) SELECT id_cita FROM cita
     )
     SELECT id_cita AS id, id_mascota, id_sede, id_veterinario, tipo_atencion,
            to_char(fecha_hora, 'YYYY-MM-DD HH24:MI') AS fecha_hora, estado
     FROM cita`,
    [idMascota, idSede, idVeterinario, tipoAtencion, fechaHora, idTutor],
  );
  return rows[0] ?? null;
}

// se revisa si el veterinario trabaja en esa sede
export async function veterinarioEstaEnSede(idVeterinario, idSede) {
  const { rows } = await pool.query(
    'SELECT EXISTS (SELECT 1 FROM "VETERINARIO" WHERE id_veterinario = $1 AND id_sede = $2) AS esta',
    [idVeterinario, idSede],
  );
  return rows[0].esta;
}

// se revisa la hora pedida: libre = esta entre las horas libres del veterinario para ese tipo de atencion
// (fn_horas_libres ya descarta las horas pasadas, fuera de la jornada o que chocan con otra cita)
export async function revisarHora(idVeterinario, fechaHora, tipoAtencion, idCitaExcluida) {
  const { rows } = await pool.query(
    `SELECT $2::timestamp <= LOCALTIMESTAMP AS pasada,
            $2::timestamp IN (SELECT fn_horas_libres($1, $2::date, $3, $4)) AS libre`,
    [idVeterinario, fechaHora, tipoAtencion, idCitaExcluida],
  );
  return rows[0];
}

// se busca otra cita de la mascota que se cruce con la hora pedida (contando el traslado de las visitas a domicilio)
// si la pide un tutor, solo se busca si la mascota es suya (asi no se entera de citas ajenas)
export async function findCitaMascotaEnHora(idMascota, fechaHora, tipoAtencion, idCitaExcluida, idTutor) {
  const { rows } = await pool.query(
    `SELECT to_char(c.fecha_hora, 'HH24:MI') AS hora, v.nombre_veterinario AS veterinario
     FROM "CITA_MEDICA" c
     JOIN "VETERINARIO" v ON v.id_veterinario = c.id_veterinario
     JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
     WHERE c.id_mascota = $1 AND c.estado <> 'Cancelada'
       AND ($5::int IS NULL OR m.id_tutor = $5)
       AND c.id_cita IS DISTINCT FROM $4::int
       AND c.fecha_hora < $2::timestamp + fn_duracion_cita($3)
       AND $2::timestamp < c.fecha_hora + fn_duracion_cita(c.tipo_atencion)
     LIMIT 1`,
    [idMascota, fechaHora, tipoAtencion, idCitaExcluida, idTutor],
  );
  return rows[0] ?? null;
}

// se reprograma una cita que todavia esta programada
export async function updateCita(id, idSede, idVeterinario, tipoAtencion, fechaHora) {
  const { rows } = await pool.query(
    `UPDATE "CITA_MEDICA" SET id_sede = $2, id_veterinario = $3, tipo_atencion = $4, fecha_hora = $5
     WHERE id_cita = $1 AND estado = 'Programada'
     RETURNING id_cita AS id, id_mascota, id_sede, id_veterinario, tipo_atencion,
               to_char(fecha_hora, 'YYYY-MM-DD HH24:MI') AS fecha_hora, estado`,
    [id, idSede, idVeterinario, tipoAtencion, fechaHora],
  );
  return rows[0] ?? null;
}

// se cancela la cita y se borra su ficha abierta en una sola sentencia
export async function cancelarCita(id) {
  const { rows } = await pool.query(
    `WITH cita AS (
       UPDATE "CITA_MEDICA" SET estado = 'Cancelada'
       WHERE id_cita = $1 AND estado = 'Programada'
       RETURNING id_cita, estado
     ), ficha AS (
       DELETE FROM "FICHA_CLINICA" WHERE id_cita IN (SELECT id_cita FROM cita) AND estado = TRUE
     )
     SELECT id_cita AS id, estado FROM cita`,
    [id],
  );
  return rows[0] ?? null;
}

// se borra la cita y su ficha abierta; si la ficha ya esta cerrada, la llave foranea lo impide
export async function deleteCita(id) {
  const { rows } = await pool.query(
    `WITH ficha AS (
       DELETE FROM "FICHA_CLINICA" WHERE id_cita = $1 AND estado = TRUE
     )
     DELETE FROM "CITA_MEDICA" WHERE id_cita = $1
     RETURNING id_cita AS id`,
    [id],
  );
  return rows[0] ?? null;
}

// se calculan las horas libres del veterinario ese dia para el tipo de atencion (fn_horas_libres)
export async function findBloquesDisponibles(idVeterinario, fecha, tipoAtencion, idCitaExcluida, pagina) {
  const { rows } = await pool.query(
    `SELECT to_char(bloque, 'HH24:MI') AS hora_disponible,
            to_char(bloque, 'YYYY-MM-DD HH24:MI') AS fecha_hora_exacta
     FROM fn_horas_libres($1, $2::date, $3, $4) AS bloque
     LIMIT $5 OFFSET $6`,
    [idVeterinario, fecha, tipoAtencion, idCitaExcluida, pagina.limite, pagina.offset],
  );
  return rows;
}

// se buscan las fichas con sus recetas (json_agg las junta en una lista); idTutor = null trae todas
export async function findAllFichas(idTutor, pagina) {
  const { rows } = await pool.query(
    `SELECT f.id_ficha AS id, f.id_cita, to_char(COALESCE(f.fecha_atencion, c.fecha_hora), 'YYYY-MM-DD HH24:MI') AS fecha_hora,
            m.id_mascota, m.nombre_mascota AS mascota, e.nombre_especie AS especie, t.nombre_tutor AS tutor,
            v.nombre_veterinario AS veterinario, s.nombre AS sede, m.id_especie, c.tipo_atencion,
            f.diagnostico, f.tratamiento, f.estado AS abierta,
            f.id_enfermedad, enf.nombre AS enfermedad, f.enfermedad_otra,
            (SELECT COALESCE(json_agg(json_build_object(
                      'medicamento', med.nombre_comercial,
                      'cantidad', r.cantidad_entregada)), '[]')
             FROM "RECETA" r
             JOIN "MEDICAMENTO" med ON med.id_medicamento = r.id_medicamento
             WHERE r.id_ficha = f.id_ficha) AS recetas
     FROM "FICHA_CLINICA" f
     JOIN "CITA_MEDICA" c ON c.id_cita = f.id_cita
     JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
     JOIN "ESPECIE" e ON e.id_especie = m.id_especie
     JOIN "TUTOR" t ON t.id_tutor = m.id_tutor
     JOIN "VETERINARIO" v ON v.id_veterinario = c.id_veterinario
     JOIN "SEDE" s ON s.id_sede = c.id_sede
     LEFT JOIN "ENFERMEDAD" enf ON enf.id_enfermedad = f.id_enfermedad
     WHERE ($1::int IS NULL OR m.id_tutor = $1)
     ORDER BY c.fecha_hora DESC
     LIMIT $2 OFFSET $3`,
    [idTutor, pagina.limite, pagina.offset],
  );
  return rows;
}

// se busca una ficha por su id, con sus recetas
export async function findFichaById(id, idTutor) {
  const { rows } = await pool.query(
    `SELECT f.id_ficha AS id, f.id_cita, to_char(COALESCE(f.fecha_atencion, c.fecha_hora), 'YYYY-MM-DD HH24:MI') AS fecha_hora,
            m.id_mascota, m.nombre_mascota AS mascota, e.nombre_especie AS especie, t.nombre_tutor AS tutor,
            v.nombre_veterinario AS veterinario, s.nombre AS sede, m.id_especie, c.tipo_atencion,
            f.diagnostico, f.tratamiento, f.estado AS abierta,
            f.id_enfermedad, enf.nombre AS enfermedad, f.enfermedad_otra,
            (SELECT COALESCE(json_agg(json_build_object(
                      'medicamento', med.nombre_comercial,
                      'cantidad', r.cantidad_entregada)), '[]')
             FROM "RECETA" r
             JOIN "MEDICAMENTO" med ON med.id_medicamento = r.id_medicamento
             WHERE r.id_ficha = f.id_ficha) AS recetas
     FROM "FICHA_CLINICA" f
     JOIN "CITA_MEDICA" c ON c.id_cita = f.id_cita
     JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
     JOIN "ESPECIE" e ON e.id_especie = m.id_especie
     JOIN "TUTOR" t ON t.id_tutor = m.id_tutor
     JOIN "VETERINARIO" v ON v.id_veterinario = c.id_veterinario
     JOIN "SEDE" s ON s.id_sede = c.id_sede
     LEFT JOIN "ENFERMEDAD" enf ON enf.id_enfermedad = f.id_enfermedad
     WHERE f.id_ficha = $1 AND ($2::int IS NULL OR m.id_tutor = $2)`,
    [id, idTutor],
  );
  return rows[0] ?? null;
}

// se corrige el diagnostico (y la enfermedad) de una ficha cerrada; el trigger 2 guarda el cambio y el 5 revisa la enfermedad
export async function updateFichaCerrada(id, diagnostico, tratamiento, idUsuario, idVeterinario, enfermedad) {
  const { rows } = await pool.query(
    `UPDATE "FICHA_CLINICA" f
     SET diagnostico = $2, tratamiento = $3, id_usuario_modificador = $4, id_enfermedad = $6, enfermedad_otra = $7
     FROM "CITA_MEDICA" c
     WHERE f.id_ficha = $1 AND f.estado = FALSE AND c.id_cita = f.id_cita
       AND ($5::int IS NULL OR c.id_veterinario = $5)
     RETURNING f.id_ficha AS id, f.id_cita, f.diagnostico, f.tratamiento, f.id_enfermedad, f.enfermedad_otra`,
    [id, diagnostico, tratamiento, idUsuario, idVeterinario, enfermedad.idEnfermedad, enfermedad.otra],
  );
  return rows[0] ?? null;
}

// se llama al procedimiento 1 (si viene idVacuna, este llama al procedimiento 2)
export async function registrarAtencion(idCita, diagnostico, tratamiento, idUsuario, medicamentos, cantidades, idVacuna, enfermedad) {
  await pool.query(
    'CALL sp_registrar_atencion($1, $2, $3, $4, $5::int[], $6::int[], $7, $8, $9)',
    [idCita, diagnostico, tratamiento, idUsuario, medicamentos, cantidades, idVacuna, enfermedad.idEnfermedad, enfermedad.otra],
  );
}

// se llama al procedimiento 3: ordena las visitas a domicilio del dia y guarda la ruta
export async function calcularRuta(idVeterinario, fecha) {
  await pool.query('CALL sp_calcular_ruta_visitas($1, $2)', [idVeterinario, fecha]);
}

// se lee la ruta guardada como GeoJSON: la sede, cada visita en orden (con el tramo desde el punto anterior) y el recorrido
export async function findRuta(idVeterinario, fecha) {
  const { rows } = await pool.query(
    `WITH sede AS (
       SELECT s.nombre, s.direccion, s.ubicacion
       FROM "VETERINARIO" v JOIN "SEDE" s ON s.id_sede = v.id_sede
       WHERE v.id_veterinario = $1
     ),
     visitas AS (
       SELECT c.id_cita, c.orden_visita, to_char(c.fecha_hora, 'HH24:MI') AS hora, c.estado,
              m.nombre_mascota, t.nombre_tutor, t.direccion, t.domicilio,
              -- LAG trae el punto anterior de la ruta; el de la primera visita es la sede
              ST_Distance(t.domicilio::geography,
                          LAG(t.domicilio, 1, (SELECT ubicacion FROM sede)) OVER (ORDER BY c.orden_visita)::geography) AS tramo_m
       FROM "CITA_MEDICA" c
       JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
       JOIN "TUTOR" t ON t.id_tutor = m.id_tutor
       WHERE c.id_veterinario = $1 AND c.fecha_hora::date = $2 AND c.orden_visita IS NOT NULL
     ),
     ruta AS (SELECT * FROM "RUTA_VISITA" WHERE id_veterinario = $1 AND fecha = $2),
     features AS (
       SELECT 0 AS orden, json_build_object(
         'type', 'Feature', 'geometry', ST_AsGeoJSON(ubicacion)::json,
         'properties', json_build_object('tipo', 'sede', 'nombre', nombre, 'direccion', direccion)) AS feature
       FROM sede
       UNION ALL
       SELECT orden_visita, json_build_object(
         'type', 'Feature', 'geometry', ST_AsGeoJSON(domicilio)::json,
         'properties', json_build_object('tipo', 'visita', 'orden', orden_visita, 'id_cita', id_cita, 'hora', hora,
                                         'estado', estado, 'mascota', nombre_mascota, 'tutor', nombre_tutor,
                                         'direccion', direccion, 'tramo_m', round(tramo_m)))
       FROM visitas
       UNION ALL
       SELECT 1000000, json_build_object(
         'type', 'Feature', 'geometry', ST_AsGeoJSON(recorrido)::json,
         'properties', json_build_object('tipo', 'recorrido'))
       FROM ruta WHERE recorrido IS NOT NULL
     )
     SELECT json_build_object(
       'type', 'FeatureCollection',
       'fecha', $2::text,
       'cantidad_visitas', (SELECT cantidad_visitas FROM ruta),
       'distancia_total_m', (SELECT distancia_total_m::float FROM ruta),
       'features', COALESCE((SELECT json_agg(feature ORDER BY orden) FROM features), '[]')
     ) AS geojson`,
    [idVeterinario, fecha],
  );
  return rows[0].geojson;
}

// se buscan las recetas; idTutor = null trae todas
export async function findAllRecetas(idTutor, pagina) {
  const { rows } = await pool.query(
    `SELECT r.id_receta AS id, r.id_ficha, to_char(c.fecha_hora, 'YYYY-MM-DD HH24:MI') AS fecha_hora,
            m.nombre_mascota AS mascota, med.nombre_comercial AS medicamento, med.principio_activo,
            r.cantidad_entregada
     FROM "RECETA" r
     JOIN "FICHA_CLINICA" f ON f.id_ficha = r.id_ficha
     JOIN "CITA_MEDICA" c ON c.id_cita = f.id_cita
     JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
     JOIN "MEDICAMENTO" med ON med.id_medicamento = r.id_medicamento
     WHERE ($1::int IS NULL OR m.id_tutor = $1)
     ORDER BY c.fecha_hora DESC
     LIMIT $2 OFFSET $3`,
    [idTutor, pagina.limite, pagina.offset],
  );
  return rows;
}

// se busca una receta por su id
export async function findRecetaById(id, idTutor) {
  const { rows } = await pool.query(
    `SELECT r.id_receta AS id, r.id_ficha, to_char(c.fecha_hora, 'YYYY-MM-DD HH24:MI') AS fecha_hora,
            m.nombre_mascota AS mascota, med.nombre_comercial AS medicamento, med.principio_activo,
            r.cantidad_entregada
     FROM "RECETA" r
     JOIN "FICHA_CLINICA" f ON f.id_ficha = r.id_ficha
     JOIN "CITA_MEDICA" c ON c.id_cita = f.id_cita
     JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
     JOIN "MEDICAMENTO" med ON med.id_medicamento = r.id_medicamento
     WHERE r.id_receta = $1 AND ($2::int IS NULL OR m.id_tutor = $2)`,
    [id, idTutor],
  );
  return rows[0] ?? null;
}

// se buscan los cambios auditados por el trigger 2
export async function findAllAuditoria(pagina) {
  const { rows } = await pool.query(
    `SELECT a.id_auditoria AS id, a.id_ficha, m.nombre_mascota AS mascota,
            a.diagnostico_anterior, a.diagnostico_nuevo, u.email AS modificado_por,
            to_char(a.fecha_modificacion, 'YYYY-MM-DD HH24:MI') AS fecha_modificacion
     FROM "AUDITORIA" a
     JOIN "FICHA_CLINICA" f ON f.id_ficha = a.id_ficha
     JOIN "CITA_MEDICA" c ON c.id_cita = f.id_cita
     JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
     JOIN "USUARIO" u ON u.id_usuario = a.id_usuario_modificador
     ORDER BY a.fecha_modificacion DESC
     LIMIT $1 OFFSET $2`,
    [pagina.limite, pagina.offset],
  );
  return rows;
}

// se busca un cambio auditado por su id
export async function findAuditoriaById(id) {
  const { rows } = await pool.query(
    `SELECT a.id_auditoria AS id, a.id_ficha, m.nombre_mascota AS mascota,
            a.diagnostico_anterior, a.diagnostico_nuevo, u.email AS modificado_por,
            to_char(a.fecha_modificacion, 'YYYY-MM-DD HH24:MI') AS fecha_modificacion
     FROM "AUDITORIA" a
     JOIN "FICHA_CLINICA" f ON f.id_ficha = a.id_ficha
     JOIN "CITA_MEDICA" c ON c.id_cita = f.id_cita
     JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
     JOIN "USUARIO" u ON u.id_usuario = a.id_usuario_modificador
     WHERE a.id_auditoria = $1`,
    [id],
  );
  return rows[0] ?? null;
}

// se leen las estadisticas desde la vista materializada; idSede e idEspecie = null no filtran
export async function findEstadisticas(idSede, idEspecie, pagina) {
  const { rows } = await pool.query(
    `SELECT * FROM mv_estadisticas_atencion
     WHERE ($1::int IS NULL OR id_sede = $1) AND ($2::int IS NULL OR id_especie = $2)
     ORDER BY nombre_sede, especie
     LIMIT $3 OFFSET $4`,
    [idSede, idEspecie, pagina.limite, pagina.offset],
  );
  return rows;
}

// se refresca la vista materializada
export async function refrescarEstadisticas() {
  await pool.query('SELECT fn_refrescar_mv_estadisticas()');
}

import { pool } from '../config/db.js';

// se leen los casos de la vista de vigilancia como GeoJSON: un punto por caso (json_array_elements abre el detalle
// de cada fila comuna-enfermedad-dia), con su comuna, provincia, region, enfermedad, tutor, mascota y fichas
export async function findCasos() {
  const { rows } = await pool.query(
    `SELECT json_build_object(
       'type', 'FeatureCollection',
       'actualizada', (SELECT vigilancia_actualizada FROM "CONFIGURACION"),
       'features', COALESCE(json_agg(json_build_object(
         'type', 'Feature',
         'geometry', json_build_object('type', 'Point', 'coordinates', json_build_array(d->'lng', d->'lat')),
         'properties', json_build_object(
           'dia', v.dia, 'id_enfermedad', v.id_enfermedad, 'enfermedad', v.enfermedad,
           'id_comuna', v.id_comuna, 'id_provincia', v.id_provincia, 'id_region', v.id_region,
           'id_tutor', d->'id_tutor', 'tutor', d->'tutor', 'id_mascota', d->'id_mascota', 'mascota', d->'mascota',
           'en_domicilio', d->'en_domicilio', 'fichas', d->'fichas')
       ) ORDER BY v.dia), '[]')
     ) AS geojson
     FROM mv_vigilancia_epidemiologica v
     CROSS JOIN LATERAL json_array_elements(v.detalle) AS d`,
  );
  return rows[0].geojson;
}

// casos por comuna entre dos fechas (y de ciertas enfermedades), con el poligono de cada comuna: el mapa de calor
// por comuna sale directo de la vista (idEnfermedades = null trae todas)
export async function findCasosPorComuna(desde, hasta, idEnfermedades) {
  const { rows } = await pool.query(
    `WITH conteo AS (
       SELECT id_comuna, SUM(casos)::int AS casos
       FROM mv_vigilancia_epidemiologica
       WHERE dia BETWEEN $1 AND $2 AND ($3::int[] IS NULL OR id_enfermedad = ANY($3))
       GROUP BY id_comuna
     )
     SELECT json_build_object(
       'type', 'FeatureCollection',
       'features', COALESCE(json_agg(json_build_object(
         'type', 'Feature',
         'geometry', ST_AsGeoJSON(co.geom, 5)::json,
         'properties', json_build_object('id', co.id_comuna, 'comuna', co.nombre, 'casos', conteo.casos)
       ) ORDER BY conteo.casos DESC), '[]')
     ) AS geojson
     FROM conteo
     JOIN "COMUNA" co ON co.id_comuna = conteo.id_comuna`,
    [desde, hasta, idEnfermedades],
  );
  return rows[0].geojson;
}

// se refresca la vista de vigilancia (la funcion guarda la hora en CONFIGURACION)
export async function refrescarVigilancia() {
  await pool.query('SELECT fn_refrescar_mv_vigilancia()');
  const { rows } = await pool.query('SELECT vigilancia_actualizada AS actualizada FROM "CONFIGURACION"');
  return rows[0];
}

// datos de un tutor para el panel del mapa: domicilio, correo y sus mascotas con vacunas y fichas
// estado de cada plan: Nunca aplicada, Refuerzo atrasado (le falta un refuerzo cuya fecha ya paso) o Aplicada
export async function findTutorVigilancia(id) {
  const { rows } = await pool.query(
    `SELECT t.id_tutor AS id, t.nombre_tutor AS nombre, u.email AS correo, t.direccion,
            ST_AsGeoJSON(t.domicilio)::json AS domicilio,
            (SELECT COALESCE(json_agg(json_build_object(
               'id', m.id_mascota, 'nombre', m.nombre_mascota, 'especie', e.nombre_especie,
               'vacunas', (
                 SELECT COALESCE(json_agg(json_build_object(
                   'nombre_vacuna', p.nombre_vacuna, 'dosis', ultima.numero_refuerzo + 1, 'total_dosis', p.cantidad_refuerzo + 1,
                   'ultima_dosis', ultima.fecha_aplicacion::text,
                   'estado', CASE WHEN ultima.id_registro IS NULL THEN 'Nunca aplicada'
                                  WHEN ultima.numero_refuerzo < p.cantidad_refuerzo AND ultima.vencimiento_vacuna < CURRENT_DATE
                                    THEN 'Refuerzo atrasado'
                                  ELSE 'Aplicada' END
                 ) ORDER BY p.nombre_vacuna), '[]')
                 FROM "PLAN_VACUNACION" p
                 LEFT JOIN LATERAL (
                   SELECT r.* FROM "REGISTRO_VACUNACION" r
                   WHERE r.id_mascota = m.id_mascota AND r.id_vacuna = p.id_vacuna
                   ORDER BY r.numero_refuerzo DESC LIMIT 1
                 ) ultima ON TRUE
                 WHERE p.id_especie = m.id_especie),
               'fichas', (
                 SELECT COALESCE(json_agg(json_build_object(
                   'id', f.id_ficha, 'fecha_hora', to_char(COALESCE(f.fecha_atencion, c.fecha_hora), 'YYYY-MM-DD HH24:MI'), 'abierta', f.estado,
                   'diagnostico', f.diagnostico, 'tratamiento', f.tratamiento, 'tipo_atencion', c.tipo_atencion,
                   'sede', s.nombre, 'veterinario', v.nombre_veterinario,
                   'id_enfermedad', f.id_enfermedad, 'enfermedad', enf.nombre, 'enfermedad_otra', f.enfermedad_otra,
                   'recetas', (SELECT COALESCE(json_agg(json_build_object('medicamento', med.nombre_comercial,
                                                                         'cantidad', r.cantidad_entregada)), '[]')
                               FROM "RECETA" r JOIN "MEDICAMENTO" med ON med.id_medicamento = r.id_medicamento
                               WHERE r.id_ficha = f.id_ficha)
                 ) ORDER BY c.fecha_hora DESC), '[]')
                 FROM "CITA_MEDICA" c
                 JOIN "FICHA_CLINICA" f ON f.id_cita = c.id_cita
                 JOIN "SEDE" s ON s.id_sede = c.id_sede
                 JOIN "VETERINARIO" v ON v.id_veterinario = c.id_veterinario
                 LEFT JOIN "ENFERMEDAD" enf ON enf.id_enfermedad = f.id_enfermedad
                 WHERE c.id_mascota = m.id_mascota)
             ) ORDER BY m.id_mascota), '[]')
             FROM "MASCOTA" m JOIN "ESPECIE" e ON e.id_especie = m.id_especie
             WHERE m.id_tutor = t.id_tutor) AS mascotas
     FROM "TUTOR" t
     JOIN "USUARIO" u ON u.id_usuario = t.id_usuario
     WHERE t.id_tutor = $1`,
    [id],
  );
  return rows[0] ?? null;
}

// focos de brote activos como GeoJSON (funcion fn_focos_brote)
export async function findFocosBrote() {
  const { rows } = await pool.query(
    `SELECT json_build_object(
       'type', 'FeatureCollection',
       'features', COALESCE(json_agg(json_build_object(
         'type', 'Feature',
         'geometry', ST_AsGeoJSON(punto)::json,
         'properties', json_build_object('id_enfermedad', id_enfermedad, 'enfermedad', enfermedad,
                                         'id_mascota', id_mascota, 'casos', casos)
       ) ORDER BY enfermedad, casos DESC), '[]')
     ) AS geojson
     FROM fn_focos_brote()`,
  );
  return rows[0].geojson;
}

// tutores a notificar por un brote (funcion fn_alerta_brote_tutores); idTutor = null trae todos
export async function findTutoresAlerta(idTutor) {
  const { rows } = await pool.query(
    `SELECT * FROM fn_alerta_brote_tutores()
     WHERE ($1::int IS NULL OR id_tutor = $1)
     ORDER BY enfermedad, distancia_m`,
    [idTutor],
  );
  return rows;
}

// se lee la configuracion de la alerta de brote
export async function findConfiguracion() {
  const { rows } = await pool.query(
    'SELECT brote_radio_m, brote_dias, brote_casos, vigilancia_actualizada FROM "CONFIGURACION"',
  );
  return rows[0];
}

// se cambia la configuracion de la alerta de brote
export async function updateConfiguracion(radio, dias, casos) {
  const { rows } = await pool.query(
    `UPDATE "CONFIGURACION" SET brote_radio_m = $1, brote_dias = $2, brote_casos = $3
     RETURNING brote_radio_m, brote_dias, brote_casos, vigilancia_actualizada`,
    [radio, dias, casos],
  );
  return rows[0];
}

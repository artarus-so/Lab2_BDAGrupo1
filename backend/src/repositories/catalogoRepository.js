import { enTransaccion, pool } from '../config/db.js';

// se buscan los roles
export async function findAllRoles(pagina) {
  const { rows } = await pool.query(
    'SELECT id_rol AS id, nombre_rol AS nombre FROM "ROL" ORDER BY id_rol LIMIT $1 OFFSET $2',
    [pagina.limite, pagina.offset],
  );
  return rows;
}

// se busca un rol por su id
export async function findRolById(id) {
  const { rows } = await pool.query('SELECT id_rol AS id, nombre_rol AS nombre FROM "ROL" WHERE id_rol = $1', [id]);
  return rows[0] ?? null;
}

// se buscan las especies
export async function findAllEspecies(pagina) {
  const { rows } = await pool.query(
    'SELECT id_especie AS id, nombre_especie AS nombre FROM "ESPECIE" ORDER BY id_especie LIMIT $1 OFFSET $2',
    [pagina.limite, pagina.offset],
  );
  return rows;
}

// se busca una especie por su id
export async function findEspecieById(id) {
  const { rows } = await pool.query('SELECT id_especie AS id, nombre_especie AS nombre FROM "ESPECIE" WHERE id_especie = $1', [id]);
  return rows[0] ?? null;
}

// se inserta una especie
export async function insertEspecie(nombre) {
  const { rows } = await pool.query(
    'INSERT INTO "ESPECIE" (nombre_especie) VALUES ($1) RETURNING id_especie AS id, nombre_especie AS nombre',
    [nombre],
  );
  return rows[0];
}

// se actualiza una especie
export async function updateEspecie(id, nombre) {
  const { rows } = await pool.query(
    'UPDATE "ESPECIE" SET nombre_especie = $2 WHERE id_especie = $1 RETURNING id_especie AS id, nombre_especie AS nombre',
    [id, nombre],
  );
  return rows[0] ?? null;
}

// se borra una especie
export async function deleteEspecie(id) {
  const { rows } = await pool.query('DELETE FROM "ESPECIE" WHERE id_especie = $1 RETURNING id_especie AS id', [id]);
  return rows[0] ?? null;
}

// columnas de una sede; la ubicacion sale como punto GeoJSON
const COLUMNAS_SEDE = `id_sede AS id, nombre, direccion, ST_AsGeoJSON(ubicacion)::json AS ubicacion, radio_cobertura_m`;

// se buscan las sedes
export async function findAllSedes(pagina) {
  const { rows } = await pool.query(
    `SELECT ${COLUMNAS_SEDE} FROM "SEDE" ORDER BY id_sede LIMIT $1 OFFSET $2`,
    [pagina.limite, pagina.offset],
  );
  return rows;
}

// se busca una sede por su id
export async function findSedeById(id) {
  const { rows } = await pool.query(`SELECT ${COLUMNAS_SEDE} FROM "SEDE" WHERE id_sede = $1`, [id]);
  return rows[0] ?? null;
}

// se inserta una sede (el trigger 3 calcula su cobertura); la ubicacion llega como texto GeoJSON
export async function insertSede(nombre, direccion, ubicacion, radio) {
  const { rows } = await pool.query(
    `INSERT INTO "SEDE" (nombre, direccion, ubicacion, radio_cobertura_m)
     VALUES ($1, $2, ST_SetSRID(ST_GeomFromGeoJSON($3), 4326), $4)
     RETURNING ${COLUMNAS_SEDE}`,
    [nombre, direccion, ubicacion, radio],
  );
  return rows[0];
}

// se actualiza una sede (si cambia la ubicacion o el radio, el trigger 3 recalcula la cobertura)
export async function updateSede(id, nombre, direccion, ubicacion, radio) {
  const { rows } = await pool.query(
    `UPDATE "SEDE"
     SET nombre = $2, direccion = $3, ubicacion = ST_SetSRID(ST_GeomFromGeoJSON($4), 4326), radio_cobertura_m = $5
     WHERE id_sede = $1
     RETURNING ${COLUMNAS_SEDE}`,
    [id, nombre, direccion, ubicacion, radio],
  );
  return rows[0] ?? null;
}

// se borra una sede
export async function deleteSede(id) {
  const { rows } = await pool.query('DELETE FROM "SEDE" WHERE id_sede = $1 RETURNING id_sede AS id', [id]);
  return rows[0] ?? null;
}

// todas las sedes ordenadas por distancia a un punto, como GeoJSON, con sus horas libres en la fecha;
// destacada = una de las 5 mas cercanas que tienen horas libres
export async function findSedesCercanas(origen, fecha, tipoAtencion) {
  const { rows } = await pool.query(
    `WITH origen AS (SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS punto),
     sedes AS (
       SELECT s.id_sede, s.nombre, s.direccion, s.radio_cobertura_m, s.ubicacion,
              -- ::geography mide la distancia en metros sobre la Tierra
              ST_Distance(s.ubicacion::geography, o.punto::geography) AS distancia_m,
              -- el punto queda dentro de la zona de atencion a domicilio
              ST_Contains(s.cobertura, o.punto) AS cubre_domicilio,
              -- horas libres de los veterinarios de la sede para ese tipo de atencion (las mismas que se pueden agendar)
              (SELECT COUNT(*)
               FROM "VETERINARIO" v
               CROSS JOIN LATERAL fn_horas_libres(v.id_veterinario, $2::date, $3) AS bloque
               WHERE v.id_sede = s.id_sede)::int AS horas_libres
       FROM "SEDE" s CROSS JOIN origen o
     ),
     ordenadas AS (
       SELECT sedes.*,
              horas_libres > 0 AND ROW_NUMBER() OVER (PARTITION BY horas_libres > 0 ORDER BY distancia_m) <= 5 AS destacada
       FROM sedes
     )
     SELECT json_build_object(
       'type', 'FeatureCollection',
       'features', COALESCE(json_agg(json_build_object(
         'type', 'Feature',
         'geometry', ST_AsGeoJSON(ubicacion)::json,
         'properties', json_build_object(
           'id', id_sede, 'nombre', nombre, 'direccion', direccion, 'radio_cobertura_m', radio_cobertura_m,
           'distancia_m', round(distancia_m), 'horas_libres', horas_libres,
           'cubre_domicilio', cubre_domicilio, 'destacada', destacada)
       ) ORDER BY distancia_m), '[]')
     ) AS geojson
     FROM ordenadas`,
    [origen, fecha, tipoAtencion],
  );
  return rows[0].geojson;
}

// se buscan los medicamentos
export async function findAllMedicamentos(pagina) {
  const { rows } = await pool.query(
    `SELECT id_medicamento AS id, nombre_comercial, principio_activo
     FROM "MEDICAMENTO"
     ORDER BY id_medicamento
     LIMIT $1 OFFSET $2`,
    [pagina.limite, pagina.offset],
  );
  return rows;
}

// se busca un medicamento por su id
export async function findMedicamentoById(id) {
  const { rows } = await pool.query(
    'SELECT id_medicamento AS id, nombre_comercial, principio_activo FROM "MEDICAMENTO" WHERE id_medicamento = $1',
    [id],
  );
  return rows[0] ?? null;
}

// se inserta un medicamento
export async function insertMedicamento(nombreComercial, principioActivo) {
  const { rows } = await pool.query(
    `INSERT INTO "MEDICAMENTO" (nombre_comercial, principio_activo) VALUES ($1, $2)
     RETURNING id_medicamento AS id, nombre_comercial, principio_activo`,
    [nombreComercial, principioActivo],
  );
  return rows[0];
}

// se actualiza un medicamento
export async function updateMedicamento(id, nombreComercial, principioActivo) {
  const { rows } = await pool.query(
    `UPDATE "MEDICAMENTO" SET nombre_comercial = $2, principio_activo = $3 WHERE id_medicamento = $1
     RETURNING id_medicamento AS id, nombre_comercial, principio_activo`,
    [id, nombreComercial, principioActivo],
  );
  return rows[0] ?? null;
}

// se borra un medicamento
export async function deleteMedicamento(id) {
  const { rows } = await pool.query('DELETE FROM "MEDICAMENTO" WHERE id_medicamento = $1 RETURNING id_medicamento AS id', [id]);
  return rows[0] ?? null;
}

// se busca el inventario; idSede = null trae todas las sedes
export async function findAllInventario(idSede, pagina) {
  const { rows } = await pool.query(
    `SELECT i.id_inventario AS id, i.id_sede, s.nombre AS sede,
            i.id_medicamento, m.nombre_comercial, m.principio_activo, i.stock_actual
     FROM "INVENTARIO" i
     JOIN "SEDE" s ON s.id_sede = i.id_sede
     JOIN "MEDICAMENTO" m ON m.id_medicamento = i.id_medicamento
     WHERE ($1::int IS NULL OR i.id_sede = $1)
     ORDER BY i.id_sede, m.nombre_comercial
     LIMIT $2 OFFSET $3`,
    [idSede, pagina.limite, pagina.offset],
  );
  return rows;
}

// se busca un registro del inventario por su id
export async function findInventarioById(id) {
  const { rows } = await pool.query(
    `SELECT i.id_inventario AS id, i.id_sede, s.nombre AS sede,
            i.id_medicamento, m.nombre_comercial, m.principio_activo, i.stock_actual
     FROM "INVENTARIO" i
     JOIN "SEDE" s ON s.id_sede = i.id_sede
     JOIN "MEDICAMENTO" m ON m.id_medicamento = i.id_medicamento
     WHERE i.id_inventario = $1`,
    [id],
  );
  return rows[0] ?? null;
}

// se agrega el medicamento a la sede, o si ya estaba se reemplaza su stock (UPSERT)
export async function upsertInventario(idSede, idMedicamento, stock) {
  const { rows } = await pool.query(
    `INSERT INTO "INVENTARIO" (id_sede, id_medicamento, stock_actual) VALUES ($1, $2, $3)
     ON CONFLICT (id_sede, id_medicamento) DO UPDATE SET stock_actual = EXCLUDED.stock_actual
     RETURNING id_inventario AS id, id_sede, id_medicamento, stock_actual`,
    [idSede, idMedicamento, stock],
  );
  return rows[0];
}

// se quita un registro del inventario
export async function deleteInventario(id) {
  const { rows } = await pool.query('DELETE FROM "INVENTARIO" WHERE id_inventario = $1 RETURNING id_inventario AS id', [id]);
  return rows[0] ?? null;
}

// columnas de un tutor; el domicilio sale como punto GeoJSON
const COLUMNAS_TUTOR = `t.id_tutor AS id, t.nombre_tutor AS nombre, u.email AS correo,
                        t.direccion, ST_AsGeoJSON(t.domicilio)::json AS domicilio`;

// se buscan los tutores con su correo y domicilio
export async function findAllTutores(pagina) {
  const { rows } = await pool.query(
    `SELECT ${COLUMNAS_TUTOR}
     FROM "TUTOR" t
     JOIN "USUARIO" u ON u.id_usuario = t.id_usuario
     ORDER BY t.id_tutor
     LIMIT $1 OFFSET $2`,
    [pagina.limite, pagina.offset],
  );
  return rows;
}

// se busca un tutor por su id
export async function findTutorById(id) {
  const { rows } = await pool.query(
    `SELECT ${COLUMNAS_TUTOR}
     FROM "TUTOR" t
     JOIN "USUARIO" u ON u.id_usuario = t.id_usuario
     WHERE t.id_tutor = $1`,
    [id],
  );
  return rows[0] ?? null;
}

// se crea el usuario y su perfil de tutor (con domicilio) en una sola sentencia (si falla uno, no queda ninguno)
export async function insertTutor(correo, passwordHash, nombre, direccion, domicilio) {
  const { rows } = await pool.query(
    `WITH usuario AS (
       INSERT INTO "USUARIO" (id_rol, email, password_hash)
       SELECT id_rol, $1, $2 FROM "ROL" WHERE nombre_rol = 'Tutor'
       RETURNING id_usuario
     )
     INSERT INTO "TUTOR" (id_usuario, nombre_tutor, direccion, domicilio)
     SELECT id_usuario, $3, $4, ST_SetSRID(ST_GeomFromGeoJSON($5), 4326) FROM usuario
     RETURNING id_tutor AS id, nombre_tutor AS nombre`,
    [correo, passwordHash, nombre, direccion, domicilio],
  );
  return rows[0];
}

// se cambia la direccion y el domicilio de un tutor
export async function updateDomicilioTutor(id, direccion, domicilio) {
  const { rows } = await pool.query(
    `UPDATE "TUTOR" SET direccion = $2, domicilio = ST_SetSRID(ST_GeomFromGeoJSON($3), 4326)
     WHERE id_tutor = $1
     RETURNING id_tutor AS id, nombre_tutor AS nombre, direccion, ST_AsGeoJSON(domicilio)::json AS domicilio`,
    [id, direccion, domicilio],
  );
  return rows[0] ?? null;
}

// se actualiza el nombre de un tutor
export async function updateTutor(id, nombre) {
  const { rows } = await pool.query(
    'UPDATE "TUTOR" SET nombre_tutor = $2 WHERE id_tutor = $1 RETURNING id_tutor AS id, nombre_tutor AS nombre',
    [id, nombre],
  );
  return rows[0] ?? null;
}

// se borra el perfil del tutor y su usuario en una sola sentencia
export async function deleteTutor(id) {
  const { rows } = await pool.query(
    `WITH tutor AS (DELETE FROM "TUTOR" WHERE id_tutor = $1 RETURNING id_usuario)
     DELETE FROM "USUARIO" WHERE id_usuario IN (SELECT id_usuario FROM tutor)
     RETURNING id_usuario AS id`,
    [id],
  );
  return rows[0] ?? null;
}

// se buscan los veterinarios con su sede y correo
export async function findAllVeterinarios(pagina) {
  const { rows } = await pool.query(
    `SELECT v.id_veterinario AS id, v.nombre_veterinario AS nombre, v.id_sede, s.nombre AS sede, u.email AS correo
     FROM "VETERINARIO" v
     JOIN "SEDE" s ON s.id_sede = v.id_sede
     JOIN "USUARIO" u ON u.id_usuario = v.id_usuario
     ORDER BY v.id_veterinario
     LIMIT $1 OFFSET $2`,
    [pagina.limite, pagina.offset],
  );
  return rows;
}

// se busca un veterinario por su id
export async function findVeterinarioById(id) {
  const { rows } = await pool.query(
    `SELECT v.id_veterinario AS id, v.nombre_veterinario AS nombre, v.id_sede, s.nombre AS sede, u.email AS correo
     FROM "VETERINARIO" v
     JOIN "SEDE" s ON s.id_sede = v.id_sede
     JOIN "USUARIO" u ON u.id_usuario = v.id_usuario
     WHERE v.id_veterinario = $1`,
    [id],
  );
  return rows[0] ?? null;
}

// se crea el usuario y su perfil de veterinario en una sola sentencia
export async function insertVeterinario(correo, passwordHash, nombre, idSede) {
  const { rows } = await pool.query(
    `WITH usuario AS (
       INSERT INTO "USUARIO" (id_rol, email, password_hash)
       SELECT id_rol, $1, $2 FROM "ROL" WHERE nombre_rol = 'Veterinario'
       RETURNING id_usuario
     )
     INSERT INTO "VETERINARIO" (id_usuario, nombre_veterinario, id_sede)
     SELECT id_usuario, $3, $4::int FROM usuario
     RETURNING id_veterinario AS id, nombre_veterinario AS nombre, id_sede`,
    [correo, passwordHash, nombre, idSede],
  );
  return rows[0];
}

// se actualiza el nombre y la sede de un veterinario
export async function updateVeterinario(id, nombre, idSede) {
  const { rows } = await pool.query(
    `UPDATE "VETERINARIO" SET nombre_veterinario = $2, id_sede = $3 WHERE id_veterinario = $1
     RETURNING id_veterinario AS id, nombre_veterinario AS nombre, id_sede`,
    [id, nombre, idSede],
  );
  return rows[0] ?? null;
}

// se borra el perfil del veterinario y su usuario en una sola sentencia
export async function deleteVeterinario(id) {
  const { rows } = await pool.query(
    `WITH veterinario AS (DELETE FROM "VETERINARIO" WHERE id_veterinario = $1 RETURNING id_usuario)
     DELETE FROM "USUARIO" WHERE id_usuario IN (SELECT id_usuario FROM veterinario)
     RETURNING id_usuario AS id`,
    [id],
  );
  return rows[0] ?? null;
}

// se buscan los administradores con su correo
export async function findAllAdministradores(pagina) {
  const { rows } = await pool.query(
    `SELECT a.id_administrador AS id, a.nombre_administrador AS nombre, u.email AS correo
     FROM "ADMINISTRADOR" a
     JOIN "USUARIO" u ON u.id_usuario = a.id_usuario
     ORDER BY a.id_administrador
     LIMIT $1 OFFSET $2`,
    [pagina.limite, pagina.offset],
  );
  return rows;
}

// se busca un administrador por su id
export async function findAdministradorById(id) {
  const { rows } = await pool.query(
    `SELECT a.id_administrador AS id, a.nombre_administrador AS nombre, u.email AS correo
     FROM "ADMINISTRADOR" a
     JOIN "USUARIO" u ON u.id_usuario = a.id_usuario
     WHERE a.id_administrador = $1`,
    [id],
  );
  return rows[0] ?? null;
}

// se revisa si ya existe algun administrador
export async function existeAdministrador() {
  const { rows } = await pool.query('SELECT EXISTS (SELECT 1 FROM "ADMINISTRADOR") AS existe');
  return rows[0].existe;
}

// se crea el usuario y su perfil de administrador en una sola sentencia
export async function insertAdministrador(correo, passwordHash, nombre) {
  const { rows } = await pool.query(
    `WITH usuario AS (
       INSERT INTO "USUARIO" (id_rol, email, password_hash)
       SELECT id_rol, $1, $2 FROM "ROL" WHERE nombre_rol = 'Administrador'
       RETURNING id_usuario
     )
     INSERT INTO "ADMINISTRADOR" (id_usuario, nombre_administrador)
     SELECT id_usuario, $3 FROM usuario
     RETURNING id_administrador AS id, nombre_administrador AS nombre`,
    [correo, passwordHash, nombre],
  );
  return rows[0];
}

// se actualiza el nombre de un administrador
export async function updateAdministrador(id, nombre) {
  const { rows } = await pool.query(
    `UPDATE "ADMINISTRADOR" SET nombre_administrador = $2 WHERE id_administrador = $1
     RETURNING id_administrador AS id, nombre_administrador AS nombre`,
    [id, nombre],
  );
  return rows[0] ?? null;
}

// se borra un administrador y su usuario, salvo que sea el ultimo
export async function deleteAdministrador(id) {
  const { rows } = await pool.query(
    `WITH administrador AS (
       DELETE FROM "ADMINISTRADOR"
       WHERE id_administrador = $1 AND (SELECT COUNT(*) FROM "ADMINISTRADOR") > 1
       RETURNING id_usuario
     )
     DELETE FROM "USUARIO" WHERE id_usuario IN (SELECT id_usuario FROM administrador)
     RETURNING id_usuario AS id`,
    [id],
  );
  return rows[0] ?? null;
}

// columnas de una enfermedad con sus especies afectadas y sus vacunas (json_agg las junta en listas)
const COLUMNAS_ENFERMEDAD = `e.id_enfermedad AS id, e.nombre,
  (SELECT COALESCE(json_agg(json_build_object('id', es.id_especie, 'nombre', es.nombre_especie) ORDER BY es.nombre_especie), '[]')
   FROM "ENFERMEDAD_ESPECIE" ee JOIN "ESPECIE" es ON es.id_especie = ee.id_especie
   WHERE ee.id_enfermedad = e.id_enfermedad) AS especies,
  (SELECT COALESCE(json_agg(json_build_object('id', p.id_vacuna, 'nombre_vacuna', p.nombre_vacuna, 'id_especie', p.id_especie)
                            ORDER BY p.nombre_vacuna), '[]')
   FROM "ENFERMEDAD_VACUNA" ev JOIN "PLAN_VACUNACION" p ON p.id_vacuna = ev.id_vacuna
   WHERE ev.id_enfermedad = e.id_enfermedad) AS vacunas`;

// se buscan las enfermedades contagiosas
export async function findAllEnfermedades(pagina) {
  const { rows } = await pool.query(
    `SELECT ${COLUMNAS_ENFERMEDAD} FROM "ENFERMEDAD" e ORDER BY e.nombre LIMIT $1 OFFSET $2`,
    [pagina.limite, pagina.offset],
  );
  return rows;
}

// se busca una enfermedad por su id
export async function findEnfermedadById(id) {
  const { rows } = await pool.query(`SELECT ${COLUMNAS_ENFERMEDAD} FROM "ENFERMEDAD" e WHERE e.id_enfermedad = $1`, [id]);
  return rows[0] ?? null;
}

// se cuentan cuantas de las vacunas son de alguna de las especies
export async function contarVacunasDeEspecies(vacunas, especies) {
  const { rows } = await pool.query(
    'SELECT COUNT(*)::int AS total FROM "PLAN_VACUNACION" WHERE id_vacuna = ANY($1::int[]) AND id_especie = ANY($2::int[])',
    [vacunas, especies],
  );
  return rows[0].total;
}

// se guardan las especies y vacunas de una enfermedad (se borran las anteriores)
async function guardarRelaciones(client, id, especies, vacunas) {
  await client.query('DELETE FROM "ENFERMEDAD_ESPECIE" WHERE id_enfermedad = $1', [id]);
  await client.query('DELETE FROM "ENFERMEDAD_VACUNA" WHERE id_enfermedad = $1', [id]);
  await client.query(
    'INSERT INTO "ENFERMEDAD_ESPECIE" (id_enfermedad, id_especie) SELECT $1, unnest($2::int[])',
    [id, especies],
  );
  await client.query(
    'INSERT INTO "ENFERMEDAD_VACUNA" (id_enfermedad, id_vacuna) SELECT $1, unnest($2::int[])',
    [id, vacunas],
  );
}

// las fichas que tenian escrita esta enfermedad como "Otra" pasan a la del catalogo (solo las de especies afectadas)
async function reasignarOtra(client, id, nombreOtra) {
  const { rowCount } = await client.query(
    `UPDATE "FICHA_CLINICA" f SET id_enfermedad = $1, enfermedad_otra = NULL
     FROM "CITA_MEDICA" c
     JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
     JOIN "ENFERMEDAD_ESPECIE" ee ON ee.id_especie = m.id_especie AND ee.id_enfermedad = $1
     WHERE c.id_cita = f.id_cita AND f.enfermedad_otra = fn_normalizar($2)`,
    [id, nombreOtra],
  );
  return rowCount;
}

// se crea una enfermedad con sus especies y vacunas en una transaccion; si viene nombreOtra se reasignan esas fichas
export function insertEnfermedad(nombre, especies, vacunas, nombreOtra) {
  return enTransaccion(async client => {
    const { rows } = await client.query(
      'INSERT INTO "ENFERMEDAD" (nombre) VALUES ($1) RETURNING id_enfermedad AS id, nombre',
      [nombre],
    );
    await guardarRelaciones(client, rows[0].id, especies, vacunas);
    const fichasReasignadas = nombreOtra ? await reasignarOtra(client, rows[0].id, nombreOtra) : 0;
    return { ...rows[0], fichas_reasignadas: fichasReasignadas };
  });
}

// se actualiza una enfermedad con sus especies y vacunas en una transaccion
export function updateEnfermedad(id, nombre, especies, vacunas) {
  return enTransaccion(async client => {
    const { rows } = await client.query(
      'UPDATE "ENFERMEDAD" SET nombre = $2 WHERE id_enfermedad = $1 RETURNING id_enfermedad AS id, nombre',
      [id, nombre],
    );
    if (!rows[0]) return null;
    await guardarRelaciones(client, id, especies, vacunas);
    return rows[0];
  });
}

// se cuentan las fichas con esta enfermedad cuya mascota es de una especie que no esta en la lista
export async function contarFichasDeOtrasEspecies(id, especies) {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS total
     FROM "FICHA_CLINICA" f
     JOIN "CITA_MEDICA" c ON c.id_cita = f.id_cita
     JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
     WHERE f.id_enfermedad = $1 AND m.id_especie <> ALL($2::int[])`,
    [id, especies],
  );
  return rows[0].total;
}

// se borra una enfermedad (si hay fichas con ella, la llave foranea lo impide)
export async function deleteEnfermedad(id) {
  const { rows } = await pool.query('DELETE FROM "ENFERMEDAD" WHERE id_enfermedad = $1 RETURNING id_enfermedad AS id', [id]);
  return rows[0] ?? null;
}

// enfermedades escritas como "Otra" en las fichas, agrupadas (el trigger 6 las guarda en minusculas)
export async function findEnfermedadesNoListadas(pagina) {
  const { rows } = await pool.query(
    `SELECT f.enfermedad_otra AS nombre, COUNT(*)::int AS fichas,
            string_agg(DISTINCT es.nombre_especie, ', ') AS especies,
            array_agg(DISTINCT es.id_especie) AS id_especies,
            to_char(max(COALESCE(f.fecha_atencion, c.fecha_hora)), 'YYYY-MM-DD') AS ultima_ficha
     FROM "FICHA_CLINICA" f
     JOIN "CITA_MEDICA" c ON c.id_cita = f.id_cita
     JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
     JOIN "ESPECIE" es ON es.id_especie = m.id_especie
     WHERE f.enfermedad_otra IS NOT NULL
     GROUP BY f.enfermedad_otra
     ORDER BY fichas DESC, nombre
     LIMIT $1 OFFSET $2`,
    [pagina.limite, pagina.offset],
  );
  return rows;
}

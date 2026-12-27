// mensaje para cada valor repetido (UNIQUE), segun el nombre de la restriccion
const REPETIDOS = {
  USUARIO_email_key: 'Ya existe una cuenta con ese correo.',
  ESPECIE_nombre_especie_key: 'Ya existe una especie con ese nombre.',
  ENFERMEDAD_nombre_key: 'Ya existe una enfermedad con ese nombre (no importan mayúsculas ni espacios).',
  SEDE_nombre_key: 'Ya existe una sede con ese nombre.',
  MEDICAMENTO_nombre_comercial_key: 'Ya existe un medicamento con ese nombre comercial.',
  UQ_MASCOTA_Tutor_Nombre: 'Este tutor ya tiene una mascota con ese nombre.',
  UQ_ALERMASC_Masco_Princi: 'Esa mascota ya tiene registrada esa alergia (no importan mayúsculas ni espacios).',
  UQ_INVENTARIO_Sede_Med: 'Ese medicamento ya está en el inventario de la sede.',
  UQ_RECETA_Ficha_Medi: 'Ese medicamento ya está en la receta.',
  UQ_PLANVAC_Esp_Nombre: 'Ya existe un plan de vacunación con ese nombre para esa especie.',
};

// nombre de cada tabla para explicar errores de llave foranea
const TABLAS = {
  ROL: 'el rol', ESPECIE: 'la especie', ENFERMEDAD: 'la enfermedad', SEDE: 'la sede', MEDICAMENTO: 'el medicamento',
  USUARIO: 'el usuario', TUTOR: 'el tutor', VETERINARIO: 'el veterinario', MASCOTA: 'la mascota',
  CITA_MEDICA: 'citas', FICHA_CLINICA: 'fichas clínicas', RECETA: 'recetas', PLAN_VACUNACION: 'el plan de vacunación',
  REGISTRO_VACUNACION: 'vacunas aplicadas', ALERGIA_MASCOTA: 'alergias', INVENTARIO: 'inventario', AUDITORIA: 'auditoría',
};

// mensaje para cada regla CHECK
const REGLAS = {
  INVENTARIO_stock_actual_check: 'El stock no puede quedar negativo.',
  SEDE_radio_cobertura_m_check: 'El radio de cobertura debe ser mayor que 0 metros.',
  RECETA_cantidad_entregada_check: 'La cantidad recetada debe ser mayor que 0.',
  CITA_MEDICA_tipo_atencion_check: 'El tipo de atención debe ser "Sede" o "Domicilio".',
  CK_FICHA_una_enfermedad: 'Elige una enfermedad del catálogo o escribe otra, no las dos.',
};

// se transforma cualquier error en una respuesta JSON con su codigo HTTP y un mensaje que explica que paso
export function manejarErrores(error, _req, res, _next) {
  // el body no es un JSON valido
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'El cuerpo de la petición no es un JSON válido.' });
  }

  // errores lanzados por los services con httpError
  if (error.status) {
    return res.status(error.status).json({ error: error.message });
  }

  // P0001: RAISE EXCEPTION de un procedimiento o trigger (su mensaje ya esta en espanol)
  if (error.code === 'P0001') {
    return res.status(400).json({ error: error.message });
  }
  // 23514: no se cumple un CHECK de la base
  if (error.code === '23514') {
    return res.status(400).json({ error: REGLAS[error.constraint] ?? `Un dato no cumple la regla ${error.constraint}.` });
  }
  // 23502: falta un dato NOT NULL
  if (error.code === '23502') {
    return res.status(400).json({ error: `Falta un dato obligatorio (${error.column}).` });
  }
  // 23505: valor repetido en una columna UNIQUE
  if (error.code === '23505') {
    return res.status(409).json({ error: REPETIDOS[error.constraint] ?? 'Ya existe un registro con esos datos.' });
  }
  // 23503: llave foranea; o se borra algo que otros datos usan, o se hace referencia a algo que no existe
  if (error.code === '23503') {
    const usada = error.detail?.match(/referenced from table "(\w+)"/);
    if (usada) {
      return res.status(409).json({ error: `No se puede borrar porque tiene datos asociados (${TABLAS[usada[1]] ?? 'otros registros'}).` });
    }
    const falta = error.detail?.match(/not present in table "(\w+)"/);
    return res.status(409).json({ error: `No existe ${TABLAS[falta?.[1]] ?? 'el registro'} indicado.` });
  }
  // 22001: texto mas largo que su columna (el mensaje de PostgreSQL trae el largo maximo)
  if (error.code === '22001') {
    const largo = error.message.match(/varying\((\d+)\)/)?.[1];
    return res.status(400).json({ error: `Un texto es demasiado largo${largo ? `: el máximo es ${largo} caracteres` : ''}.` });
  }
  // 22007 y 22008: fecha u hora imposible (ej. 31 de febrero o 25:00)
  if (error.code === '22007' || error.code === '22008') {
    return res.status(400).json({ error: 'La fecha u hora no existe. Revisa el día y la hora.' });
  }
  // familia 22: otros datos con formato invalido (numero fuera de rango...)
  if (error.code?.startsWith('22')) {
    return res.status(400).json({ error: 'Algún dato tiene un formato inválido (por ejemplo, un número demasiado grande).' });
  }

  console.error(error);
  res.status(500).json({ error: 'Error interno del servidor.' });
}

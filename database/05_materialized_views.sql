-- vista materializada: atenciones y los 3 diagnosticos mas frecuentes por sede y especie en los ultimos 12 meses
CREATE MATERIALIZED VIEW mv_estadisticas_atencion AS
-- conteo: cuantas veces se repite cada diagnostico en cada sede y especie
WITH conteo AS (
    SELECT c.id_sede, m.id_especie, f.diagnostico, COUNT(*) AS veces
    FROM "FICHA_CLINICA" f
    JOIN "CITA_MEDICA" c ON f.id_cita = c.id_cita
    JOIN "MASCOTA" m ON c.id_mascota = m.id_mascota
    WHERE c.fecha_hora >= (CURRENT_DATE - INTERVAL '12 months')
      AND f.diagnostico IS NOT NULL
    GROUP BY c.id_sede, m.id_especie, f.diagnostico
),
-- ranking: ROW_NUMBER numera los diagnosticos de cada sede y especie, del mas repetido al menos
ranking AS (
    SELECT conteo.*,
           ROW_NUMBER() OVER (PARTITION BY id_sede, id_especie ORDER BY veces DESC, diagnostico) AS puesto
    FROM conteo
)
SELECT
    r.id_sede,
    s.nombre AS nombre_sede,
    r.id_especie,
    e.nombre_especie AS especie,
    SUM(r.veces)::int AS cantidad_atenciones,
    -- se juntan los 3 primeros del ranking en un texto, por ejemplo: Otitis (4), Control (2)
    string_agg(r.diagnostico || ' (' || r.veces || ')', ', ' ORDER BY r.puesto)
        FILTER (WHERE r.puesto <= 3) AS diagnosticos_mas_frecuentes
FROM ranking r
JOIN "SEDE" s ON r.id_sede = s.id_sede
JOIN "ESPECIE" e ON r.id_especie = e.id_especie
GROUP BY r.id_sede, s.nombre, r.id_especie, e.nombre_especie
WITH DATA;

-- el indice unico permite refrescarla con CONCURRENTLY (se puede leer mientras se refresca)
CREATE UNIQUE INDEX idx_mv_estadisticas_unica ON mv_estadisticas_atencion (id_sede, id_especie);

-- se refresca la vista (la llama el backend todos los dias a las 03:00)
CREATE OR REPLACE FUNCTION fn_refrescar_mv_estadisticas()
RETURNS void AS $$
BEGIN
    REFRESH MATERIALIZED VIEW CONCURRENTLY mv_estadisticas_atencion;
END;
$$ LANGUAGE plpgsql;

-- vista materializada de vigilancia epidemiologica: casos de enfermedades contagiosas por comuna, enfermedad y dia
-- un caso es una mascota con una enfermedad; las fichas siguientes de la misma enfermedad son controles del mismo caso,
-- salvo que pasen mas de 30 dias desde la ficha anterior (ahi empieza un caso nuevo)
CREATE MATERIALIZED VIEW mv_vigilancia_epidemiologica AS
-- fichas cerradas con enfermedad del catalogo; el lugar es el domicilio del tutor, o la sede si no lo registro
-- la fecha es la de la atencion (no la hora de la cita, que puede ser mas tarde si el paciente llego antes)
WITH fichas AS (
    SELECT f.id_ficha, f.id_enfermedad, f.fecha_atencion AS fecha_hora, m.id_mascota, m.nombre_mascota, t.id_tutor, t.nombre_tutor,
           COALESCE(t.domicilio, s.ubicacion) AS punto, t.domicilio IS NOT NULL AS en_domicilio
    FROM "FICHA_CLINICA" f
    JOIN "CITA_MEDICA" c ON c.id_cita = f.id_cita
    JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
    JOIN "TUTOR" t ON t.id_tutor = m.id_tutor
    JOIN "SEDE" s ON s.id_sede = c.id_sede
    WHERE f.estado = FALSE AND f.id_enfermedad IS NOT NULL
),
-- LAG trae la fecha de la ficha anterior de la misma mascota y enfermedad; nuevo = 1 si ahi empieza un caso
marcadas AS (
    SELECT fichas.*,
           CASE WHEN LAG(fecha_hora) OVER w IS NULL
                  OR fecha_hora - LAG(fecha_hora) OVER w > INTERVAL '30 days' THEN 1 ELSE 0 END AS nuevo
    FROM fichas
    WINDOW w AS (PARTITION BY id_mascota, id_enfermedad ORDER BY fecha_hora, id_ficha)
),
-- la suma acumulada de "nuevo" numera los casos de cada mascota y enfermedad
numeradas AS (
    SELECT marcadas.*,
           SUM(nuevo) OVER (PARTITION BY id_mascota, id_enfermedad ORDER BY fecha_hora, id_ficha) AS numero_caso
    FROM marcadas
),
-- un caso por fila, con la fecha y el lugar de su primera ficha y la lista de sus fichas
casos AS (
    SELECT id_mascota, id_enfermedad, numero_caso,
           MIN(fecha_hora) AS inicio,
           (array_agg(nombre_mascota ORDER BY fecha_hora))[1] AS mascota,
           (array_agg(id_tutor ORDER BY fecha_hora))[1] AS id_tutor,
           (array_agg(nombre_tutor ORDER BY fecha_hora))[1] AS tutor,
           (array_agg(punto ORDER BY fecha_hora))[1] AS punto,
           (array_agg(en_domicilio ORDER BY fecha_hora))[1] AS en_domicilio,
           json_agg(json_build_object('id', id_ficha, 'fecha', to_char(fecha_hora, 'YYYY-MM-DD HH24:MI'))
                    ORDER BY fecha_hora) AS fichas
    FROM numeradas
    GROUP BY id_mascota, id_enfermedad, numero_caso
),
-- ST_Contains busca la comuna donde cae cada caso (LIMIT 1 por si el punto queda justo en un limite)
ubicados AS (
    SELECT casos.*, co.id_comuna
    FROM casos
    LEFT JOIN LATERAL (
        SELECT id_comuna FROM "COMUNA" WHERE ST_Contains(geom, casos.punto) LIMIT 1
    ) co ON TRUE
)
SELECT
    COALESCE(u.id_comuna, 0) AS id_comuna,
    COALESCE(co.nombre, 'Sin comuna') AS comuna,
    pr.id_provincia,
    re.id_region,
    u.id_enfermedad,
    e.nombre AS enfermedad,
    u.inicio::date AS dia,
    COUNT(*)::int AS casos,
    -- detalle de cada caso para el mapa (punto, tutor, mascota y fichas)
    json_agg(json_build_object(
        'id_mascota', u.id_mascota, 'mascota', u.mascota,
        'id_tutor', u.id_tutor, 'tutor', u.tutor,
        'lat', round(ST_Y(u.punto)::numeric, 6), 'lng', round(ST_X(u.punto)::numeric, 6), 'en_domicilio', u.en_domicilio,
        'fichas', u.fichas
    ) ORDER BY u.inicio) AS detalle
FROM ubicados u
JOIN "ENFERMEDAD" e ON e.id_enfermedad = u.id_enfermedad
LEFT JOIN "COMUNA" co ON co.id_comuna = u.id_comuna
LEFT JOIN "PROVINCIA" pr ON pr.id_provincia = co.id_provincia
LEFT JOIN "REGION" re ON re.id_region = pr.id_region
GROUP BY COALESCE(u.id_comuna, 0), COALESCE(co.nombre, 'Sin comuna'), pr.id_provincia, re.id_region,
         u.id_enfermedad, e.nombre, u.inicio::date
WITH DATA;

-- indice unico para refrescarla con CONCURRENTLY, y uno por dia para filtrar por fechas
CREATE UNIQUE INDEX idx_mv_vigilancia_unica ON mv_vigilancia_epidemiologica (id_comuna, id_enfermedad, dia);
CREATE INDEX idx_mv_vigilancia_dia ON mv_vigilancia_epidemiologica (dia);

-- se refresca la vista de vigilancia y se guarda cuando fue (la llama el backend a las 03:00 o el admin)
CREATE OR REPLACE FUNCTION fn_refrescar_mv_vigilancia()
RETURNS void AS $$
BEGIN
    REFRESH MATERIALIZED VIEW CONCURRENTLY mv_vigilancia_epidemiologica;
    UPDATE "CONFIGURACION" SET vigilancia_actualizada = CURRENT_TIMESTAMP;
END;
$$ LANGUAGE plpgsql;

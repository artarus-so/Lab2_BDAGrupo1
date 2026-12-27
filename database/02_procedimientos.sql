-- procedimiento 1: se registra una atencion completa en una sola transaccion
CREATE OR REPLACE PROCEDURE sp_registrar_atencion(
    p_id_cita INT,
    p_diagnostico TEXT,
    p_tratamiento TEXT,
    p_id_usuario INT,
    p_medicamentos INT[],
    p_cantidades INT[],
    p_id_vacuna INT,
    -- enfermedad contagiosa del diagnostico: del catalogo, no listada, o ninguna (las dos NULL)
    p_id_enfermedad INT DEFAULT NULL,
    p_enfermedad_otra TEXT DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_id_ficha INT;
    v_id_sede INT;
    v_stock INT;
    v_nombre VARCHAR;
    v_dia DATE;
BEGIN
    -- se revisa que cada medicamento tenga su cantidad
    IF cardinality(p_medicamentos) <> cardinality(p_cantidades) THEN
        RAISE EXCEPTION 'La lista de medicamentos no coincide con las cantidades.';
    END IF;

    -- se puede atender antes de la hora (si el paciente llega antes), pero no una cita de un dia que no ha llegado
    SELECT fecha_hora::date INTO v_dia FROM "CITA_MEDICA" WHERE id_cita = p_id_cita;
    IF v_dia > CURRENT_DATE THEN
        RAISE EXCEPTION 'La cita es del %: solo se pueden atender citas de hoy o de días anteriores.', to_char(v_dia, 'DD-MM-YYYY');
    END IF;

    -- se cierra la ficha abierta de la cita con el diagnostico, el tratamiento, la enfermedad (la revisa el trigger 5)
    -- y el momento real de la atencion
    UPDATE "FICHA_CLINICA"
    SET diagnostico = p_diagnostico,
        tratamiento = p_tratamiento,
        id_enfermedad = p_id_enfermedad,
        enfermedad_otra = p_enfermedad_otra,
        estado = FALSE,
        id_usuario_modificador = p_id_usuario,
        fecha_atencion = LOCALTIMESTAMP
    WHERE id_cita = p_id_cita AND estado = TRUE
    RETURNING id_ficha INTO v_id_ficha;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La cita % no existe o no tiene una ficha abierta.', p_id_cita;
    END IF;

    -- se completa la cita y se guarda su sede
    UPDATE "CITA_MEDICA" SET estado = 'Completada'
    WHERE id_cita = p_id_cita
    RETURNING id_sede INTO v_id_sede;

    -- por cada medicamento: receta (la revisa el trigger 1), revision de stock y descuento
    FOR i IN 1 .. cardinality(p_medicamentos) LOOP
        INSERT INTO "RECETA" (id_ficha, id_medicamento, cantidad_entregada)
        VALUES (v_id_ficha, p_medicamentos[i], p_cantidades[i]);

        -- FOR UPDATE bloquea la fila para que otra atencion no descuente el mismo stock al mismo tiempo
        SELECT inv.stock_actual, m.nombre_comercial INTO v_stock, v_nombre
        FROM "INVENTARIO" inv
        JOIN "MEDICAMENTO" m ON m.id_medicamento = inv.id_medicamento
        WHERE inv.id_sede = v_id_sede AND inv.id_medicamento = p_medicamentos[i]
        FOR UPDATE OF inv;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'El medicamento % no está en el inventario de la sede de la cita.', p_medicamentos[i];
        END IF;

        IF v_stock < p_cantidades[i] THEN
            RAISE EXCEPTION 'Stock insuficiente de %: se piden % y quedan %.', v_nombre, p_cantidades[i], v_stock;
        END IF;

        UPDATE "INVENTARIO"
        SET stock_actual = stock_actual - p_cantidades[i]
        WHERE id_sede = v_id_sede AND id_medicamento = p_medicamentos[i];
    END LOOP;

    -- si se vacuno, se llama al procedimiento 2 dentro de la misma transaccion
    IF p_id_vacuna IS NOT NULL THEN
        CALL sp_aplicar_vacuna(p_id_cita, p_id_vacuna);
    END IF;
END;
$$;

-- procedimiento 2: se aplica una dosis de un plan y, si es la primera, se agendan los refuerzos
CREATE OR REPLACE PROCEDURE sp_aplicar_vacuna(
    p_id_cita INT,
    p_id_vacuna INT
)
LANGUAGE plpgsql
AS $$
DECLARE
    -- %ROWTYPE: variable con la forma de una fila completa de la tabla
    v_cita "CITA_MEDICA"%ROWTYPE;
    v_plan "PLAN_VACUNACION"%ROWTYPE;
    v_dosis_previas INT;
BEGIN
    -- se busca la cita
    SELECT * INTO v_cita FROM "CITA_MEDICA" WHERE id_cita = p_id_cita;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La cita % no existe.', p_id_cita;
    END IF;

    -- se revisa que la cita no este cancelada ni tenga ya esta vacuna
    IF v_cita.estado = 'Cancelada' THEN
        RAISE EXCEPTION 'La cita % está cancelada.', p_id_cita;
    END IF;

    IF EXISTS (SELECT 1 FROM "REGISTRO_VACUNACION" WHERE id_cita = p_id_cita AND id_vacuna = p_id_vacuna) THEN
        RAISE EXCEPTION 'Esta vacuna ya se registró en la cita %.', p_id_cita;
    END IF;

    -- se busca el plan y se revisa que sea de la especie de la mascota
    SELECT p.* INTO v_plan
    FROM "PLAN_VACUNACION" p
    JOIN "MASCOTA" m ON m.id_especie = p.id_especie
    WHERE p.id_vacuna = p_id_vacuna AND m.id_mascota = v_cita.id_mascota;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El plan de vacunación no existe o no es para la especie de la mascota.';
    END IF;

    -- se cuentan las dosis previas para saber cual toca
    SELECT COUNT(*) INTO v_dosis_previas
    FROM "REGISTRO_VACUNACION"
    WHERE id_mascota = v_cita.id_mascota AND id_vacuna = p_id_vacuna;

    IF v_dosis_previas > v_plan.cantidad_refuerzo THEN
        RAISE EXCEPTION 'La mascota ya completó el plan %.', v_plan.nombre_vacuna;
    END IF;

    -- se registra la dosis en la fecha de la cita
    INSERT INTO "REGISTRO_VACUNACION" (id_vacuna, id_mascota, id_cita, fecha_aplicacion, vencimiento_vacuna, numero_refuerzo)
    VALUES (p_id_vacuna, v_cita.id_mascota, p_id_cita,
            v_cita.fecha_hora::date, v_cita.fecha_hora::date + v_plan.dias_refuerzo, v_dosis_previas);

    -- si es la primera dosis, se agenda una cita por refuerzo (generate_series da n = 1, 2...) y a cada una se le crea su ficha
    IF v_dosis_previas = 0 THEN
        WITH nuevas AS (
            INSERT INTO "CITA_MEDICA" (id_mascota, id_sede, id_veterinario, tipo_atencion, fecha_hora, estado)
            SELECT v_cita.id_mascota, v_cita.id_sede, v_cita.id_veterinario, v_cita.tipo_atencion,
                   v_cita.fecha_hora + n * v_plan.dias_refuerzo * INTERVAL '1 day', 'Programada'
            FROM generate_series(1, v_plan.cantidad_refuerzo) AS n
            RETURNING id_cita
        )
        INSERT INTO "FICHA_CLINICA" (id_cita)
        SELECT id_cita FROM nuevas;
    END IF;
END;
$$;

-- procedimiento 3: ruta de visitas a domicilio de un veterinario en un dia
-- se parte en la sede y se va siempre a la visita mas cercana que falte (vecino mas cercano);
-- se guarda el orden en cada cita y la distancia total en RUTA_VISITA
CREATE OR REPLACE PROCEDURE sp_calcular_ruta_visitas(
    p_id_veterinario INT,
    p_fecha DATE
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_actual geometry;
    v_puntos geometry[];
    v_siguiente RECORD;
    v_orden INT := 0;
    v_total FLOAT := 0;
BEGIN
    -- el recorrido empieza en la sede del veterinario
    SELECT s.ubicacion INTO v_actual
    FROM "VETERINARIO" v
    JOIN "SEDE" s ON s.id_sede = v.id_sede
    WHERE v.id_veterinario = p_id_veterinario;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El veterinario % no existe.', p_id_veterinario;
    END IF;
    v_puntos := ARRAY[v_actual];

    -- se borra el orden de un calculo anterior
    UPDATE "CITA_MEDICA" SET orden_visita = NULL
    WHERE id_veterinario = p_id_veterinario AND fecha_hora::date = p_fecha AND orden_visita IS NOT NULL;

    LOOP
        -- la visita sin orden mas cercana al punto actual (::geography mide en metros sobre la Tierra)
        SELECT c.id_cita, t.domicilio, ST_Distance(t.domicilio::geography, v_actual::geography) AS distancia
        INTO v_siguiente
        FROM "CITA_MEDICA" c
        JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
        JOIN "TUTOR" t ON t.id_tutor = m.id_tutor
        WHERE c.id_veterinario = p_id_veterinario
          AND c.fecha_hora::date = p_fecha
          AND c.tipo_atencion = 'Domicilio'
          AND c.estado <> 'Cancelada'
          AND c.orden_visita IS NULL
          AND t.domicilio IS NOT NULL
        ORDER BY distancia, c.fecha_hora
        LIMIT 1;

        EXIT WHEN NOT FOUND;

        v_orden := v_orden + 1;
        v_total := v_total + v_siguiente.distancia;
        UPDATE "CITA_MEDICA" SET orden_visita = v_orden WHERE id_cita = v_siguiente.id_cita;
        v_actual := v_siguiente.domicilio;
        v_puntos := v_puntos || v_actual;
    END LOOP;

    -- se guarda (o se reemplaza) la ruta del dia; ST_MakeLine une los puntos en orden
    INSERT INTO "RUTA_VISITA" (id_veterinario, fecha, cantidad_visitas, distancia_total_m, recorrido, calculada_en)
    VALUES (p_id_veterinario, p_fecha, v_orden, round(v_total::numeric, 1),
            CASE WHEN v_orden > 0 THEN ST_MakeLine(v_puntos) END, CURRENT_TIMESTAMP)
    ON CONFLICT (id_veterinario, fecha) DO UPDATE
    SET cantidad_visitas = EXCLUDED.cantidad_visitas,
        distancia_total_m = EXCLUDED.distancia_total_m,
        recorrido = EXCLUDED.recorrido,
        calculada_en = EXCLUDED.calculada_en;
END;
$$;

-- tiempo que ocupa una cita en la agenda del veterinario: una hora, y a domicilio una hora mas para el traslado
-- (la cobertura es de pocos km, asi que el viaje cabe en esa hora; calcularlo exacto necesitaria un servicio de rutas)
CREATE OR REPLACE FUNCTION fn_duracion_cita(p_tipo VARCHAR)
RETURNS INTERVAL
LANGUAGE sql IMMUTABLE
AS $$
    SELECT CASE WHEN p_tipo = 'Domicilio' THEN INTERVAL '2 hours' ELSE INTERVAL '1 hour' END;
$$;

-- horas libres de un veterinario en un dia para un tipo de atencion: bloques de una hora en la jornada de 09:00 a 18:00
-- que no han pasado y que no se cruzan con otra cita suya (contando el traslado de las visitas a domicilio)
-- p_excluir es la cita que se esta reprogramando, para que no choque consigo misma
CREATE OR REPLACE FUNCTION fn_horas_libres(p_id_veterinario INT, p_fecha DATE, p_tipo VARCHAR DEFAULT 'Sede', p_excluir INT DEFAULT NULL)
RETURNS SETOF TIMESTAMP
LANGUAGE sql STABLE
AS $$
    SELECT bloque
    FROM generate_series(p_fecha + TIME '09:00', p_fecha + TIME '18:00' - fn_duracion_cita(p_tipo), INTERVAL '1 hour') AS bloque
    WHERE bloque > LOCALTIMESTAMP
      AND NOT EXISTS (
        SELECT 1 FROM "CITA_MEDICA" c
        WHERE c.id_veterinario = p_id_veterinario
          AND c.estado <> 'Cancelada'
          AND c.id_cita IS DISTINCT FROM p_excluir
          -- dos intervalos [inicio, fin) se cruzan si cada uno empieza antes de que termine el otro
          AND c.fecha_hora < bloque + fn_duracion_cita(p_tipo)
          AND bloque < c.fecha_hora + fn_duracion_cita(c.tipo_atencion)
      )
    ORDER BY bloque;
$$;

-- funcion de alerta de brote 1: focos activos
-- un foco es el domicilio de un caso reciente con MAS de N casos de la misma enfermedad a menos del radio,
-- en los ultimos dias (radio, dias y N salen de CONFIGURACION)
CREATE OR REPLACE FUNCTION fn_focos_brote()
RETURNS TABLE (id_enfermedad INT, enfermedad VARCHAR, id_mascota INT, punto geometry, casos INT)
LANGUAGE sql STABLE
AS $$
    WITH cfg AS (SELECT * FROM "CONFIGURACION"),
    -- casos recientes: una fila por mascota y enfermedad (en tan pocos dias no puede haber dos casos de la misma mascota)
    -- el lugar es el domicilio del tutor, o la sede si el tutor no lo registro
    recientes AS (
        SELECT DISTINCT ON (m.id_mascota, f.id_enfermedad)
               f.id_enfermedad, m.id_mascota, COALESCE(t.domicilio, s.ubicacion) AS punto
        FROM "FICHA_CLINICA" f
        JOIN "CITA_MEDICA" c ON c.id_cita = f.id_cita
        JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
        JOIN "TUTOR" t ON t.id_tutor = m.id_tutor
        JOIN "SEDE" s ON s.id_sede = c.id_sede
        CROSS JOIN cfg
        WHERE f.id_enfermedad IS NOT NULL
          AND f.estado = FALSE
          AND f.fecha_atencion >= LOCALTIMESTAMP - cfg.brote_dias * INTERVAL '1 day'
        ORDER BY m.id_mascota, f.id_enfermedad, f.fecha_atencion DESC
    )
    -- ST_DWithin cuenta los casos de la misma enfermedad a menos del radio de cada caso
    SELECT r.id_enfermedad, e.nombre, r.id_mascota, r.punto, COUNT(*)::int AS casos
    FROM recientes r
    JOIN recientes otro ON otro.id_enfermedad = r.id_enfermedad
    JOIN "ENFERMEDAD" e ON e.id_enfermedad = r.id_enfermedad
    CROSS JOIN cfg
    WHERE ST_DWithin(otro.punto::geography, r.punto::geography, cfg.brote_radio_m)
    GROUP BY r.id_enfermedad, e.nombre, r.id_mascota, r.punto, cfg.brote_casos
    HAVING COUNT(*) > cfg.brote_casos;
$$;

-- funcion de alerta de brote 2: tutores a notificar
-- tutores con domicilio a menos del radio de un foco, con mascotas de una especie afectada que no tienen
-- ninguna dosis de las vacunas de esa enfermedad (DISTINCT ON deja el foco mas cercano de cada mascota)
CREATE OR REPLACE FUNCTION fn_alerta_brote_tutores()
RETURNS TABLE (id_tutor INT, tutor VARCHAR, correo VARCHAR, id_mascota INT, mascota VARCHAR, especie VARCHAR,
               id_enfermedad INT, enfermedad VARCHAR, casos INT, distancia_m INT)
LANGUAGE sql STABLE
AS $$
    SELECT DISTINCT ON (t.id_tutor, m.id_mascota, fo.id_enfermedad)
           t.id_tutor, t.nombre_tutor, u.email, m.id_mascota, m.nombre_mascota, es.nombre_especie,
           fo.id_enfermedad, fo.enfermedad, fo.casos,
           round(ST_Distance(t.domicilio::geography, fo.punto::geography))::int AS distancia_m
    FROM fn_focos_brote() fo
    CROSS JOIN "CONFIGURACION" cfg
    JOIN "TUTOR" t ON ST_DWithin(t.domicilio::geography, fo.punto::geography, cfg.brote_radio_m)
    JOIN "USUARIO" u ON u.id_usuario = t.id_usuario
    JOIN "MASCOTA" m ON m.id_tutor = t.id_tutor
    JOIN "ESPECIE" es ON es.id_especie = m.id_especie
    JOIN "ENFERMEDAD_ESPECIE" ee ON ee.id_enfermedad = fo.id_enfermedad AND ee.id_especie = m.id_especie
    WHERE NOT EXISTS (
        SELECT 1
        FROM "REGISTRO_VACUNACION" r
        JOIN "ENFERMEDAD_VACUNA" ev ON ev.id_vacuna = r.id_vacuna
        WHERE r.id_mascota = m.id_mascota AND ev.id_enfermedad = fo.id_enfermedad
    )
    ORDER BY t.id_tutor, m.id_mascota, fo.id_enfermedad, distancia_m;
$$;

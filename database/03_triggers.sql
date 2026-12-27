-- trigger 1: se impide recetar un medicamento si la mascota es alergica a su principio activo
CREATE OR REPLACE FUNCTION fn_validar_alergia()
RETURNS TRIGGER AS $$
DECLARE
    v_principio_activo VARCHAR;
    v_id_mascota INT;
    v_alergia_existe INT;
BEGIN
    SELECT principio_activo INTO v_principio_activo
    FROM "MEDICAMENTO" WHERE id_medicamento = NEW.id_medicamento;

    SELECT c.id_mascota INTO v_id_mascota
    FROM "FICHA_CLINICA" f
    JOIN "CITA_MEDICA" c ON f.id_cita = c.id_cita
    WHERE f.id_ficha = NEW.id_ficha;

    SELECT COUNT(*) INTO v_alergia_existe
    FROM "ALERGIA_MASCOTA"
    WHERE id_mascota = v_id_mascota AND principio_activo = v_principio_activo;

    IF v_alergia_existe > 0 THEN
        RAISE EXCEPTION 'Operación denegada: La mascota es alérgica al principio activo %', v_principio_activo;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- se ejecuta antes de guardar cada receta
CREATE TRIGGER trg_verificar_alergia
BEFORE INSERT OR UPDATE ON "RECETA"
FOR EACH ROW
EXECUTE FUNCTION fn_validar_alergia();

-- trigger 2: se guarda en AUDITORIA cada cambio de diagnostico en una ficha cerrada
CREATE OR REPLACE FUNCTION fn_auditar_diagnostico()
RETURNS TRIGGER AS $$
BEGIN
    -- IS DISTINCT FROM compara bien aunque alguno sea NULL
    IF OLD.estado = FALSE AND OLD.diagnostico IS DISTINCT FROM NEW.diagnostico THEN
        INSERT INTO "AUDITORIA" (
            id_ficha,
            diagnostico_anterior,
            diagnostico_nuevo,
            id_usuario_modificador,
            fecha_modificacion
        ) VALUES (
            NEW.id_ficha,
            OLD.diagnostico,
            NEW.diagnostico,
            NEW.id_usuario_modificador,
            CURRENT_TIMESTAMP
        );
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- se ejecuta despues de cada cambio en una ficha
CREATE TRIGGER trg_auditoria_ficha
AFTER UPDATE ON "FICHA_CLINICA"
FOR EACH ROW
EXECUTE FUNCTION fn_auditar_diagnostico();

-- trigger 3: se calcula la zona de cobertura de la sede (circulo del radio en metros alrededor de la sede)
CREATE OR REPLACE FUNCTION fn_calcular_cobertura_sede()
RETURNS TRIGGER AS $$
BEGIN
    -- con ::geography el radio se mide en metros; se vuelve a geometry para guardarlo
    NEW.cobertura := ST_Buffer(NEW.ubicacion::geography, NEW.radio_cobertura_m)::geometry;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- se ejecuta al crear una sede o al cambiar su ubicacion o radio
CREATE TRIGGER trg_cobertura_sede
BEFORE INSERT OR UPDATE OF ubicacion, radio_cobertura_m ON "SEDE"
FOR EACH ROW
EXECUTE FUNCTION fn_calcular_cobertura_sede();

-- trigger 4: se impide agendar una cita a domicilio si el domicilio del tutor esta fuera de la cobertura de la sede
CREATE OR REPLACE FUNCTION fn_validar_cobertura_domicilio()
RETURNS TRIGGER AS $$
DECLARE
    v_domicilio geometry;
    v_cobertura geometry;
    v_sede VARCHAR;
BEGIN
    IF NEW.tipo_atencion <> 'Domicilio' THEN
        RETURN NEW;
    END IF;

    -- en un UPDATE solo se revisa si cambia el tipo, la sede o la mascota (no al completar o al ordenar la ruta)
    IF TG_OP = 'UPDATE' AND OLD.tipo_atencion = NEW.tipo_atencion
       AND OLD.id_sede = NEW.id_sede AND OLD.id_mascota = NEW.id_mascota THEN
        RETURN NEW;
    END IF;

    SELECT t.domicilio INTO v_domicilio
    FROM "MASCOTA" m
    JOIN "TUTOR" t ON t.id_tutor = m.id_tutor
    WHERE m.id_mascota = NEW.id_mascota;

    SELECT cobertura, nombre INTO v_cobertura, v_sede
    FROM "SEDE" WHERE id_sede = NEW.id_sede;

    IF v_domicilio IS NULL THEN
        RAISE EXCEPTION 'El tutor de la mascota no tiene un domicilio registrado para la atención a domicilio.';
    END IF;

    IF NOT ST_Contains(v_cobertura, v_domicilio) THEN
        RAISE EXCEPTION 'El domicilio del tutor está fuera de la zona de cobertura de %.', v_sede;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- se ejecuta antes de guardar cada cita
CREATE TRIGGER trg_cobertura_domicilio
BEFORE INSERT OR UPDATE ON "CITA_MEDICA"
FOR EACH ROW
EXECUTE FUNCTION fn_validar_cobertura_domicilio();

-- trigger 5: la enfermedad contagiosa de una ficha tiene que afectar a la especie de la mascota
CREATE OR REPLACE FUNCTION fn_validar_enfermedad_ficha()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.id_enfermedad IS NOT NULL AND NOT EXISTS (
        SELECT 1
        FROM "CITA_MEDICA" c
        JOIN "MASCOTA" m ON m.id_mascota = c.id_mascota
        JOIN "ENFERMEDAD_ESPECIE" ee ON ee.id_especie = m.id_especie
        WHERE c.id_cita = NEW.id_cita AND ee.id_enfermedad = NEW.id_enfermedad
    ) THEN
        RAISE EXCEPTION 'La enfermedad elegida no afecta a la especie de la mascota.';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- se ejecuta al guardar la enfermedad de una ficha
CREATE TRIGGER trg_enfermedad_ficha
BEFORE INSERT OR UPDATE OF id_enfermedad ON "FICHA_CLINICA"
FOR EACH ROW
EXECUTE FUNCTION fn_validar_enfermedad_ficha();

-- trigger 6: los nombres de enfermedades y los principios activos se guardan en minusculas y sin espacios de sobra,
-- asi "Parvovirus canino" y "  parvovirus Canino " son el mismo y el UNIQUE impide repetirlo
CREATE OR REPLACE FUNCTION fn_normalizar(p_texto TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
AS $$
    SELECT lower(regexp_replace(trim(p_texto), '\s+', ' ', 'g'));
$$;

CREATE OR REPLACE FUNCTION fn_normalizar_nombres()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_TABLE_NAME = 'ENFERMEDAD' THEN
        NEW.nombre := fn_normalizar(NEW.nombre);
    ELSIF TG_TABLE_NAME = 'FICHA_CLINICA' THEN
        NEW.enfermedad_otra := fn_normalizar(NEW.enfermedad_otra);
    ELSE
        -- MEDICAMENTO y ALERGIA_MASCOTA: el trigger 1 compara sus principios activos
        NEW.principio_activo := fn_normalizar(NEW.principio_activo);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_normalizar_enfermedad
BEFORE INSERT OR UPDATE OF nombre ON "ENFERMEDAD"
FOR EACH ROW EXECUTE FUNCTION fn_normalizar_nombres();

CREATE TRIGGER trg_normalizar_enfermedad_otra
BEFORE INSERT OR UPDATE OF enfermedad_otra ON "FICHA_CLINICA"
FOR EACH ROW EXECUTE FUNCTION fn_normalizar_nombres();

CREATE TRIGGER trg_normalizar_medicamento
BEFORE INSERT OR UPDATE OF principio_activo ON "MEDICAMENTO"
FOR EACH ROW EXECUTE FUNCTION fn_normalizar_nombres();

CREATE TRIGGER trg_normalizar_alergia
BEFORE INSERT OR UPDATE OF principio_activo ON "ALERGIA_MASCOTA"
FOR EACH ROW EXECUTE FUNCTION fn_normalizar_nombres();

-- trigger 7: la ubicacion de una sede y el domicilio de un tutor tienen que estar en Chile (dentro de alguna region)
-- los poligonos estan simplificados, por eso se da un margen de unos 2 km (0.02 grados) para la costa y la frontera
CREATE OR REPLACE FUNCTION fn_validar_punto_en_chile()
RETURNS TRIGGER AS $$
DECLARE
    v_punto geometry;
BEGIN
    IF TG_TABLE_NAME = 'SEDE' THEN
        v_punto := NEW.ubicacion;
    ELSE
        v_punto := NEW.domicilio;
    END IF;

    IF v_punto IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "REGION" r WHERE ST_DWithin(r.geom, v_punto, 0.02)) THEN
        RAISE EXCEPTION 'La ubicación marcada está fuera de Chile. Busca la dirección o mueve el marcador a un punto dentro del país.';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_sede_en_chile
BEFORE INSERT OR UPDATE OF ubicacion ON "SEDE"
FOR EACH ROW EXECUTE FUNCTION fn_validar_punto_en_chile();

CREATE TRIGGER trg_domicilio_en_chile
BEFORE INSERT OR UPDATE OF domicilio ON "TUTOR"
FOR EACH ROW EXECUTE FUNCTION fn_validar_punto_en_chile();

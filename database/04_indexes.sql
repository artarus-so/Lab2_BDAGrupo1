-- se acelera la busqueda de citas y fichas de una mascota
CREATE INDEX idx_cita_mascota ON "CITA_MEDICA" ("id_mascota");

-- se acelera la busqueda por fecha (estadisticas de los ultimos 12 meses)
CREATE INDEX idx_cita_fecha_hora ON "CITA_MEDICA" ("fecha_hora");

-- se acelera la agenda de un veterinario en una fecha (disponibilidad)
CREATE INDEX idx_cita_vet_fecha ON "CITA_MEDICA" ("id_veterinario", "fecha_hora");

-- indices espaciales GIST: sin ellos ST_Contains, ST_DWithin y ST_Distance revisarian fila por fila
CREATE INDEX idx_sede_ubicacion ON "SEDE" USING GIST ("ubicacion");
CREATE INDEX idx_sede_cobertura ON "SEDE" USING GIST ("cobertura");
CREATE INDEX idx_tutor_domicilio ON "TUTOR" USING GIST ("domicilio");
CREATE INDEX idx_region_geom ON "REGION" USING GIST ("geom");
CREATE INDEX idx_provincia_geom ON "PROVINCIA" USING GIST ("geom");
CREATE INDEX idx_comuna_geom ON "COMUNA" USING GIST ("geom");
CREATE INDEX idx_ruta_recorrido ON "RUTA_VISITA" USING GIST ("recorrido");

-- las distancias en metros se calculan con ::geography; estos indices sobre la expresion aceleran
-- ST_DWithin(x::geography, ...) de la alerta de brote y el orden por distancia de las sedes cercanas
CREATE INDEX idx_sede_ubicacion_geog ON "SEDE" USING GIST (("ubicacion"::geography));
CREATE INDEX idx_tutor_domicilio_geog ON "TUTOR" USING GIST (("domicilio"::geography));

-- se acelera la busqueda de fichas por enfermedad (vigilancia y alerta de brote)
CREATE INDEX idx_ficha_enfermedad ON "FICHA_CLINICA" ("id_enfermedad");

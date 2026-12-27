-- PostGIS agrega los tipos geometry/geography y las funciones espaciales (ST_*)
CREATE EXTENSION IF NOT EXISTS postgis;

-- roles del sistema: Administrador, Veterinario y Tutor
CREATE TABLE "ROL" (
  "id_rol" SERIAL PRIMARY KEY,
  "nombre_rol" VARCHAR(50) NOT NULL UNIQUE
);

-- especies de mascotas
CREATE TABLE "ESPECIE" (
  "id_especie" SERIAL PRIMARY KEY,
  "nombre_especie" VARCHAR(50) NOT NULL UNIQUE
);

-- enfermedades contagiosas (las crea el admin)
CREATE TABLE "ENFERMEDAD" (
  "id_enfermedad" SERIAL PRIMARY KEY,
  "nombre" VARCHAR(100) NOT NULL UNIQUE
);

-- especies a las que afecta cada enfermedad (el parvovirus canino no es el felino)
CREATE TABLE "ENFERMEDAD_ESPECIE" (
  "id_enfermedad" INT NOT NULL,
  "id_especie" INT NOT NULL,
  PRIMARY KEY ("id_enfermedad", "id_especie"),
  CONSTRAINT "FK_ENFESP_enfermedad" FOREIGN KEY ("id_enfermedad") REFERENCES "ENFERMEDAD"("id_enfermedad") ON DELETE CASCADE,
  CONSTRAINT "FK_ENFESP_especie" FOREIGN KEY ("id_especie") REFERENCES "ESPECIE"("id_especie")
);

-- sedes de la red de clinicas; la cobertura (zona de atencion a domicilio) la calcula el trigger 3
CREATE TABLE "SEDE" (
  "id_sede" SERIAL PRIMARY KEY,
  "nombre" VARCHAR(100) NOT NULL UNIQUE,
  "direccion" VARCHAR(200) NOT NULL,
  "ubicacion" geometry(Point, 4326) NOT NULL,
  "radio_cobertura_m" INT NOT NULL CHECK ("radio_cobertura_m" > 0),
  "cobertura" geometry(Polygon, 4326)
);

-- medicamentos con su principio activo
CREATE TABLE "MEDICAMENTO" (
  "id_medicamento" SERIAL PRIMARY KEY,
  "nombre_comercial" VARCHAR(100) NOT NULL UNIQUE,
  "principio_activo" VARCHAR(100) NOT NULL
);

-- cuentas para ingresar (correo, contrasena y rol)
CREATE TABLE "USUARIO" (
  "id_usuario" SERIAL PRIMARY KEY,
  "id_rol" INT NOT NULL,
  "email" VARCHAR(100) NOT NULL UNIQUE,
  "password_hash" VARCHAR(255) NOT NULL,
  "activo" BOOLEAN DEFAULT TRUE,
  CONSTRAINT "FK_USUARIO_rol" FOREIGN KEY ("id_rol") REFERENCES "ROL"("id_rol")
);

-- perfil de tutor de un usuario
CREATE TABLE "TUTOR" (
  "id_tutor" SERIAL PRIMARY KEY,
  "id_usuario" INT NOT NULL UNIQUE,
  "nombre_tutor" VARCHAR(100) NOT NULL,
  "direccion" VARCHAR(200),
  "domicilio" geometry(Point, 4326),
  CONSTRAINT "FK_TUTOR_usuario" FOREIGN KEY ("id_usuario") REFERENCES "USUARIO"("id_usuario")
);

-- perfil de veterinario de un usuario (trabaja en una sede)
CREATE TABLE "VETERINARIO" (
  "id_veterinario" SERIAL PRIMARY KEY,
  "id_usuario" INT NOT NULL UNIQUE,
  "id_sede" INT NOT NULL,
  "nombre_veterinario" VARCHAR(100) NOT NULL,
  CONSTRAINT "FK_VETERINARIO_usuario" FOREIGN KEY ("id_usuario") REFERENCES "USUARIO"("id_usuario"),
  CONSTRAINT "FK_VETERINARIO_sede" FOREIGN KEY ("id_sede") REFERENCES "SEDE"("id_sede")
);

-- perfil de administrador de un usuario
CREATE TABLE "ADMINISTRADOR" (
  "id_administrador" SERIAL PRIMARY KEY,
  "id_usuario" INT NOT NULL UNIQUE,
  "nombre_administrador" VARCHAR(100) NOT NULL,
  CONSTRAINT "FK_ADMINISTRADOR_usuario" FOREIGN KEY ("id_usuario") REFERENCES "USUARIO"("id_usuario")
);

-- stock de cada medicamento en cada sede
CREATE TABLE "INVENTARIO" (
  "id_inventario" SERIAL PRIMARY KEY,
  "id_sede" INT NOT NULL,
  "id_medicamento" INT NOT NULL,
  "stock_actual" INT NOT NULL CHECK ("stock_actual" >= 0),
  CONSTRAINT "UQ_INVENTARIO_Sede_Med" UNIQUE ("id_sede", "id_medicamento"),
  CONSTRAINT "FK_INVENTARIO_sede" FOREIGN KEY ("id_sede") REFERENCES "SEDE"("id_sede"),
  CONSTRAINT "FK_INVENTARIO_medicamento" FOREIGN KEY ("id_medicamento") REFERENCES "MEDICAMENTO"("id_medicamento")
);

-- mascotas de cada tutor
CREATE TABLE "MASCOTA" (
  "id_mascota" SERIAL PRIMARY KEY,
  "id_especie" INT NOT NULL,
  "id_tutor" INT NOT NULL,
  "nombre_mascota" VARCHAR(100) NOT NULL,
  CONSTRAINT "UQ_MASCOTA_Tutor_Nombre" UNIQUE ("id_tutor", "nombre_mascota"),
  CONSTRAINT "FK_MASCOTA_especie" FOREIGN KEY ("id_especie") REFERENCES "ESPECIE"("id_especie"),
  CONSTRAINT "FK_MASCOTA_tutor" FOREIGN KEY ("id_tutor") REFERENCES "TUTOR"("id_tutor")
);

-- principios activos a los que es alergica una mascota
CREATE TABLE "ALERGIA_MASCOTA" (
  "id_alergia" SERIAL PRIMARY KEY,
  "id_mascota" INT NOT NULL,
  "principio_activo" VARCHAR(100) NOT NULL,
  CONSTRAINT "UQ_ALERMASC_Masco_Princi" UNIQUE ("id_mascota", "principio_activo"),
  CONSTRAINT "FK_ALERGIA_mascota" FOREIGN KEY ("id_mascota") REFERENCES "MASCOTA"("id_mascota")
);

-- citas en sede o a domicilio
CREATE TABLE "CITA_MEDICA" (
  "id_cita" SERIAL PRIMARY KEY,
  "id_mascota" INT NOT NULL,
  "id_sede" INT NOT NULL,
  "id_veterinario" INT NOT NULL,
  "tipo_atencion" VARCHAR(50) NOT NULL CHECK ("tipo_atencion" IN ('Sede', 'Domicilio')),
  "fecha_hora" TIMESTAMP NOT NULL,
  "estado" VARCHAR(20) NOT NULL CHECK ("estado" IN ('Programada', 'Completada', 'Cancelada')),
  -- posicion en la ruta de visitas a domicilio del dia (la escribe el procedimiento 3)
  "orden_visita" INT,
  CONSTRAINT "FK_CITA_mascota" FOREIGN KEY ("id_mascota") REFERENCES "MASCOTA"("id_mascota"),
  CONSTRAINT "FK_CITA_sede" FOREIGN KEY ("id_sede") REFERENCES "SEDE"("id_sede"),
  CONSTRAINT "FK_CITA_veterinario" FOREIGN KEY ("id_veterinario") REFERENCES "VETERINARIO"("id_veterinario")
);

-- ficha de cada cita; estado TRUE = abierta (por atender), FALSE = cerrada
-- si el diagnostico es una enfermedad contagiosa: id_enfermedad (del catalogo) o enfermedad_otra (no listada)
CREATE TABLE "FICHA_CLINICA" (
  "id_ficha" SERIAL PRIMARY KEY,
  "id_cita" INT NOT NULL UNIQUE,
  "diagnostico" TEXT,
  "tratamiento" TEXT,
  "estado" BOOLEAN DEFAULT TRUE,
  "id_usuario_modificador" INT,
  "id_enfermedad" INT,
  "enfermedad_otra" VARCHAR(100),
  -- momento real de la atencion (puede ser antes de la hora de la cita si el paciente llega antes); NULL si esta abierta
  "fecha_atencion" TIMESTAMP,
  CONSTRAINT "CK_FICHA_una_enfermedad" CHECK ("id_enfermedad" IS NULL OR "enfermedad_otra" IS NULL),
  CONSTRAINT "FK_FICHA_cita" FOREIGN KEY ("id_cita") REFERENCES "CITA_MEDICA"("id_cita"),
  CONSTRAINT "FK_FICHA_usuario" FOREIGN KEY ("id_usuario_modificador") REFERENCES "USUARIO"("id_usuario"),
  CONSTRAINT "FK_FICHA_enfermedad" FOREIGN KEY ("id_enfermedad") REFERENCES "ENFERMEDAD"("id_enfermedad")
);

-- medicamentos recetados en una ficha
CREATE TABLE "RECETA" (
  "id_receta" SERIAL PRIMARY KEY,
  "id_ficha" INT NOT NULL,
  "id_medicamento" INT NOT NULL,
  "cantidad_entregada" INT NOT NULL CHECK ("cantidad_entregada" > 0),
  CONSTRAINT "UQ_RECETA_Ficha_Medi" UNIQUE ("id_ficha", "id_medicamento"),
  CONSTRAINT "FK_RECETA_ficha" FOREIGN KEY ("id_ficha") REFERENCES "FICHA_CLINICA"("id_ficha"),
  CONSTRAINT "FK_RECETA_medicamento" FOREIGN KEY ("id_medicamento") REFERENCES "MEDICAMENTO"("id_medicamento")
);

-- planes de vacunacion por especie (la llave se llama id_vacuna)
CREATE TABLE "PLAN_VACUNACION" (
  "id_vacuna" SERIAL PRIMARY KEY,
  "id_especie" INT NOT NULL,
  "nombre_vacuna" VARCHAR(100) NOT NULL,
  "cantidad_refuerzo" INT NOT NULL CHECK ("cantidad_refuerzo" >= 0),
  "dias_refuerzo" INT NOT NULL CHECK ("dias_refuerzo" >= 0),
  CONSTRAINT "UQ_PLANVAC_Esp_Nombre" UNIQUE ("id_especie", "nombre_vacuna"),
  CONSTRAINT "FK_PLAN_especie" FOREIGN KEY ("id_especie") REFERENCES "ESPECIE"("id_especie")
);

-- vacunas que protegen de cada enfermedad (de los planes de las especies afectadas)
CREATE TABLE "ENFERMEDAD_VACUNA" (
  "id_enfermedad" INT NOT NULL,
  "id_vacuna" INT NOT NULL,
  PRIMARY KEY ("id_enfermedad", "id_vacuna"),
  CONSTRAINT "FK_ENFVAC_enfermedad" FOREIGN KEY ("id_enfermedad") REFERENCES "ENFERMEDAD"("id_enfermedad") ON DELETE CASCADE,
  CONSTRAINT "FK_ENFVAC_vacuna" FOREIGN KEY ("id_vacuna") REFERENCES "PLAN_VACUNACION"("id_vacuna") ON DELETE CASCADE
);

-- dosis aplicadas (0 = primera, 1 = primer refuerzo...)
CREATE TABLE "REGISTRO_VACUNACION" (
  "id_registro" SERIAL PRIMARY KEY,
  "id_vacuna" INT NOT NULL,
  "id_mascota" INT NOT NULL,
  "id_cita" INT,
  "fecha_aplicacion" DATE NOT NULL,
  "vencimiento_vacuna" DATE NOT NULL,
  "numero_refuerzo" INT NOT NULL,
  CONSTRAINT "FK_REGVAC_vacuna" FOREIGN KEY ("id_vacuna") REFERENCES "PLAN_VACUNACION"("id_vacuna"),
  CONSTRAINT "FK_REGVAC_mascota" FOREIGN KEY ("id_mascota") REFERENCES "MASCOTA"("id_mascota"),
  CONSTRAINT "FK_REGVAC_cita" FOREIGN KEY ("id_cita") REFERENCES "CITA_MEDICA"("id_cita")
);

-- cambios de diagnostico en fichas cerradas (los escribe el trigger 2)
CREATE TABLE "AUDITORIA" (
  "id_auditoria" SERIAL PRIMARY KEY,
  "id_ficha" INT NOT NULL,
  "diagnostico_anterior" TEXT,
  "diagnostico_nuevo" TEXT,
  "id_usuario_modificador" INT NOT NULL,
  "fecha_modificacion" TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FK_AUDITORIA_ficha" FOREIGN KEY ("id_ficha") REFERENCES "FICHA_CLINICA"("id_ficha")
);

-- division territorial de Chile (poligonos de la BCN, se cargan en 06_territorio.sql)
CREATE TABLE "REGION" (
  "id_region" SERIAL PRIMARY KEY,
  "nombre" VARCHAR(100) NOT NULL UNIQUE,
  "geom" geometry(MultiPolygon, 4326) NOT NULL
);

CREATE TABLE "PROVINCIA" (
  "id_provincia" SERIAL PRIMARY KEY,
  "id_region" INT NOT NULL,
  "nombre" VARCHAR(100) NOT NULL,
  "geom" geometry(MultiPolygon, 4326) NOT NULL,
  CONSTRAINT "UQ_PROVINCIA_Reg_Nombre" UNIQUE ("id_region", "nombre"),
  CONSTRAINT "FK_PROVINCIA_region" FOREIGN KEY ("id_region") REFERENCES "REGION"("id_region")
);

CREATE TABLE "COMUNA" (
  "id_comuna" SERIAL PRIMARY KEY,
  "id_provincia" INT NOT NULL,
  "nombre" VARCHAR(100) NOT NULL,
  "geom" geometry(MultiPolygon, 4326) NOT NULL,
  CONSTRAINT "UQ_COMUNA_Prov_Nombre" UNIQUE ("id_provincia", "nombre"),
  CONSTRAINT "FK_COMUNA_provincia" FOREIGN KEY ("id_provincia") REFERENCES "PROVINCIA"("id_provincia")
);

-- ruta de visitas a domicilio de un veterinario en un dia (la escribe el procedimiento 3)
CREATE TABLE "RUTA_VISITA" (
  "id_ruta" SERIAL PRIMARY KEY,
  "id_veterinario" INT NOT NULL,
  "fecha" DATE NOT NULL,
  "cantidad_visitas" INT NOT NULL,
  "distancia_total_m" NUMERIC(10, 1) NOT NULL,
  "recorrido" geometry(LineString, 4326),
  "calculada_en" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UQ_RUTA_Vet_Fecha" UNIQUE ("id_veterinario", "fecha"),
  CONSTRAINT "FK_RUTA_veterinario" FOREIGN KEY ("id_veterinario") REFERENCES "VETERINARIO"("id_veterinario") ON DELETE CASCADE
);

-- configuracion del sistema (una sola fila); el admin cambia los valores de la alerta de brote
CREATE TABLE "CONFIGURACION" (
  "id" BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK ("id"),
  "brote_radio_m" INT NOT NULL DEFAULT 2000 CHECK ("brote_radio_m" > 0),
  "brote_dias" INT NOT NULL DEFAULT 15 CHECK ("brote_dias" > 0),
  -- hay brote si hay MAS de este numero de casos
  "brote_casos" INT NOT NULL DEFAULT 3 CHECK ("brote_casos" >= 1),
  -- cuando se refresco por ultima vez la vista de vigilancia
  "vigilancia_actualizada" TIMESTAMPTZ
);
INSERT INTO "CONFIGURACION" DEFAULT VALUES;

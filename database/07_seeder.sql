-- pgcrypto permite crear los hash de las contrasenas con crypt()
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- se insertan los roles, especies, sedes, medicamentos e inventario
INSERT INTO "ROL" ("nombre_rol") VALUES
('Administrador'),
('Veterinario'),
('Tutor');

INSERT INTO "ESPECIE" ("nombre_especie") VALUES
('Perro'),
('Gato'),
('Pez'),
('Roedor'),
('Ave');

-- sedes con direccion, ubicacion (ST_MakePoint recibe longitud, latitud) y radio de atencion a domicilio en metros;
-- la cobertura la calcula el trigger 3
INSERT INTO "SEDE" ("nombre", "direccion", "ubicacion", "radio_cobertura_m") VALUES
('Sede Norte', 'Av. Independencia 1500, Independencia', ST_SetSRID(ST_MakePoint(-70.6600, -33.4130), 4326), 6000),
('Sede Centro', 'Av. Libertador Bernardo O''Higgins 1000, Santiago', ST_SetSRID(ST_MakePoint(-70.6530, -33.4440), 4326), 6000),
('Sede Sur', 'Av. Vicuña Mackenna 7110, La Florida', ST_SetSRID(ST_MakePoint(-70.5990, -33.5220), 4326), 6000),
('Sede Puente Alto', 'Av. Concha y Toro 1820, Puente Alto', ST_SetSRID(ST_MakePoint(-70.5760, -33.6110), 4326), 5000),
('Sede Maipú', 'Av. Pajaritos 2200, Maipú', ST_SetSRID(ST_MakePoint(-70.7570, -33.5100), 4326), 5000),
('Sede Viña del Mar', 'Av. Libertad 900, Viña del Mar', ST_SetSRID(ST_MakePoint(-71.5518, -33.0245), 4326), 8000),
('Sede La Serena', 'Av. Francisco de Aguirre 300, La Serena', ST_SetSRID(ST_MakePoint(-71.2489, -29.9045), 4326), 8000),
('Sede Antofagasta', 'Av. Argentina 1950, Antofagasta', ST_SetSRID(ST_MakePoint(-70.3975, -23.6509), 4326), 8000),
('Sede Rancagua', 'Av. Libertador Bernardo O''Higgins 650, Rancagua', ST_SetSRID(ST_MakePoint(-70.7444, -34.1708), 4326), 7000),
('Sede Talca', 'Calle 1 Sur 1200, Talca', ST_SetSRID(ST_MakePoint(-71.6554, -35.4264), 4326), 7000),
('Sede Concepción', 'Av. Paicaví 1100, Concepción', ST_SetSRID(ST_MakePoint(-73.0503, -36.8270), 4326), 8000),
('Sede Temuco', 'Av. Alemania 0450, Temuco', ST_SetSRID(ST_MakePoint(-72.5904, -38.7359), 4326), 7000),
('Sede Puerto Montt', 'Av. Presidente Ibáñez 600, Puerto Montt', ST_SetSRID(ST_MakePoint(-72.9411, -41.4689), 4326), 7000);

INSERT INTO "MEDICAMENTO" ("nombre_comercial", "principio_activo") VALUES
('Meloxivet 15mg', 'Meloxicam'),
('Cefapet 500mg', 'Cefalexina'),
('Apoquel 16mg', 'Oclacitinib'),
('Enroflox 50mg', 'Enrofloxacino'),
('Tramadol Vet 50mg', 'Tramadol');

INSERT INTO "INVENTARIO" ("id_sede", "id_medicamento", "stock_actual") VALUES
(1, 1, 50), (1, 2, 40), (1, 3, 30), (1, 4, 60), (1, 5, 25),
(2, 1, 45), (2, 2, 50), (2, 3, 20), (2, 4, 35), (2, 5, 40),
(3, 1, 60), (3, 2, 30), (3, 3, 45), (3, 4, 50), (3, 5, 30);

-- las sedes nuevas parten con 40 unidades de cada medicamento
INSERT INTO "INVENTARIO" ("id_sede", "id_medicamento", "stock_actual")
SELECT s.id_sede, m.id_medicamento, 40
FROM "SEDE" s CROSS JOIN "MEDICAMENTO" m
WHERE s.id_sede > 3;

-- se insertan los usuarios de prueba (el administrador lo crea el backend con los datos del .env)
INSERT INTO "USUARIO" ("id_rol", "email", "password_hash", "activo") VALUES
(2, 'vet.norte@redvet.cl', crypt('vet123', gen_salt('bf', 10)), TRUE),
(2, 'vet.centro@redvet.cl', crypt('123456', gen_salt('bf', 10)), TRUE),
(2, 'vet.sur@redvet.cl', crypt('123456', gen_salt('bf', 10)), TRUE),
(3, 'carlos.m@gmail.com', crypt('tutor123', gen_salt('bf', 10)), TRUE),
(3, 'lucia.f@gmail.com', crypt('123456', gen_salt('bf', 10)), TRUE),
(3, 'pedro.g@gmail.com', crypt('123456', gen_salt('bf', 10)), TRUE),
(3, 'ana.t@gmail.com', crypt('123456', gen_salt('bf', 10)), TRUE),
(3, 'diego.r@gmail.com', crypt('123456', gen_salt('bf', 10)), TRUE),
(3, 'sofia.v@gmail.com', crypt('123456', gen_salt('bf', 10)), TRUE),
(3, 'mateo.l@gmail.com', crypt('123456', gen_salt('bf', 10)), TRUE);

-- se insertan los perfiles de veterinarios y tutores
INSERT INTO "VETERINARIO" ("id_usuario", "id_sede", "nombre_veterinario") VALUES
(1, 1, 'Dra. Camila Soto'),
(2, 2, 'Dr. Andrés Valdés'),
(3, 3, 'Dra. Valentina Pino');

-- un veterinario por cada sede nueva (contrasena 123456; el hash se calcula una sola vez)
WITH clave AS (SELECT crypt('123456', gen_salt('bf', 10)) AS hash),
nuevos (correo, sede, nombre) AS (VALUES
  ('vet.puentealto@redvet.cl', 'Sede Puente Alto', 'Dr. Martín Aravena'),
  ('vet.maipu@redvet.cl', 'Sede Maipú', 'Dra. Francisca Ibarra'),
  ('vet.vina@redvet.cl', 'Sede Viña del Mar', 'Dr. Ignacio Bravo'),
  ('vet.laserena@redvet.cl', 'Sede La Serena', 'Dra. Paula Cifuentes'),
  ('vet.antofagasta@redvet.cl', 'Sede Antofagasta', 'Dr. Rodrigo Olivares'),
  ('vet.rancagua@redvet.cl', 'Sede Rancagua', 'Dra. Daniela Leiva'),
  ('vet.talca@redvet.cl', 'Sede Talca', 'Dr. Felipe Navarro'),
  ('vet.concepcion@redvet.cl', 'Sede Concepción', 'Dra. Javiera Riquelme'),
  ('vet.temuco@redvet.cl', 'Sede Temuco', 'Dr. Tomás Henríquez'),
  ('vet.puertomontt@redvet.cl', 'Sede Puerto Montt', 'Dra. Carolina Oyarzún')
),
usuarios AS (
  INSERT INTO "USUARIO" ("id_rol", "email", "password_hash", "activo")
  SELECT 2, n.correo, clave.hash, TRUE FROM nuevos n CROSS JOIN clave
  RETURNING id_usuario, email
)
INSERT INTO "VETERINARIO" ("id_usuario", "id_sede", "nombre_veterinario")
SELECT u.id_usuario, s.id_sede, n.nombre
FROM usuarios u
JOIN nuevos n ON n.correo = u.email
JOIN "SEDE" s ON s.nombre = n.sede;

-- tutores con su direccion y domicilio (punto en el mapa)
INSERT INTO "TUTOR" ("id_usuario", "nombre_tutor", "direccion", "domicilio") VALUES
(4, 'Carlos Mendoza', 'Av. Recoleta 2500, Recoleta', ST_SetSRID(ST_MakePoint(-70.6420, -33.4010), 4326)),
(5, 'Lucía Fernández', 'Av. Irarrázaval 3000, Ñuñoa', ST_SetSRID(ST_MakePoint(-70.6000, -33.4540), 4326)),
(6, 'Pedro González', 'Av. Matta 800, Santiago', ST_SetSRID(ST_MakePoint(-70.6420, -33.4580), 4326)),
(7, 'Ana Torres', 'Av. La Florida 9000, La Florida', ST_SetSRID(ST_MakePoint(-70.5800, -33.5400), 4326)),
(8, 'Diego Rojas', 'Av. Macul 4500, Macul', ST_SetSRID(ST_MakePoint(-70.6000, -33.4900), 4326)),
(9, 'Sofía Vargas', 'Av. Providencia 2100, Providencia', ST_SetSRID(ST_MakePoint(-70.6100, -33.4300), 4326)),
(10, 'Mateo Lagos', 'Av. Los Pajaritos 3800, Maipú', ST_SetSRID(ST_MakePoint(-70.7600, -33.5100), 4326));

-- se insertan las mascotas y sus alergias
INSERT INTO "MASCOTA" ("id_especie", "id_tutor", "nombre_mascota") VALUES
(1, 1, 'Firulais'),
(2, 1, 'Michi'),
(1, 2, 'Rex'),
(5, 2, 'Piolín'),
(2, 3, 'Luna'),
(3, 4, 'Nemo'),
(4, 5, 'Hamtaro'),
(1, 5, 'Thor'),
(2, 6, 'Simba'),
(5, 7, 'Kiwi');

INSERT INTO "ALERGIA_MASCOTA" ("id_mascota", "principio_activo") VALUES
(1, 'Meloxicam'),
(3, 'Cefalexina'),
(5, 'Enrofloxacino');

-- se insertan los planes de vacunacion (cantidad_refuerzo = 0 es dosis unica)
INSERT INTO "PLAN_VACUNACION" ("id_especie", "nombre_vacuna", "cantidad_refuerzo", "dias_refuerzo") VALUES
(1, 'Antirrábica Canina', 0, 0),
(1, 'Óctuple Canina', 2, 30),
(2, 'Triple Felina', 1, 21),
(5, 'Viruela Aviar', 1, 15);

-- se insertan las citas: pasadas (completadas o canceladas) y futuras (programadas)
INSERT INTO "CITA_MEDICA" ("id_mascota", "id_sede", "id_veterinario", "tipo_atencion", "fecha_hora", "estado") VALUES
(1, 1, 1, 'Sede', '2025-03-15 10:00:00', 'Completada'),
(2, 2, 2, 'Sede', '2025-05-10 11:00:00', 'Completada'),
(2, 2, 2, 'Sede', '2025-05-31 11:00:00', 'Completada'),
(6, 3, 3, 'Domicilio', '2025-08-20 15:00:00', 'Completada'),

(3, 1, 1, 'Sede', '2025-11-12 09:30:00', 'Completada'),
(5, 2, 2, 'Sede', '2026-01-20 16:00:00', 'Completada'),
(7, 3, 3, 'Sede', '2026-02-14 10:30:00', 'Completada'),
(9, 2, 2, 'Sede', '2026-03-05 12:00:00', 'Cancelada'),
(8, 1, 1, 'Sede', '2026-04-10 14:00:00', 'Completada'),
(1, 1, 1, 'Sede', '2026-06-01 10:00:00', 'Completada'),
(5, 2, 2, 'Sede', '2026-07-15 11:30:00', 'Completada'),
(10, 3, 3, 'Sede', '2026-08-19 15:30:00', 'Completada'),
(3, 1, 1, 'Sede', '2026-10-15 10:00:00', 'Completada'),
(4, 3, 3, 'Sede', '2026-10-20 16:00:00', 'Completada'),
(8, 1, 1, 'Sede', '2026-10-30 11:00:00', 'Completada'),

(4, 3, 3, 'Sede', '2026-11-04 16:00:00', 'Programada'),
(1, 1, 1, 'Sede', '2026-11-05 10:00:00', 'Programada'),
(5, 2, 2, 'Domicilio', '2026-11-06 11:00:00', 'Programada'),
(3, 1, 1, 'Sede', '2026-11-14 10:00:00', 'Programada'),
(9, 2, 2, 'Sede', '2026-11-10 15:00:00', 'Cancelada'),
(3, 1, 1, 'Sede', '2026-12-14 10:00:00', 'Programada');

-- se insertan las fichas: cerradas para las citas atendidas y abiertas para las programadas
INSERT INTO "FICHA_CLINICA" ("id_cita", "diagnostico", "tratamiento", "estado", "id_usuario_modificador") VALUES
(1, 'Control sano para inmunización', 'Vacunación', FALSE, 1),
(2, 'Control sano felino', 'Vacunación', FALSE, 2),
(3, 'Refuerzo inmunológico felino', 'Vacunación y medicación antiparasitaria', FALSE, 2),
(4, 'Infección bacteriana en aletas', 'Cambio de parámetros de agua y reposo', FALSE, 3),
(5, 'Otitis Externa', 'Medicación tópica y limpieza', FALSE, 1),
(6, 'Gastroenteritis aguda', 'Medicación e hidratación', FALSE, 2),
(7, 'Sobrecrecimiento dental', 'Desgaste clínico y dieta blanda con reposo', FALSE, 3),
(9, 'Otitis Externa', 'Medicación antiinflamatoria y reposo', FALSE, 1),
(10, 'Sobrepeso leve', 'Rutina de ejercicio diario y dieta estricta', FALSE, 1),
(11, 'Gastroenteritis aguda', 'Ayuno controlado y reposo en casa', FALSE, 2),
(12, 'Muda de plumas anormal', 'Suplementación vitamínica y reposo luminoso', FALSE, 3),
(13, 'Inmunización activa canina', 'Vacunación y medicación analgésica', FALSE, 1),
(14, 'Chequeo preventivo aviar', 'Vacunación preventiva', FALSE, 3),
(15, 'Control anual preventivo', 'Vacunación de dosis única', FALSE, 1),

(16, NULL, NULL, TRUE, NULL),
(17, NULL, NULL, TRUE, NULL),
(18, NULL, NULL, TRUE, NULL),
(19, NULL, NULL, TRUE, NULL),
(21, NULL, NULL, TRUE, NULL);

-- se insertan las recetas
INSERT INTO "RECETA" ("id_ficha", "id_medicamento", "cantidad_entregada") VALUES
(3, 5, 1),
(5, 3, 2),
(6, 1, 1),
(8, 1, 2),
(12, 5, 1);

-- se insertan las vacunas aplicadas
INSERT INTO "REGISTRO_VACUNACION" ("id_vacuna", "id_mascota", "id_cita", "fecha_aplicacion", "vencimiento_vacuna", "numero_refuerzo") VALUES
(1, 1, 1, '2025-03-15', '2025-03-15', 0),
(3, 2, 2, '2025-05-10', '2025-05-31', 0),
(3, 2, 3, '2025-05-31', '2025-06-21', 1),

(2, 3, 13, '2026-10-15', '2026-11-14', 0),
(4, 4, 14, '2026-10-20', '2026-11-04', 0),
(1, 8, 15, '2026-10-30', '2026-10-30', 0);

-- se corrigen dos diagnosticos de fichas cerradas para que el trigger 2 deje registros en AUDITORIA
UPDATE "FICHA_CLINICA"
SET "diagnostico" = 'Otitis Externa Bilateral Crónica',
    "id_usuario_modificador" = 1
WHERE "id_ficha" = 5;

UPDATE "FICHA_CLINICA"
SET "diagnostico" = 'Sobrepeso moderado con indicación nutricional',
    "id_usuario_modificador" = 1
WHERE "id_ficha" = 9;

-- =====================================================================================
-- datos del Lab 2: enfermedades contagiosas, tutores con domicilio en las zonas de cada sede
-- y tres anos de atenciones con casos de enfermedades (incluye brotes recientes)
-- las fechas son relativas a CURRENT_DATE, asi la vigilancia y la alerta de brote siempre tienen datos recientes;
-- setseed hace que random() de siempre los mismos valores (la carga es reproducible)
-- =====================================================================================
SELECT setseed(0.2026);

-- se agrega un plan de vacunacion contra la tos de las perreras
INSERT INTO "PLAN_VACUNACION" ("id_especie", "nombre_vacuna", "cantidad_refuerzo", "dias_refuerzo") VALUES
(1, 'Bordetella Canina', 0, 0);

-- se insertan las enfermedades contagiosas, sus especies afectadas y las vacunas que las previenen
INSERT INTO "ENFERMEDAD" ("nombre") VALUES
('Parvovirus canino'),
('Moquillo canino'),
('Leptospirosis'),
('Tos de las perreras'),
('Panleucopenia felina'),
('Calicivirus felino'),
('Rinotraqueítis felina'),
('Viruela aviar'),
('Psitacosis');

INSERT INTO "ENFERMEDAD_ESPECIE" ("id_enfermedad", "id_especie")
SELECT e.id_enfermedad, es.id_especie
FROM (VALUES
  ('Parvovirus canino', 'Perro'), ('Moquillo canino', 'Perro'), ('Leptospirosis', 'Perro'),
  ('Tos de las perreras', 'Perro'), ('Panleucopenia felina', 'Gato'), ('Calicivirus felino', 'Gato'),
  ('Rinotraqueítis felina', 'Gato'), ('Viruela aviar', 'Ave'), ('Psitacosis', 'Ave')
) AS v(enfermedad, especie)
JOIN "ENFERMEDAD" e ON e.nombre = fn_normalizar(v.enfermedad)
JOIN "ESPECIE" es ON es.nombre_especie = v.especie;

-- la psitacosis no tiene vacuna, asi que no se le asocia ninguna
INSERT INTO "ENFERMEDAD_VACUNA" ("id_enfermedad", "id_vacuna")
SELECT e.id_enfermedad, p.id_vacuna
FROM (VALUES
  ('Parvovirus canino', 'Óctuple Canina'), ('Moquillo canino', 'Óctuple Canina'), ('Leptospirosis', 'Óctuple Canina'),
  ('Tos de las perreras', 'Bordetella Canina'), ('Panleucopenia felina', 'Triple Felina'),
  ('Calicivirus felino', 'Triple Felina'), ('Rinotraqueítis felina', 'Triple Felina'), ('Viruela aviar', 'Viruela Aviar')
) AS v(enfermedad, vacuna)
JOIN "ENFERMEDAD" e ON e.nombre = fn_normalizar(v.enfermedad)
JOIN "PLAN_VACUNACION" p ON p.nombre_vacuna = v.vacuna;

-- zonas donde viven los tutores generados: alrededor de cada sede (dentro del 85% de su radio, en las direcciones
-- con tierra firme) y tres zonas pequenas con un brote de una enfermedad hace entre "desde" y "hasta" dias
CREATE TEMP TABLE zona (
  id_zona SERIAL, id_sede INT, centro geometry, radio_m INT, az_min INT, az_max INT, tutores INT,
  enfermedad VARCHAR, desde_dias INT, hasta_dias INT
);

INSERT INTO zona (id_sede, centro, radio_m, az_min, az_max, tutores)
SELECT s.id_sede, s.ubicacion, round(s.radio_cobertura_m * 0.85), v.az_min, v.az_max, v.tutores
FROM (VALUES
  ('Sede Norte', 0, 360, 45), ('Sede Centro', 0, 360, 45), ('Sede Sur', 0, 360, 45),
  ('Sede Puente Alto', 0, 360, 35), ('Sede Maipú', 0, 360, 35), ('Sede Viña del Mar', 60, 200, 35),
  ('Sede La Serena', 10, 170, 30), ('Sede Antofagasta', 20, 160, 30), ('Sede Rancagua', 0, 360, 30),
  ('Sede Talca', 0, 360, 30), ('Sede Concepción', 60, 200, 35), ('Sede Temuco', 0, 360, 30),
  ('Sede Puerto Montt', -80, 80, 30)
) AS v(sede, az_min, az_max, tutores)
JOIN "SEDE" s ON s.nombre = v.sede;

INSERT INTO zona (id_sede, centro, radio_m, az_min, az_max, tutores, enfermedad, desde_dias, hasta_dias)
SELECT s.id_sede, ST_SetSRID(ST_MakePoint(v.lng, v.lat), 4326), v.radio_m, 0, 360, v.tutores, v.enfermedad, v.desde, v.hasta
FROM (VALUES
  -- brote activo cerca del domicilio de Carlos Mendoza (Recoleta)
  ('Sede Norte', -70.6420, -33.4010, 700, 7, 'Parvovirus canino', 12, 2),
  -- brote activo en Concepcion
  ('Sede Concepción', -73.0300, -36.8350, 600, 6, 'Panleucopenia felina', 13, 3),
  -- brote antiguo en Puente Alto (ya no genera alerta, pero se ve en el mapa de calor)
  ('Sede Puente Alto', -70.5800, -33.6000, 900, 9, 'Moquillo canino', 160, 120)
) AS v(sede, lng, lat, radio_m, tutores, enfermedad, desde, hasta)
JOIN "SEDE" s ON s.nombre = v.sede;

-- puntos candidatos: ST_Project avanza una distancia (sqrt reparte parejo en el area) en un rumbo al azar;
-- se generan de sobra porque despues se descartan los que caen en el mar (fuera de toda comuna)
CREATE TEMP TABLE candidato AS
SELECT z.*, g.i,
       ST_Project(z.centro::geography, z.radio_m * sqrt(0.02 + 0.98 * random()),
                  radians(z.az_min + random() * (z.az_max - z.az_min)))::geometry AS punto
FROM zona z
CROSS JOIN LATERAL generate_series(1, ceil(z.tutores * 1.6)::int) AS g(i);

-- (los valores al azar de cada fila se calculan como columnas: un generate_series(random()) suelto se evaluaria una sola vez)
CREATE TEMP TABLE nuevo_tutor AS
SELECT row_number() OVER (ORDER BY id_zona, i) AS n, x.*, 1 + floor(random() * 2.2)::int AS mascotas
FROM (
  SELECT c.*, co.nombre AS comuna, row_number() OVER (PARTITION BY c.id_zona ORDER BY c.i) AS orden
  FROM candidato c
  JOIN LATERAL (SELECT nombre FROM "COMUNA" WHERE ST_Contains(geom, c.punto) LIMIT 1) co ON TRUE
) x
WHERE x.orden <= x.tutores;

-- usuarios y perfiles de los tutores generados (contrasena 123456)
WITH clave AS (SELECT crypt('123456', gen_salt('bf', 10)) AS hash)
INSERT INTO "USUARIO" ("id_rol", "email", "password_hash", "activo")
SELECT 3, 'tutor' || nt.n || '@correo.cl', clave.hash, TRUE
FROM nuevo_tutor nt CROSS JOIN clave
ORDER BY nt.n;

INSERT INTO "TUTOR" ("id_usuario", "nombre_tutor", "direccion", "domicilio")
SELECT u.id_usuario,
       (ARRAY['Javiera','Matías','Catalina','Benjamín','Fernanda','Vicente','Antonia','Joaquín','Martina','Tomás',
              'Isidora','Agustín','Florencia','Cristóbal','Josefa','Felipe','Trinidad','Ignacio','Constanza','Sebastián',
              'Daniela','Nicolás','Camila','Francisco','Valentina','Gabriel','Paula','Maximiliano','Carolina','Rodrigo'])[1 + nt.n % 30]
       || ' ' ||
       (ARRAY['González','Muñoz','Rojas','Díaz','Pérez','Soto','Contreras','Silva','Martínez','Sepúlveda',
              'Morales','Rodríguez','López','Fuentes','Hernández','Torres','Araya','Flores','Espinoza','Valenzuela',
              'Castillo','Tapia','Reyes','Gutiérrez','Castro','Pizarro','Álvarez','Vásquez','Sánchez','Fernández',
              'Ramírez','Carrasco','Gómez','Cortés','Herrera','Núñez','Jara','Vergara','Rivera','Figueroa'])[1 + (nt.n * 7) % 40],
       (ARRAY['Los Aromos','Las Acacias','Los Olmos','El Roble','Los Castaños','Las Camelias','Los Alerces','Lo Ovalle',
              'San Martín','O''Higgins','Prat','Bulnes','Carrera','Freire','Balmaceda','Los Carrera','Manuel Montt',
              'Pedro de Valdivia','Las Rosas','Los Pinos'])[1 + (nt.n * 3) % 20]
       || ' ' || (100 + (nt.n * 137) % 2900) || ', ' || nt.comuna,
       nt.punto
FROM nuevo_tutor nt
JOIN "USUARIO" u ON u.email = 'tutor' || nt.n || '@correo.cl';

-- mascotas de los tutores generados (1 a 3); en las zonas con brote la primera es de la especie afectada
CREATE TEMP TABLE nueva_mascota AS
SELECT nt.n, nt.k, nt.id_zona, nt.id_sede, nt.enfermedad AS enfermedad_zona, nt.desde_dias, nt.hasta_dias,
       CASE
         WHEN nt.k = 1 AND nt.enfermedad IS NOT NULL THEN
           (SELECT es.nombre_especie FROM "ENFERMEDAD" e
            JOIN "ENFERMEDAD_ESPECIE" ee ON ee.id_enfermedad = e.id_enfermedad
            JOIN "ESPECIE" es ON es.id_especie = ee.id_especie
            WHERE e.nombre = fn_normalizar(nt.enfermedad) LIMIT 1)
         WHEN nt.r < 0.50 THEN 'Perro'
         WHEN nt.r < 0.85 THEN 'Gato'
         WHEN nt.r < 0.92 THEN 'Ave'
         WHEN nt.r < 0.97 THEN 'Roedor'
         ELSE 'Pez'
       END AS especie,
       (ARRAY['Toby','Luna','Max','Kira','Rocky','Nala','Bruno','Mía','Coco','Lola','Simón','Maya','Zeus','Canela',
              'Oliver','Frida','Rocco','Chispa','Tom','Pelusa','Milo','Bella','Jack','Lucas','Princesa','Tango',
              'Manchas','Pancho','Negrita','Bobby','Copito','Kiwi','Lucky','Sasha','Duque','Nina','Thor','Chloe',
              'Benito','Pirata'])[1 + (nt.n * 5 + nt.k * 11) % 40] AS nombre
FROM (SELECT nuevo_tutor.*, k, random() AS r
      FROM nuevo_tutor CROSS JOIN LATERAL generate_series(1, mascotas) AS k) nt;

INSERT INTO "MASCOTA" ("id_especie", "id_tutor", "nombre_mascota")
SELECT es.id_especie, t.id_tutor, nm.nombre
FROM nueva_mascota nm
JOIN "USUARIO" u ON u.email = 'tutor' || nm.n || '@correo.cl'
JOIN "TUTOR" t ON t.id_usuario = u.id_usuario
JOIN "ESPECIE" es ON es.nombre_especie = nm.especie
ORDER BY nm.n, nm.k;

-- se guarda el id de cada mascota generada junto a su zona y su sede
CREATE TEMP TABLE mascota_generada AS
SELECT m.id_mascota, m.id_especie, nm.*,
       1 + floor(random() * 4)::int AS visitas,
       CASE WHEN random() < 0.2 THEN 2 WHEN random() < 0.6 THEN 1 ELSE 0 END AS episodios
FROM nueva_mascota nm
JOIN "USUARIO" u ON u.email = 'tutor' || nm.n || '@correo.cl'
JOIN "TUTOR" t ON t.id_usuario = u.id_usuario
JOIN "MASCOTA" m ON m.id_tutor = t.id_tutor AND m.nombre_mascota = nm.nombre;

-- cerca de la mitad de las mascotas tiene la primera dosis de cada plan de su especie
-- (las de las zonas con brote no, por eso se enfermaron)
INSERT INTO "REGISTRO_VACUNACION" ("id_vacuna", "id_mascota", "id_cita", "fecha_aplicacion", "vencimiento_vacuna", "numero_refuerzo")
SELECT v.id_vacuna, v.id_mascota, NULL, v.dia, v.dia + v.dias_refuerzo, 0
FROM (
  SELECT p.id_vacuna, p.dias_refuerzo, mg.id_mascota, CURRENT_DATE - (30 + floor(random() * 700))::int AS dia
  FROM mascota_generada mg
  JOIN "PLAN_VACUNACION" p ON p.id_especie = mg.id_especie
  WHERE mg.enfermedad_zona IS NULL AND random() < 0.5
) v;

-- atenciones generadas: primero se arman en una tabla temporal y despues se insertan como citas y fichas
CREATE TEMP TABLE atencion (
  id_mascota INT, id_sede INT, fecha_hora TIMESTAMP, diagnostico TEXT, tratamiento TEXT,
  id_enfermedad INT, enfermedad_otra VARCHAR, receta BOOLEAN
);

-- controles comunes sin enfermedad contagiosa (1 a 4 por mascota en los ultimos 3 anos)
INSERT INTO atencion
SELECT mg.id_mascota, mg.id_sede,
       CURRENT_DATE - (1 + floor(random() * 1095))::int + make_interval(hours => 9 + floor(random() * 9)::int),
       d.diagnostico, d.tratamiento, NULL, NULL, random() < 0.3
FROM mascota_generada mg
CROSS JOIN LATERAL generate_series(1, mg.visitas) AS g(i)
CROSS JOIN LATERAL (
  SELECT (ARRAY['Control sano','Otitis externa','Dermatitis alérgica','Gastroenteritis leve','Sobrepeso',
                'Herida superficial','Conjuntivitis'])[1 + floor(random() * 7)::int] AS clave
  -- el g.i dentro del lateral hace que se elija un diagnostico distinto por fila
  WHERE g.i > 0
) e
JOIN (VALUES
  ('Control sano', 'Control sano', 'Control preventivo y desparasitación'),
  ('Otitis externa', 'Otitis externa', 'Limpieza y gotas óticas'),
  ('Dermatitis alérgica', 'Dermatitis alérgica', 'Antihistamínico y champú medicado'),
  ('Gastroenteritis leve', 'Gastroenteritis leve', 'Dieta blanda e hidratación'),
  ('Sobrepeso', 'Sobrepeso', 'Plan de alimentación y ejercicio'),
  ('Herida superficial', 'Herida superficial', 'Limpieza y curación'),
  ('Conjuntivitis', 'Conjuntivitis', 'Colirio antibiótico')
) AS d(clave, diagnostico, tratamiento) ON d.clave = e.clave;

-- casos de enfermedades contagiosas fuera de las zonas con brote: 0, 1 o 2 por mascota, hasta hace 16 dias;
-- cada caso tiene de 1 a 3 fichas separadas por 5 a 20 dias (los controles del mismo caso, a menos de 30 dias)
CREATE TEMP TABLE episodio AS
SELECT mg.id_mascota, mg.id_sede, enf.ids[1 + floor(random() * cardinality(enf.ids))::int] AS id_enfermedad,
       CURRENT_DATE - (16 + floor(random() * 1080))::int AS inicio,
       1 + floor(random() * 3)::int AS fichas,
       5 + floor(random() * 16)::int AS separacion
FROM mascota_generada mg
JOIN (SELECT id_especie, array_agg(id_enfermedad ORDER BY id_enfermedad) AS ids
      FROM "ENFERMEDAD_ESPECIE" GROUP BY id_especie) enf ON enf.id_especie = mg.id_especie
CROSS JOIN LATERAL generate_series(1, mg.episodios) AS g(i)
WHERE mg.enfermedad_zona IS NULL;

-- casos de las zonas con brote: la primera mascota de cada tutor, entre "desde" y "hasta" dias atras
INSERT INTO episodio
SELECT mg.id_mascota, mg.id_sede, e.id_enfermedad,
       CURRENT_DATE - (mg.hasta_dias + floor(random() * (mg.desde_dias - mg.hasta_dias + 1)))::int,
       1 + floor(random() * 2)::int,
       4 + floor(random() * 4)::int
FROM mascota_generada mg
JOIN "ENFERMEDAD" e ON e.nombre = fn_normalizar(mg.enfermedad_zona)
WHERE mg.k = 1;

-- fichas de cada caso: la primera confirma la enfermedad y las siguientes son controles (nunca en el futuro)
INSERT INTO atencion
SELECT ep.id_mascota, ep.id_sede,
       ep.inicio + (g.i - 1) * ep.separacion + make_interval(hours => 9 + floor(random() * 9)::int),
       CASE WHEN g.i = 1 THEN upper(left(e.nombre, 1)) || substr(e.nombre, 2) ELSE 'Control de ' || e.nombre END,
       CASE WHEN g.i = 1 THEN 'Aislamiento, hidratación y tratamiento de soporte' ELSE 'Seguimiento del tratamiento' END,
       ep.id_enfermedad, NULL, g.i = 1 AND random() < 0.4
FROM episodio ep
JOIN "ENFERMEDAD" e ON e.id_enfermedad = ep.id_enfermedad
CROSS JOIN LATERAL generate_series(1, ep.fichas) AS g(i)
WHERE ep.inicio + (g.i - 1) * ep.separacion < CURRENT_DATE;

-- algunas enfermedades contagiosas que no estan en el catalogo ("Otra"), para la lista de no listadas
INSERT INTO atencion
SELECT mg.id_mascota, mg.id_sede,
       CURRENT_DATE - (1 + floor(random() * 120))::int + make_interval(hours => 9 + floor(random() * 9)::int),
       v.nombre, v.tratamiento, NULL, v.nombre, FALSE
FROM (SELECT * FROM mascota_generada WHERE especie IN ('Perro', 'Gato') AND enfermedad_zona IS NULL
      ORDER BY id_mascota LIMIT 14) mg
JOIN (VALUES
  ('Perro', 'Sarna sarcóptica', 'Ivermectina y baños medicados'),
  ('Gato', 'Tiña', 'Antifúngico oral y tópico')
) AS v(especie, nombre, tratamiento) ON v.especie = mg.especie;

-- se insertan las citas (completadas) y sus fichas cerradas; DISTINCT ON evita dos citas de una mascota a la misma hora
-- un 30% es a domicilio (los domicilios generados estan dentro de la cobertura, el trigger 4 lo revisa igual)
CREATE TEMP TABLE atencion_unica AS
SELECT DISTINCT ON (a.id_mascota, a.fecha_hora) a.*, random() < 0.3 AS a_domicilio
FROM atencion a
ORDER BY a.id_mascota, a.fecha_hora, a.id_enfermedad NULLS LAST;

WITH citas AS (
  INSERT INTO "CITA_MEDICA" ("id_mascota", "id_sede", "id_veterinario", "tipo_atencion", "fecha_hora", "estado")
  SELECT a.id_mascota, a.id_sede, v.id_veterinario, CASE WHEN a.a_domicilio THEN 'Domicilio' ELSE 'Sede' END,
         a.fecha_hora, 'Completada'
  FROM atencion_unica a
  JOIN "VETERINARIO" v ON v.id_sede = a.id_sede
  ORDER BY a.fecha_hora
  RETURNING id_cita, id_mascota, fecha_hora, id_veterinario
)
INSERT INTO "FICHA_CLINICA" ("id_cita", "diagnostico", "tratamiento", "estado", "id_usuario_modificador", "id_enfermedad", "enfermedad_otra")
SELECT c.id_cita, a.diagnostico, a.tratamiento, FALSE, v.id_usuario, a.id_enfermedad, a.enfermedad_otra
FROM citas c
JOIN atencion_unica a ON a.id_mascota = c.id_mascota AND a.fecha_hora = c.fecha_hora
JOIN "VETERINARIO" v ON v.id_veterinario = c.id_veterinario;

-- recetas de parte de las atenciones generadas (las mascotas generadas no tienen alergias)
INSERT INTO "RECETA" ("id_ficha", "id_medicamento", "cantidad_entregada")
SELECT f.id_ficha, 1 + floor(random() * 5)::int, 1 + floor(random() * 2)::int
FROM atencion_unica a
JOIN "CITA_MEDICA" c ON c.id_mascota = a.id_mascota AND c.fecha_hora = a.fecha_hora
JOIN "FICHA_CLINICA" f ON f.id_cita = c.id_cita
WHERE a.receta;

-- citas programadas para la ruta de visitas: manana la Dra. Camila Soto (Sede Norte) tiene 4 visitas a domicilio
-- (cada una ocupa su hora y la siguiente por el traslado, asi que van cada dos horas)
-- y la Sede Viña del Mar tiene todas sus horas ocupadas (sale sin horas en las sedes cercanas)
CREATE TEMP TABLE programada AS
SELECT mg.id_mascota, mg.id_sede, 'Domicilio' AS tipo,
       CURRENT_DATE + 1 + make_interval(hours => (ARRAY[9, 11, 13, 15])[row_number() OVER (ORDER BY mg.n)]) AS fecha_hora
FROM (SELECT DISTINCT ON (n) * FROM mascota_generada
      WHERE id_sede = 1 AND enfermedad_zona IS NULL ORDER BY n, k) mg
ORDER BY mg.n
LIMIT 4;

INSERT INTO programada
SELECT mg.id_mascota, mg.id_sede, 'Sede', CURRENT_DATE + 1 + make_interval(hours => 8 + row_number() OVER (ORDER BY mg.id_mascota)::int)
FROM (SELECT mg.* FROM mascota_generada mg JOIN "SEDE" s ON s.id_sede = mg.id_sede
      WHERE s.nombre = 'Sede Viña del Mar' ORDER BY mg.id_mascota LIMIT 9) mg;

WITH citas AS (
  INSERT INTO "CITA_MEDICA" ("id_mascota", "id_sede", "id_veterinario", "tipo_atencion", "fecha_hora", "estado")
  SELECT p.id_mascota, p.id_sede, v.id_veterinario, p.tipo, p.fecha_hora, 'Programada'
  FROM programada p
  JOIN "VETERINARIO" v ON v.id_sede = p.id_sede
  RETURNING id_cita
)
INSERT INTO "FICHA_CLINICA" ("id_cita") SELECT id_cita FROM citas;

-- las fichas cerradas de los datos de prueba se atendieron a la hora de su cita
UPDATE "FICHA_CLINICA" f
SET fecha_atencion = c.fecha_hora
FROM "CITA_MEDICA" c
WHERE c.id_cita = f.id_cita AND f.estado = FALSE;

-- se refrescan las vistas con los datos recien insertados
REFRESH MATERIALIZED VIEW mv_estadisticas_atencion;
SELECT fn_refrescar_mv_vigilancia();

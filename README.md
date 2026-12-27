# Red de Clínicas Veterinarias

Grupo 1 · Laboratorio 2 · Base de Datos Avanzadas 2-2026.

Sistema para una red de clínicas veterinarias con varias sedes: tutores, mascotas, veterinarios, citas (en sede o a
domicilio), fichas clínicas, vacunas e inventario de farmacia. El Laboratorio 2 le agrega el componente espacial con
**PostGIS**: la ubicación de cada sede y su zona de atención a domicilio, el domicilio de los tutores, las sedes más
cercanas con horas libres, la ruta de visitas del veterinario, un mapa de calor de enfermedades contagiosas por
región, provincia y comuna, y la alerta de brote.

## Tecnologías y arquitectura

```text
Frontend   React 19 + Vite 7 + Leaflet (mapas)                    http://localhost:5173
   ↓ HTTP + JSON / GeoJSON + token JWT
Backend    Node.js 20 + Express 5 (API REST)                      http://localhost:3000/api
   ↓ SQL con el driver pg (sin ORM)            ↘ Nominatim (dirección → coordenadas)
Base       PostgreSQL 15 + PostGIS 3.4 (procedimientos, triggers, índices GIST y vistas materializadas)
```

El backend está ordenado en capas: `routes → controllers → services → repositories`. Docker Compose levanta las tres
partes con un solo comando.

**Datos espaciales:** SRID 4326, distancias en metros con `::geography`, índices GIST y la API recibe y devuelve
GeoJSON. Los polígonos de regiones, provincias y comunas vienen de la Biblioteca del Congreso Nacional (BCN).

**Necesita internet** para el mapa base (Esri) y la búsqueda de direcciones (Nominatim). Sin internet, el resto
funciona y la ubicación se marca con un clic en el mapa.

## Instalación y despliegue

Requisito: **Docker** con Docker Compose.

1. Clonar el repositorio:

   ```bash
   git clone https://github.com/artarus-so/Lab2_BDAGrupo1.git
   cd Lab2_BDAGrupo1
   ```

2. Crear el archivo de configuración a partir del ejemplo:

   ```bash
   cp backend/.env.example backend/.env
   ```

   En Windows (cmd): `copy backend\.env.example backend\.env`.

3. Opcional: editar en `backend/.env` la cuenta de administrador (`ADMIN_NOMBRE`, `ADMIN_CORREO`, `ADMIN_PASSWORD`) y
   `JWT_SECRET`. Los valores de ejemplo funcionan.

4. Levantar el sistema:

   ```bash
   docker compose up --build -d
   ```

5. Esperar unos 30 segundos mientras se crea la base de datos y abrir **http://localhost:5173**.

> La cuenta de administrador se crea solo la primera vez que se inicia el sistema, con los datos de `backend/.env`.
> Cambiar el `.env` después no la modifica.

| Comando | Qué hace |
|---|---|
| `docker compose down` | Detiene el sistema y conserva los datos |
| `docker compose up -d` | Lo vuelve a iniciar con los mismos datos |
| `docker compose down -v` | Detiene el sistema y borra la base de datos; al iniciarlo otra vez se recrea con los datos de prueba |

## Cuentas de prueba

| Correo | Contraseña | Rol |
|---|---|---|
| `admin@redvet.cl` | `admin123` | Administrador (el de `backend/.env`) |
| `vet.norte@redvet.cl` | `vet123` | Veterinario, Sede Norte |
| `vet.centro@redvet.cl`, `vet.sur@redvet.cl`, `vet.puentealto@redvet.cl`, `vet.maipu@redvet.cl`, `vet.vina@redvet.cl`, `vet.laserena@redvet.cl`, `vet.antofagasta@redvet.cl`, `vet.rancagua@redvet.cl`, `vet.talca@redvet.cl`, `vet.concepcion@redvet.cl`, `vet.temuco@redvet.cl`, `vet.puertomontt@redvet.cl` | `123456` | Veterinario, sede de su nombre |
| `carlos.m@gmail.com` | `tutor123` | Tutor |
| `lucia.f@gmail.com`, `pedro.g@gmail.com`, `ana.t@gmail.com`, `diego.r@gmail.com`, `sofia.v@gmail.com`, `mateo.l@gmail.com` | `123456` | Tutor |
| `tutor1@correo.cl` … `tutor477@correo.cl` | `123456` | Tutor |

## API

Todas las rutas empiezan con `http://localhost:3000/api`. Salvo el ingreso, el registro y la búsqueda de direcciones,
todas piden el encabezado `Authorization: Bearer <token>`.

**Reglas comunes:**

- `GET /recurso` lista y `GET /recurso/:id` trae uno. `POST` crea, `PATCH /:id` modifica y `DELETE /:id` borra.
- Las listas aceptan paginación: `?pagina=2&limite=10` (sin `limite` devuelven todo).
- Los errores se responden como `{ "error": "mensaje" }`: 400 dato inválido, 401 sin sesión, 403 sin permiso,
  404 no encontrado y 409 conflicto (por ejemplo, un correo repetido o una hora ya ocupada).
- El tutor solo recibe lo de sus mascotas. El veterinario solo trabaja sobre sus propias citas.
- Los puntos se envían y se reciben en GeoJSON, con la longitud primero: `{ "type": "Point", "coordinates": [-70.65, -33.45] }`.
  Se rechazan los puntos fuera de Chile.

### Ingreso y registro

`POST /auth/login`

```json
{ "correo": "admin@redvet.cl", "password": "admin123" }
```

Responde con el token y los datos del usuario:

```json
{ "token": "eyJhbGciOiJIUzI1Ni...", "usuario": { "id": 498, "nombre": "Administrador General", "correo": "admin@redvet.cl", "rol": "Administrador", "id_tutor": null, "id_veterinario": null, "id_sede": null } }
```

`POST /auth/registro` crea una cuenta de tutor con su domicilio y responde igual que el login:

```json
{
  "nombre": "Marta Ríos", "correo": "marta@gmail.com", "password": "marta123",
  "direccion": "Av. Matta 500, Santiago",
  "domicilio": { "type": "Point", "coordinates": [-70.645, -33.462] }
}
```

### Rutas

Los recursos básicos siguen las reglas comunes: `/especies`, `/sedes`, `/medicamentos`, `/inventario`, `/tutores`,
`/administradores`, `/veterinarios`, `/roles`, `/mascotas`, `/alergias`, `/citas`, `/fichas`, `/recetas`,
`/planes-vacunacion`, `/vacunaciones`, `/enfermedades`, `/auditoria` y `/estadisticas`. Las rutas especiales son:

| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /geocodificar?direccion=` | Pública | Busca una dirección en Chile y devuelve hasta 5 resultados en GeoJSON |
| `POST /atenciones` | Veterinario y administrador | **Procedimiento 1.** Atiende una cita: cierra la ficha, guarda la enfermedad contagiosa, crea las recetas y descuenta el inventario |
| `POST /vacunaciones` | Veterinario y administrador | **Procedimiento 2.** Registra una dosis y agenda los refuerzos |
| `GET /veterinarios/:id/disponibilidad?fecha=&tipo=` | Todos | Horas libres del veterinario ese día. `tipo` es `Sede` (por defecto) o `Domicilio`: una visita a domicilio ocupa también la hora siguiente por el traslado |
| `PATCH /citas/:id/cancelar` | Veterinario y administrador | Cancela una cita programada |
| `GET /sedes/cercanas?lat=&lng=&fecha=&tipo=` | Todos | Sedes ordenadas por distancia, con sus horas libres ese día para el tipo de atención; las 5 más cercanas con horas libres vienen como `destacada` |
| `GET /tutores/me` · `PATCH /tutores/me/domicilio` | Tutor | Ve o cambia su dirección y domicilio |
| `POST /veterinarios/:id/ruta` | Veterinario (la suya) y administrador | **Procedimiento 3.** Calcula la ruta de visitas a domicilio del día |
| `GET /vigilancia` · `GET /vigilancia/comunas?desde=&hasta=&enfermedades=` | Administrador | Casos de la vista materializada, por punto o por comuna, para el mapa de calor |
| `POST /vigilancia/refrescar` | Administrador | Refresca a mano la vista de vigilancia |
| `GET /alertas/brote` | Administrador | Focos de brote activos y tutores a avisar |
| `GET /alertas/mis-alertas` | Tutor | Sus alertas de brote (se muestran al ingresar) |
| `GET /configuracion` · `PUT /configuracion` | Administrador | Radio, días y cantidad de casos que definen un brote |

### Ejemplos de respuesta

`GET /sedes/cercanas?lat=-33.401&lng=-70.642&fecha=2027-03-01` (se muestra la primera de la lista):

```json
{ "type": "FeatureCollection", "features": [
  { "type": "Feature", "geometry": { "type": "Point", "coordinates": [-70.66, -33.413] },
    "properties": { "id": 1, "nombre": "Sede Norte", "direccion": "Av. Independencia 1500, Independencia",
      "radio_cobertura_m": 6000, "distancia_m": 2139, "horas_libres": 1, "cubre_domicilio": true, "destacada": true } }
] }
```

`POST /veterinarios/1/ruta` con `{ "fecha": "2027-03-01" }` (se muestran la sede y la primera visita; el último
elemento es el recorrido como `LineString`):

```json
{ "type": "FeatureCollection", "fecha": "2027-03-01", "cantidad_visitas": 4, "distancia_total_m": 15226.4,
  "features": [
    { "type": "Feature", "geometry": { "type": "Point", "coordinates": [-70.66, -33.413] },
      "properties": { "tipo": "sede", "nombre": "Sede Norte", "direccion": "Av. Independencia 1500, Independencia" } },
    { "type": "Feature", "geometry": { "type": "Point", "coordinates": [-70.673984402, -33.416958298] },
      "properties": { "tipo": "visita", "orden": 1, "id_cita": 3251, "hora": "15:00", "estado": "Programada",
        "mascota": "Kiwi", "tutor": "Fernanda Sánchez", "direccion": "Carrera 648, Independencia", "tramo_m": 1373 } }
] }
```

`GET /vigilancia/comunas?desde=2026-01-01&hasta=2026-12-31` (polígono acortado):

```json
{ "type": "FeatureCollection", "features": [
  { "type": "Feature", "geometry": { "type": "MultiPolygon", "coordinates": [[[[-70.4875, -33.5434], [-70.5041, -33.5465], "..."]]] },
    "properties": { "id": 116, "comuna": "Puente Alto", "casos": 22 } }
] }
```

`GET /alertas/brote` (un foco y un tutor):

```json
{ "configuracion": { "brote_radio_m": 2000, "brote_dias": 15, "brote_casos": 3, "vigilancia_actualizada": "2027-03-01T03:00:00.000Z" },
  "focos": { "type": "FeatureCollection", "features": [
    { "type": "Feature", "geometry": { "type": "Point", "coordinates": [-73.032424, -36.835012] },
      "properties": { "id_enfermedad": 5, "enfermedad": "Panleucopenia felina", "id_mascota": 795, "casos": 6 } } ] },
  "tutores": [
    { "id_tutor": 479, "tutor": "Camila Castro", "correo": "tutor472@correo.cl", "id_mascota": 795, "mascota": "Maya",
      "especie": "Gato", "id_enfermedad": 5, "enfermedad": "Panleucopenia felina", "casos": 6, "distancia_m": 0 } ] }
```

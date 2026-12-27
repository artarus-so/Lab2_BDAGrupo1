import { pool } from '../config/db.js';

// se leen regiones, provincias y comunas como tres FeatureCollection (5 decimales = ~1 m, alcanza para el mapa)
export async function findTerritorio() {
  const { rows } = await pool.query(
    `SELECT
       (SELECT json_build_object('type', 'FeatureCollection', 'features', json_agg(json_build_object(
          'type', 'Feature', 'geometry', ST_AsGeoJSON(geom, 5)::json,
          'properties', json_build_object('id', id_region, 'nombre', nombre)) ORDER BY id_region))
        FROM "REGION") AS regiones,
       (SELECT json_build_object('type', 'FeatureCollection', 'features', json_agg(json_build_object(
          'type', 'Feature', 'geometry', ST_AsGeoJSON(geom, 5)::json,
          'properties', json_build_object('id', id_provincia, 'nombre', nombre, 'id_region', id_region)) ORDER BY id_provincia))
        FROM "PROVINCIA") AS provincias,
       (SELECT json_build_object('type', 'FeatureCollection', 'features', json_agg(json_build_object(
          'type', 'Feature', 'geometry', ST_AsGeoJSON(geom, 5)::json,
          'properties', json_build_object('id', id_comuna, 'nombre', nombre, 'id_provincia', id_provincia)) ORDER BY id_comuna))
        FROM "COMUNA") AS comunas`,
  );
  return rows[0];
}

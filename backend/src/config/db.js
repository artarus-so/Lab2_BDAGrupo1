import pg from 'pg';
import 'dotenv/config';

// se crea la conexion a PostgreSQL con los datos del .env
export const pool = new pg.Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'lab2bd_veterinaria',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
});

// se ejecutan varias sentencias en una transaccion: si alguna falla, se deshacen todas
export async function enTransaccion(funcion) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await funcion(client);
    await client.query('COMMIT');
    return resultado;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

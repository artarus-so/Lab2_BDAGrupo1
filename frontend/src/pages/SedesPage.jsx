import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import UbicacionPicker from '../components/UbicacionPicker.jsx';
import ListPage from './ListPage.jsx';

const SEDE_NUEVA = { nombre: '', direccion: '', ubicacion: null, radio_cobertura_m: 5000 };
const COLUMNAS = [
  ['nombre', 'Nombre'], ['direccion', 'Dirección'],
  ['radio_cobertura_m', 'Radio de atención a domicilio', radio => `${(radio / 1000).toLocaleString('es-CL')} km`],
];

// pantalla de sedes: crear, editar (nombre, ubicacion y radio de cobertura) y eliminar
export default function SedesPage() {
  const { session } = useAuth();
  const token = session.token;
  // null = sin formulario; sin id = sede nueva
  const [sedeElegida, setSedeElegida] = useState(null);
  const [version, setVersion] = useState(0);

  // se cierra el formulario y se recarga la tabla
  function terminar() {
    setSedeElegida(null);
    setVersion(version + 1);
  }

  // se hace la peticion para eliminar una sede
  async function eliminar(sede) {
    if (!window.confirm(`¿Eliminar la sede "${sede.nombre}"?`)) return;
    try {
      await api(`/sedes/${sede.id}`, { token, method: 'DELETE' });
      setVersion(version + 1);
    } catch (error) {
      alert(error.message);
    }
  }

  return <>
    <section>
      <button onClick={() => setSedeElegida(sedeElegida ? null : SEDE_NUEVA)}>{sedeElegida ? 'Cancelar' : 'Nueva sede'}</button>
      {sedeElegida && <SedeForm key={sedeElegida.id ?? 'nueva'} inicial={sedeElegida} alTerminar={terminar} />}
    </section>
    <ListPage key={version} title="Sedes" endpoint="/sedes" columns={COLUMNAS}
      acciones={sede => <div className="acciones">
        <button onClick={() => setSedeElegida(sede)}>Editar</button>
        <button onClick={() => eliminar(sede)}>Eliminar</button>
      </div>} />
  </>;
}

// formulario de una sede: la ubicacion se confirma en el mapa y el circulo muestra la zona de atencion a domicilio
function SedeForm({ inicial, alTerminar }) {
  const { session } = useAuth();
  const [form, setForm] = useState(inicial);
  const [error, setError] = useState('');

  // se hace la peticion para crear o editar la sede
  async function guardar(event) {
    event.preventDefault();
    setError('');
    try {
      if (!form.ubicacion) throw new Error('Marca la ubicación de la sede en el mapa.');
      const body = { nombre: form.nombre, direccion: form.direccion, ubicacion: form.ubicacion, radio_cobertura_m: Number(form.radio_cobertura_m) };
      if (inicial.id) await api(`/sedes/${inicial.id}`, { token: session.token, method: 'PATCH', body });
      else await api('/sedes', { token: session.token, method: 'POST', body });
      alTerminar();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <form onSubmit={guardar}>
      <h2>{inicial.id ? `Editar ${inicial.nombre}` : 'Nueva sede'}</h2>
      <label>Nombre
        <input required value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} />
      </label>
      <label>Radio de atención a domicilio (metros)
        <input type="number" required min="100" max="100000" step="100" value={form.radio_cobertura_m}
          onChange={e => setForm({ ...form, radio_cobertura_m: e.target.value })} />
      </label>
      <UbicacionPicker direccion={form.direccion} punto={form.ubicacion} radio={Number(form.radio_cobertura_m)}
        alCambiar={({ direccion, punto }) => setForm({ ...form, direccion, ubicacion: punto })} />
      {error && <p role="alert" className="error">{error}</p>}
      <button>{inicial.id ? 'Guardar cambios' : 'Crear sede'}</button>
    </form>
  );
}

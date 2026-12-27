import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import ListPage from './ListPage.jsx';

const NUEVA = { nombre: '', especies: [], vacunas: [], reemplaza_otra: null };
const COLUMNAS = [
  ['nombre', 'Enfermedad'],
  ['especies', 'Especies afectadas', especies => especies.map(e => e.nombre).join(', ')],
  ['vacunas', 'Vacunas que la previenen', vacunas => vacunas.map(v => v.nombre_vacuna).join(', ') || 'Sin vacuna'],
];
const COLUMNAS_NO_LISTADAS = [['nombre', 'Escrita como'], ['especies', 'Especies'], ['fichas', 'Fichas'], ['ultima_ficha', 'Última ficha']];

// pantalla de enfermedades contagiosas: catalogo (con especies y vacunas) y las no listadas que escriben los veterinarios
export default function EnfermedadesPage() {
  const [elegida, setElegida] = useState(null);
  const [mensaje, setMensaje] = useState('');
  const [version, setVersion] = useState(0);
  const { session } = useAuth();

  // se cierra el formulario y se recargan las tablas
  function terminar(texto = '') {
    setMensaje(texto);
    setElegida(null);
    setVersion(version + 1);
  }

  // se hace la peticion para eliminar una enfermedad
  async function eliminar(enfermedad) {
    if (!window.confirm(`¿Eliminar "${enfermedad.nombre}"?`)) return;
    try {
      await api(`/enfermedades/${enfermedad.id}`, { token: session.token, method: 'DELETE' });
      terminar();
    } catch (error) {
      alert(error.message);
    }
  }

  // una no listada se agrega al catalogo con su nombre y especies, y sus fichas pasan a la nueva enfermedad
  const agregarAlCatalogo = fila => setElegida({ ...NUEVA, nombre: fila.nombre, especies: fila.id_especies, reemplaza_otra: fila.nombre });

  return <>
    <section>
      <button onClick={() => setElegida(elegida ? null : NUEVA)}>{elegida ? 'Cancelar' : 'Nueva enfermedad'}</button>
      {mensaje && <p>{mensaje}</p>}
      {elegida && <EnfermedadForm key={elegida.id ?? elegida.nombre} inicial={elegida} alTerminar={terminar} />}
    </section>
    <ListPage key={`c${version}`} title="Enfermedades contagiosas" endpoint="/enfermedades" columns={COLUMNAS}
      acciones={e => <>
        <button onClick={() => setElegida({ id: e.id, nombre: e.nombre, especies: e.especies.map(x => x.id), vacunas: e.vacunas.map(x => x.id) })}>Editar</button>
        <button onClick={() => eliminar(e)}>Eliminar</button>
      </>} />
    <ListPage key={`n${version}`} title="Enfermedades no listadas (escritas como “Otra” en las fichas)" endpoint="/enfermedades/no-listadas"
      columns={COLUMNAS_NO_LISTADAS} acciones={fila => <button onClick={() => agregarAlCatalogo(fila)}>Agregar al catálogo</button>} />
  </>;
}

// formulario de una enfermedad: al marcar especies aparecen sus planes de vacunacion para elegir los que la previenen
function EnfermedadForm({ inicial, alTerminar }) {
  const { session } = useAuth();
  const token = session.token;
  const [especies, setEspecies] = useState([]);
  const [planes, setPlanes] = useState([]);
  const [form, setForm] = useState(inicial);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/especies', { token }).then(setEspecies);
    api('/planes-vacunacion', { token }).then(setPlanes);
  }, [token]);

  // se marca o desmarca un id en una lista; al quitar una especie se quitan sus vacunas
  function alternar(campo, id) {
    const lista = form[campo].includes(id) ? form[campo].filter(x => x !== id) : [...form[campo], id];
    const nuevo = { ...form, [campo]: lista };
    if (campo === 'especies') nuevo.vacunas = form.vacunas.filter(v => planes.some(p => p.id === v && lista.includes(p.id_especie)));
    setForm(nuevo);
  }

  // se hace la peticion para crear o editar
  async function guardar(event) {
    event.preventDefault();
    setError('');
    try {
      const body = { nombre: form.nombre, especies: form.especies, vacunas: form.vacunas, reemplaza_otra: form.reemplaza_otra };
      if (inicial.id) {
        await api(`/enfermedades/${inicial.id}`, { token, method: 'PATCH', body });
        alTerminar('Enfermedad actualizada.');
      } else {
        const creada = await api('/enfermedades', { token, method: 'POST', body });
        alTerminar(creada.fichas_reasignadas ? `Enfermedad creada: ${creada.fichas_reasignadas === 1 ? '1 ficha pasó' : `${creada.fichas_reasignadas} fichas pasaron`} del texto “Otra” al catálogo.` : 'Enfermedad creada.');
      }
    } catch (e) {
      setError(e.message);
    }
  }

  const planesDeEspecies = planes.filter(p => form.especies.includes(p.id_especie));

  return (
    <form onSubmit={guardar}>
      <h2>{inicial.id ? `Editar ${inicial.nombre}` : 'Nueva enfermedad'}</h2>
      {form.reemplaza_otra && <p className="ayuda">Las fichas con “{form.reemplaza_otra}” escrito como Otra pasarán a esta enfermedad.</p>}
      <label>Nombre
        <input required value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} />
      </label>
      <div>Especies afectadas
        <div className="checks">{especies.map(es => (
          <label key={es.id} className="check">
            <input type="checkbox" checked={form.especies.includes(es.id)} onChange={() => alternar('especies', es.id)} />{es.nombre}
          </label>
        ))}</div>
      </div>
      <div>Vacunas que la previenen
        {planesDeEspecies.length === 0 && <p className="ayuda">Marca una especie para ver sus planes de vacunación.</p>}
        <div className="checks">{planesDeEspecies.map(p => (
          <label key={p.id} className="check">
            <input type="checkbox" checked={form.vacunas.includes(p.id)} onChange={() => alternar('vacunas', p.id)} />
            {p.nombre_vacuna} ({p.especie})
          </label>
        ))}</div>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <button>{inicial.id ? 'Guardar cambios' : 'Crear enfermedad'}</button>
    </form>
  );
}

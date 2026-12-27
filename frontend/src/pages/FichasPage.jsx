import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import Selector from '../components/Selector.jsx';
import ListPage from './ListPage.jsx';

const COLUMNAS = [
  ['fecha_hora', 'Fecha'], ['mascota', 'Mascota'], ['veterinario', 'Veterinario'],
  ['diagnostico', 'Diagnóstico'], ['tratamiento', 'Tratamiento'],
  ['enfermedad', 'Enfermedad contagiosa', (_, ficha) => ficha.enfermedad ?? (ficha.enfermedad_otra ? `Otra: ${ficha.enfermedad_otra}` : '-')],
  ['recetas', 'Recetas', recetas => recetas.map(r => `${r.medicamento} x${r.cantidad}`).join(', ') || '-'],
  ['abierta', 'Estado', abierta => (abierta ? 'Abierta' : 'Cerrada')],
];

// pantalla de fichas clinicas: atender las abiertas y corregir las cerradas
// params.idFicha abre esa ficha directo (lo usa el mapa de vigilancia, que espera volver con params.volver)
export default function FichasPage({ params = {}, irA }) {
  const { session } = useAuth();
  const [fichaElegida, setFichaElegida] = useState(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (params.idFicha) api(`/fichas/${params.idFicha}`, { token: session.token }).then(setFichaElegida);
  }, [params.idFicha, session.token]);

  // se cierra el formulario y se recarga la tabla; si se vino desde el mapa, se vuelve a el
  async function terminar(guardado) {
    if (params.volver === 'vigilancia') {
      // la vista materializada se refresca para que el cambio se vea en el mapa
      if (guardado) await api('/vigilancia/refrescar', { token: session.token, method: 'POST' });
      return irA('vigilancia');
    }
    setFichaElegida(null);
    setVersion(version + 1);
  }

  const puedeEditar = session.usuario.rol !== 'Tutor';
  // una cita se puede atender desde su dia (aunque sea antes de la hora), no antes; en-CA da la fecha local AAAA-MM-DD
  const hoy = new Date().toLocaleDateString('en-CA');
  const acciones = ficha => (ficha.abierta && ficha.fecha_hora.slice(0, 10) > hoy
    ? <span className="ayuda">Se atiende desde el {ficha.fecha_hora.slice(0, 10)}</span>
    : <button onClick={() => setFichaElegida(ficha)}>{ficha.abierta ? 'Atender' : 'Corregir'}</button>);

  return <>
    {fichaElegida && <AtencionForm ficha={fichaElegida} alTerminar={terminar} volverAlMapa={params.volver === 'vigilancia'} />}
    <ListPage key={version} title="Fichas clínicas" endpoint="/fichas" columns={COLUMNAS} acciones={puedeEditar ? acciones : null} />
  </>;
}

// formulario de una ficha: abierta = registrar atencion, cerrada = corregir diagnostico
function AtencionForm({ ficha, alTerminar, volverAlMapa }) {
  const { session } = useAuth();
  const token = session.token;

  const [medicamentos, setMedicamentos] = useState([]);
  const [planes, setPlanes] = useState([]);
  const [alergias, setAlergias] = useState([]);
  const [enfermedades, setEnfermedades] = useState([]);
  const [form, setForm] = useState({
    diagnostico: ficha.diagnostico ?? '', tratamiento: ficha.tratamiento ?? '',
    id_medicamento: '', cantidad: 1, id_vacuna: '',
    // enfermedad contagiosa: '' = ninguna, un id del catalogo, u 'otra' con su nombre escrito
    contagiosa: Boolean(ficha.id_enfermedad || ficha.enfermedad_otra),
    enfermedad: ficha.id_enfermedad ? String(ficha.id_enfermedad) : ficha.enfermedad_otra ? 'otra' : '',
    enfermedad_otra: ficha.enfermedad_otra ?? '',
  });
  const [error, setError] = useState('');

  // solo las enfermedades del catalogo que afectan a la especie de la mascota
  useEffect(() => {
    api('/enfermedades', { token })
      .then(todas => setEnfermedades(todas.filter(e => e.especies.some(es => es.id === ficha.id_especie))));
  }, [ficha, token]);

  useEffect(() => {
    if (!ficha.abierta) return;
    api('/medicamentos', { token }).then(setMedicamentos);
    // solo los planes de la especie de la mascota
    api('/planes-vacunacion', { token }).then(todos => setPlanes(todos.filter(p => p.especie === ficha.especie)));
    api(`/alergias?id_mascota=${ficha.id_mascota}`, { token }).then(setAlergias);
  }, [ficha, token]);

  // se actualiza un campo del formulario
  function cambiar(campo, valor) {
    setForm({ ...form, [campo]: valor });
  }

  // datos de la enfermedad que se mandan a la API
  function datosEnfermedad() {
    if (!form.contagiosa || !form.enfermedad) return { id_enfermedad: null, enfermedad_otra: null };
    if (form.enfermedad === 'otra') return { id_enfermedad: null, enfermedad_otra: form.enfermedad_otra };
    return { id_enfermedad: form.enfermedad, enfermedad_otra: null };
  }

  // se hace la peticion para registrar la atencion o corregir el diagnostico
  async function guardar(event) {
    event.preventDefault();
    try {
      if (ficha.abierta) {
        await api('/atenciones', {
          token, method: 'POST',
          body: {
            id_cita: ficha.id_cita,
            diagnostico: form.diagnostico,
            tratamiento: form.tratamiento,
            medicamentos: form.id_medicamento ? [form.id_medicamento] : [],
            cantidades: form.id_medicamento ? [form.cantidad] : [],
            id_vacuna: form.id_vacuna || null,
            ...datosEnfermedad(),
          },
        });
      } else {
        await api(`/fichas/${ficha.id}`, {
          token, method: 'PATCH',
          body: { diagnostico: form.diagnostico, tratamiento: form.tratamiento, ...datosEnfermedad() },
        });
      }
      alTerminar(true);
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <section>
      <h2>{ficha.abierta ? 'Registrar atención' : 'Corregir diagnóstico'} - {ficha.mascota} ({ficha.fecha_hora})</h2>
      <form onSubmit={guardar}>
        <label>Diagnóstico
          <input required value={form.diagnostico} onChange={e => cambiar('diagnostico', e.target.value)} />
        </label>
        <label>Tratamiento
          <input required value={form.tratamiento} onChange={e => cambiar('tratamiento', e.target.value)} />
        </label>

        {/* enfermedad contagiosa: la usan el mapa de vigilancia y la alerta de brote */}
        <label className="check">
          <input type="checkbox" checked={form.contagiosa} onChange={e => cambiar('contagiosa', e.target.checked)} />
          Es una enfermedad contagiosa
        </label>
        {form.contagiosa && <label>Enfermedad
          <select value={form.enfermedad} onChange={e => cambiar('enfermedad', e.target.value)}>
            <option value="">Ninguna</option>
            {enfermedades.map(e => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            <option value="otra">Otra (no listada)</option>
          </select>
          <span className="ayuda">Solo aparecen las enfermedades del catálogo que afectan a {ficha.especie ? `la especie ${ficha.especie}` : 'esta especie'}.</span>
        </label>}
        {form.contagiosa && form.enfermedad === 'otra' && <label>¿Cuál?
          <input required value={form.enfermedad_otra} placeholder="Nombre de la enfermedad" onChange={e => cambiar('enfermedad_otra', e.target.value)} />
          <span className="ayuda">Queda en la lista de enfermedades no listadas para que el administrador la agregue al catálogo.</span>
        </label>}
        {!ficha.abierta && <p className="ayuda">Esta ficha está cerrada: el cambio de diagnóstico queda registrado en Auditoría.</p>}

        {ficha.abierta && <>
          {/* solo es un aviso: si igual se receta, el trigger 1 de la base de datos rechaza la atencion */}
          <p>Alergias de {ficha.mascota}: {alergias.length ? alergias.map(a => a.principio_activo).join(', ') : 'ninguna registrada'}</p>
          <label>Medicamento recetado (opcional)
            <Selector opcional valor={form.id_medicamento} opciones={medicamentos}
              texto={m => `${m.nombre_comercial} (${m.principio_activo})`} alCambiar={v => cambiar('id_medicamento', v)} />
          </label>
          {form.id_medicamento && <label>Cantidad
            <input type="number" min="1" required value={form.cantidad} onChange={e => cambiar('cantidad', e.target.value)} />
          </label>}
          <label>Vacuna aplicada (opcional)
            <Selector opcional valor={form.id_vacuna} opciones={planes}
              texto={p => p.nombre_vacuna} alCambiar={v => cambiar('id_vacuna', v)} />
          </label>
        </>}

        {error && <p role="alert" className="error">{error}</p>}
        <button>Guardar</button>
        <button type="button" onClick={() => alTerminar(false)}>{volverAlMapa ? '← Volver al mapa' : 'Volver'}</button>
      </form>
    </section>
  );
}

import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import Selector from '../components/Selector.jsx';
import SedesCercanas from '../components/SedesCercanas.jsx';
import ListPage from './ListPage.jsx';

const COLUMNAS = [
  ['fecha_hora', 'Fecha y hora'], ['mascota', 'Mascota'], ['sede', 'Sede'],
  ['veterinario', 'Veterinario'], ['tipo_atencion', 'Tipo'], ['estado', 'Estado'],
];
const CITA_NUEVA = { id_mascota: '', id_sede: '', id_veterinario: '', fecha: '', fecha_hora: '', tipo_atencion: 'Sede', estado: 'Programada' };
// Completada no se elige a mano: una cita se completa al atenderla (procedimiento 1)
const ESTADOS = [{ id: 'Programada', nombre: 'Programada' }, { id: 'Cancelada', nombre: 'Cancelada' }];

// pantalla de citas: agendar, editar y la lista
export default function CitasPage() {
  const { session } = useAuth();
  const { token, usuario } = session;
  const esTutor = usuario.rol === 'Tutor';

  const [mostrarForm, setMostrarForm] = useState(false);
  const [citaElegida, setCitaElegida] = useState(null);
  const [mensaje, setMensaje] = useState('');
  const [version, setVersion] = useState(0);

  // se cierran los formularios, se muestra el mensaje y se recarga la tabla
  function terminar(texto) {
    setMensaje(texto);
    setMostrarForm(false);
    setCitaElegida(null);
    setVersion(version + 1);
  }

  // se hace la peticion para agendar la cita
  async function agendar(form) {
    await api('/citas', { token, method: 'POST', body: datosCita(form) });
    terminar(`Cita agendada para el ${form.fecha_hora}.`);
  }

  // se hace la peticion para editar la cita, o para cancelarla si el estado es Cancelada
  async function editar(form) {
    if (form.estado === 'Cancelada') {
      await api(`/citas/${citaElegida.id}/cancelar`, { token, method: 'PATCH' });
      terminar('Cita cancelada.');
    } else {
      await api(`/citas/${citaElegida.id}`, { token, method: 'PATCH', body: datosCita(form) });
      terminar(`Cita actualizada para el ${form.fecha_hora}.`);
    }
  }

  // el veterinario y el admin pueden editar las citas programadas
  const acciones = esTutor ? null : cita => cita.estado === 'Programada' && (
    <button onClick={() => { setMostrarForm(false); setCitaElegida(cita); }}>Editar</button>
  );

  return <>
    <section>
      <button onClick={() => { setCitaElegida(null); setMostrarForm(!mostrarForm); }}>{mostrarForm ? 'Cancelar' : 'Agendar cita'}</button>
      {mostrarForm && <CitaForm inicial={CITA_NUEVA} conMascota alGuardar={agendar} textoBoton="Confirmar cita" />}
      {mensaje && <p>{mensaje}</p>}
    </section>

    {citaElegida && <section>
      <h2>Editar cita de {citaElegida.mascota}</h2>
      <CitaForm key={citaElegida.id} inicial={datosIniciales(citaElegida)} conEstado alGuardar={editar} textoBoton="Guardar cambios" />
      <button onClick={() => setCitaElegida(null)}>Volver</button>
    </section>}

    <ListPage key={version} title={esTutor ? 'Mis citas' : 'Citas'} endpoint="/citas" columns={COLUMNAS} acciones={acciones} />
  </>;
}

// formulario de una cita en el orden tipo -> fecha -> sede (cercanas) -> veterinario -> hora (lo usan agendar y editar)
function CitaForm({ inicial, conMascota = false, conEstado = false, alGuardar, textoBoton }) {
  const { session } = useAuth();
  const { token, usuario } = session;

  const [mascotas, setMascotas] = useState([]);
  const [veterinarios, setVeterinarios] = useState([]);
  // domicilio del tutor de la mascota: desde ahi se miden las sedes cercanas
  const [domicilio, setDomicilio] = useState(null);
  // null mientras se cargan
  const [bloques, setBloques] = useState(null);
  // los valores con que se abrio el formulario
  const [original] = useState(inicial);
  const [form, setForm] = useState(inicial);
  const [error, setError] = useState('');

  useEffect(() => {
    if (conMascota) api('/mascotas', { token }).then(setMascotas);
    api('/veterinarios', { token }).then(setVeterinarios);
  }, [token, conMascota]);

  // el tutor usa su propio domicilio; el veterinario y el admin, el del tutor de la mascota
  useEffect(() => {
    if (usuario.rol === 'Tutor') {
      api('/tutores/me', { token }).then(t => setDomicilio(t.domicilio));
    } else if (form.id_mascota) {
      api(`/mascotas/${form.id_mascota}`, { token })
        .then(m => api(`/tutores/${m.id_tutor}`, { token }))
        .then(t => setDomicilio(t.domicilio));
    }
  }, [form.id_mascota, usuario.rol, token]);

  // horas libres del veterinario ese dia para el tipo de atencion (a domicilio se cuenta el traslado);
  // al editar se excluye la misma cita, asi su hora actual sale libre si sigue siendo valida
  useEffect(() => {
    setBloques(null);
    if (!form.id_veterinario || !form.fecha) return;
    const excluir = original.id ? `&excluir=${original.id}` : '';
    api(`/veterinarios/${form.id_veterinario}/disponibilidad?fecha=${form.fecha}&tipo=${form.tipo_atencion}${excluir}`, { token })
      .then(libres => setBloques(libres.map(b => ({ id: b.fecha_hora_exacta, hora: b.hora_disponible }))));
  }, [form.id_veterinario, form.fecha, form.tipo_atencion, token, original]);

  // se actualiza un campo y se borran los pasos que dependen de el
  function cambiar(campo, valor) {
    const nuevo = { ...form, [campo]: valor };
    if (campo === 'id_sede' || campo === 'tipo_atencion') nuevo.id_veterinario = '';
    if (campo === 'tipo_atencion') nuevo.id_sede = '';
    if (campo === 'id_sede' || campo === 'id_veterinario' || campo === 'fecha' || campo === 'tipo_atencion') nuevo.fecha_hora = '';
    setForm(nuevo);
  }

  // se guarda el formulario; antes se revisa que este todo elegido y si falla se muestra el error
  async function guardar(event) {
    event.preventDefault();
    setError('');
    const falta = form.estado !== 'Cancelada' && faltaElegir(form, conMascota);
    if (falta) return setError(falta);
    try {
      await alGuardar(form);
    } catch (e) {
      setError(e.message);
    }
  }

  // solo los veterinarios de la sede elegida
  const veterinariosDeLaSede = veterinarios.filter(v => String(v.id_sede) === String(form.id_sede));
  // no se pueden elegir dias pasados
  const hoy = new Date().toISOString().slice(0, 10);

  return (
    <form onSubmit={guardar} noValidate>
      {conMascota && <label>Mascota
        <Selector valor={form.id_mascota} opciones={mascotas}
          texto={m => (usuario.rol === 'Tutor' ? m.nombre : `${m.nombre} (${m.tutor})`)} alCambiar={v => cambiar('id_mascota', v)} />
      </label>}
      <label>Tipo de atención
        <select value={form.tipo_atencion} onChange={e => cambiar('tipo_atencion', e.target.value)}>
          <option value="Sede">En la sede</option>
          <option value="Domicilio">A domicilio</option>
        </select>
      </label>
      <label>Fecha
        <input type="date" required min={hoy} value={form.fecha} onChange={e => cambiar('fecha', e.target.value)} />
      </label>
      {form.fecha && (conMascota ? form.id_mascota : true) && <div>
        <span>Sede</span>
        <SedesCercanas fecha={form.fecha} tipo={form.tipo_atencion} domicilio={domicilio}
          valor={form.id_sede} alCambiar={v => cambiar('id_sede', v)} />
      </div>}
      {form.id_sede && <label>Veterinario
        <Selector valor={form.id_veterinario} opciones={veterinariosDeLaSede} texto={v => v.nombre} alCambiar={v => cambiar('id_veterinario', v)} />
      </label>}
      {form.id_veterinario && form.fecha && bloques && (bloques.length
        ? <label>Hora disponible
          <Selector valor={form.fecha_hora} opciones={bloques} texto={b => b.hora} alCambiar={v => cambiar('fecha_hora', v)} />
        </label>
        : <p className="error">Este veterinario no tiene horas libres ese día{form.tipo_atencion === 'Domicilio' ? ' para una visita a domicilio (ocupa dos horas por el traslado)' : ''}. Elige otro veterinario u otra fecha.</p>)}
      {conEstado && <label>Estado
        <Selector valor={form.estado} opciones={ESTADOS} texto={e => e.nombre} alCambiar={v => cambiar('estado', v)} />
      </label>}
      {error && <p role="alert" className="error">{error}</p>}
      <button>{textoBoton}</button>
    </form>
  );
}

// lo que falta elegir antes de enviar (texto del error), o null si esta todo
function faltaElegir(form, conMascota) {
  if (conMascota && !form.id_mascota) return 'Elige la mascota.';
  if (!form.fecha) return 'Elige la fecha.';
  if (!form.id_sede) return 'Elige una sede en el mapa o en la lista.';
  if (!form.id_veterinario) return 'Elige el veterinario.';
  if (!form.fecha_hora) return 'Elige una hora disponible.';
  return null;
}

// datos de la cita que se mandan a la API
function datosCita(form) {
  return {
    id_mascota: form.id_mascota,
    id_sede: form.id_sede,
    id_veterinario: form.id_veterinario,
    tipo_atencion: form.tipo_atencion,
    fecha_hora: form.fecha_hora,
  };
}

// valores del formulario a partir de una fila de la tabla
function datosIniciales(cita) {
  return {
    id: cita.id,
    id_mascota: cita.id_mascota,
    id_sede: String(cita.id_sede),
    id_veterinario: String(cita.id_veterinario),
    fecha: cita.fecha_hora.slice(0, 10),
    fecha_hora: cita.fecha_hora,
    tipo_atencion: cita.tipo_atencion,
    estado: cita.estado,
  };
}

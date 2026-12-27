import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import UbicacionPicker from '../components/UbicacionPicker.jsx';

// pagina de inicio; el tutor ademas puede cambiar su domicilio
export default function Dashboard() {
  const { session } = useAuth();
  return <>
    <section>
      <h2>Inicio</h2>
      <p>Sistema de Gestión de una Red de Clínicas Veterinarias.</p>
      <p>Usa el menú para ver mascotas, citas, fichas clínicas, vacunas y, según tu rol, la gestión de sedes e inventario.</p>
    </section>
    {session.usuario.rol === 'Tutor' && <MiDomicilio />}
  </>;
}

// domicilio del tutor: se usa para buscar sedes cercanas, la atencion a domicilio y las alertas de brote
function MiDomicilio() {
  const { session } = useAuth();
  const token = session.token;
  const [form, setForm] = useState(null);
  const [mensaje, setMensaje] = useState('');

  useEffect(() => {
    api('/tutores/me', { token }).then(t => setForm({ direccion: t.direccion ?? '', punto: t.domicilio }));
  }, [token]);

  // se hace la peticion para guardar el domicilio
  async function guardar(event) {
    event.preventDefault();
    setMensaje('');
    try {
      if (!form.punto) throw new Error('Marca tu domicilio en el mapa.');
      await api('/tutores/me/domicilio', { token, method: 'PATCH', body: { direccion: form.direccion, domicilio: form.punto } });
      setMensaje('Domicilio guardado.');
    } catch (e) {
      setMensaje(e.message);
    }
  }

  if (!form) return null;
  return (
    <section>
      <h2>Mi domicilio</h2>
      <form onSubmit={guardar}>
        <UbicacionPicker direccion={form.direccion} punto={form.punto} alCambiar={valor => { setForm(valor); setMensaje(''); }} />
        {mensaje && <p>{mensaje}</p>}
        <button>Guardar domicilio</button>
      </form>
    </section>
  );
}

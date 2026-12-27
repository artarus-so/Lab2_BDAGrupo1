import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import { VISTA_CHILE, aLatLng, crearMapa, esc, textoDistancia } from '../components/mapa.js';

const COLORES = ['#c13f17', '#2a6fb0', '#7a3fb0', '#1f8a5b', '#b0862a'];

// alerta de brote: configuracion (solo el admin la cambia), focos activos en el mapa y tutores a los que se avisa
export default function AlertasPage() {
  const { session } = useAuth();
  const token = session.token;
  const [datos, setDatos] = useState(null);
  const [form, setForm] = useState(null);
  const [mensaje, setMensaje] = useState('');
  const [version, setVersion] = useState(0);

  const divRef = useRef(null);
  const mapaRef = useRef(null);
  const capaRef = useRef(null);

  useEffect(() => {
    const mapa = crearMapa(divRef.current).fitBounds(VISTA_CHILE);
    capaRef.current = L.layerGroup().addTo(mapa);
    mapaRef.current = mapa;
    return () => mapa.remove();
  }, []);

  // los focos se calculan en el momento con la configuracion guardada
  useEffect(() => {
    api('/alertas/brote', { token }).then(d => {
      setDatos(d);
      setForm(d.configuracion);
    });
  }, [token, version]);

  // se dibuja cada foco con su radio, con un color por enfermedad
  useEffect(() => {
    const capa = capaRef.current;
    capa.clearLayers();
    if (!datos) return;
    const enfermedades = [...new Set(datos.focos.features.map(f => f.properties.enfermedad))];
    const circulos = datos.focos.features.map(f => {
      const color = COLORES[enfermedades.indexOf(f.properties.enfermedad) % COLORES.length];
      const texto = `<b>${esc(f.properties.enfermedad)}</b><br>${f.properties.casos} casos a menos de ${textoDistancia(datos.configuracion.brote_radio_m)}`;
      // un punto de tamano fijo para que el foco se vea aunque el mapa este lejos
      L.circleMarker(aLatLng(f.geometry), { radius: 5, color: '#fff', weight: 1.5, fillColor: color, fillOpacity: 1 })
        .bindTooltip(texto).addTo(capa);
      return L.circle(aLatLng(f.geometry), { radius: datos.configuracion.brote_radio_m, color, weight: 1, fillOpacity: 0.12 })
        .bindTooltip(texto).addTo(capa);
    });
    if (circulos.length) mapaRef.current.fitBounds(L.featureGroup(circulos).getBounds(), { padding: [30, 30], maxZoom: 13, animate: false });
  }, [datos]);

  // se hace la peticion para guardar la configuracion
  async function guardar(event) {
    event.preventDefault();
    setMensaje('');
    try {
      await api('/configuracion', { token, method: 'PUT', body: form });
      setMensaje('Configuración guardada. Los focos se recalcularon.');
      setVersion(version + 1);
    } catch (e) {
      setMensaje(e.message);
    }
  }

  const cambiar = (campo, valor) => setForm({ ...form, [campo]: valor });
  const focosPorEnfermedad = datos ? Object.entries(datos.focos.features.reduce((acc, f) => {
    acc[f.properties.enfermedad] = Math.max(acc[f.properties.enfermedad] ?? 0, f.properties.casos);
    return acc;
  }, {})) : [];

  return <>
    <section>
      <h2>Alerta de brote</h2>
      <p className="ayuda">Hay brote cuando, en los últimos días, hay más casos de una misma enfermedad que el límite a menos del radio del domicilio de un caso.
        Se avisa (al iniciar sesión) a los tutores de la zona con mascotas de una especie afectada que no tienen la vacuna.</p>
      {form && <form onSubmit={guardar} className="fila-input" style={{ alignItems: 'end', marginTop: '1rem' }}>
        <label>Radio (metros)
          <input type="number" min="100" max="50000" required value={form.brote_radio_m} onChange={e => cambiar('brote_radio_m', e.target.value)} />
        </label>
        <label>Últimos días
          <input type="number" min="1" max="365" required value={form.brote_dias} onChange={e => cambiar('brote_dias', e.target.value)} />
        </label>
        <label>Más de N casos
          <input type="number" min="1" max="1000" required value={form.brote_casos} onChange={e => cambiar('brote_casos', e.target.value)} />
        </label>
        <button>Guardar</button>
      </form>}
      {mensaje && <p>{mensaje}</p>}
    </section>
    <section>
      <h2>Focos activos</h2>
      {datos && focosPorEnfermedad.length === 0 && <p>No hay brotes activos con esta configuración.</p>}
      {focosPorEnfermedad.length > 0 && <p>{focosPorEnfermedad.map(([enf, casos], i) => (
        <span key={enf} style={{ marginRight: '1.2rem' }}>
          <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', marginRight: 6, background: COLORES[i % COLORES.length] }} />
          {enf} (hasta {casos} casos)
        </span>
      ))}</p>}
      <div ref={divRef} className="mapa-chico" style={{ height: '420px' }} />
    </section>
    <section>
      <h2>Tutores a los que se avisa</h2>
      {datos && datos.tutores.length === 0 && <p>Nadie que avisar.</p>}
      {datos && datos.tutores.length > 0 && <div className="table-wrap"><table>
        <thead><tr><th>Tutor</th><th>Correo</th><th>Mascota</th><th>Especie</th><th>Enfermedad</th><th>Casos</th><th>Distancia al foco</th></tr></thead>
        <tbody>{datos.tutores.map(t => (
          <tr key={`${t.id_mascota}-${t.id_enfermedad}`}><td>{t.tutor}</td><td>{t.correo}</td><td>{t.mascota}</td><td>{t.especie}</td>
            <td>{t.enfermedad}</td><td>{t.casos}</td><td>{textoDistancia(t.distancia_m)}</td></tr>
        ))}</tbody>
      </table></div>}
    </section>
  </>;
}

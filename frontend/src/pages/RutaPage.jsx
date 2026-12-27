import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import Selector from '../components/Selector.jsx';
import { CENTRO_SANTIAGO, aLatLng, crearMapa, esc, icono, iconoSede, textoDistancia } from '../components/mapa.js';

// fecha de hoy en la hora local (AAAA-MM-DD)
const hoyLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// ruta de visitas a domicilio del dia (procedimiento 3): desde la sede, siempre a la visita mas cercana que falte
export default function RutaPage() {
  const { session } = useAuth();
  const { token, usuario } = session;
  const esVeterinario = usuario.rol === 'Veterinario';

  const [veterinarios, setVeterinarios] = useState([]);
  const [idVeterinario, setIdVeterinario] = useState(esVeterinario ? String(usuario.id_veterinario) : '');
  const [fecha, setFecha] = useState(hoyLocal());
  const [ruta, setRuta] = useState(null);
  const [error, setError] = useState('');

  const divRef = useRef(null);
  const mapaRef = useRef(null);
  const capaRef = useRef(null);

  useEffect(() => {
    if (!esVeterinario) api('/veterinarios', { token }).then(setVeterinarios);
  }, [esVeterinario, token]);

  useEffect(() => {
    const mapa = crearMapa(divRef.current).setView(CENTRO_SANTIAGO, 11);
    capaRef.current = L.layerGroup().addTo(mapa);
    mapaRef.current = mapa;
    return () => mapa.remove();
  }, []);

  // se calcula la ruta cada vez que cambia el veterinario o la fecha
  useEffect(() => {
    if (!idVeterinario || !fecha) return;
    setError('');
    api(`/veterinarios/${idVeterinario}/ruta`, { token, method: 'POST', body: { fecha } })
      .then(setRuta)
      .catch(e => { setRuta(null); setError(e.message); });
  }, [idVeterinario, fecha, token]);

  // se dibuja la sede, el recorrido y las visitas numeradas
  useEffect(() => {
    const capa = capaRef.current;
    capa.clearLayers();
    if (!ruta) return;
    const puntos = [];
    ruta.features.forEach(f => {
      const p = f.properties;
      if (p.tipo === 'recorrido') {
        L.polyline(f.geometry.coordinates.map(([lng, lat]) => [lat, lng]), { color: '#145447', weight: 3, dashArray: '8 6' }).addTo(capa);
        return;
      }
      const latLng = aLatLng(f.geometry);
      puntos.push(latLng);
      if (p.tipo === 'sede') {
        L.marker(latLng, { icon: iconoSede(), zIndexOffset: 1000 }).bindTooltip(`<b>${esc(p.nombre)}</b><br>Punto de partida`).addTo(capa);
      } else {
        L.marker(latLng, { icon: icono(`<div class="num">${p.orden}</div>`, 26) })
          .bindTooltip(`<b>${p.orden}. ${esc(p.mascota)}</b> (${esc(p.tutor)})<br>${esc(p.direccion)}<br>Cita: ${p.hora}`)
          .addTo(capa);
      }
    });
    if (puntos.length) mapaRef.current.fitBounds(L.latLngBounds(puntos), { padding: [40, 40], maxZoom: 15, animate: false });
  }, [ruta]);

  const visitas = ruta ? ruta.features.filter(f => f.properties.tipo === 'visita').map(f => f.properties) : [];

  return <>
    <section>
      <h2>Ruta de visitas a domicilio</h2>
      <p className="ayuda">Parte en la sede y va siempre a la visita más cercana que falta (distancia en línea recta).</p>
      <div className="fila-input" style={{ marginTop: '1rem' }}>
        {!esVeterinario && <label>Veterinario
          <Selector valor={idVeterinario} opciones={veterinarios} texto={v => `${v.nombre} (${v.sede})`} alCambiar={setIdVeterinario} />
        </label>}
        <label>Fecha
          <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} />
        </label>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {ruta && <div className="resumen-ruta">
        <div><b>{ruta.cantidad_visitas}</b>visitas</div>
        <div><b>{textoDistancia(ruta.distancia_total_m)}</b>distancia total</div>
      </div>}
      <div ref={divRef} className="mapa-chico" style={{ height: '460px' }} />
    </section>
    <section>
      <h2>Orden de las visitas</h2>
      {ruta && visitas.length === 0 && <p>No hay visitas a domicilio ese día.</p>}
      {visitas.length > 0 && <div className="table-wrap"><table>
        <thead><tr><th>Orden</th><th>Hora de la cita</th><th>Mascota</th><th>Tutor</th><th>Dirección</th><th>Desde el punto anterior</th><th>Estado</th></tr></thead>
        <tbody>{visitas.map(v => (
          <tr key={v.id_cita}><td>{v.orden}</td><td>{v.hora}</td><td>{v.mascota}</td><td>{v.tutor}</td>
            <td>{v.direccion}</td><td>{textoDistancia(v.tramo_m)}</td><td>{v.estado}</td></tr>
        ))}</tbody>
      </table></div>}
    </section>
  </>;
}

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import { CENTRO_SANTIAGO, aLatLng, aPunto, crearMapa, esc, icono, iconoSede, textoDistancia } from './mapa.js';

// eleccion de sede de dos formas: en el mapa (las 5 mas cercanas con horas libres) o en la lista con buscador
// (todas, ordenadas por distancia); la distancia se mide desde el domicilio o desde la ubicacion actual (GPS)
export default function SedesCercanas({ fecha, tipo, domicilio, valor, alCambiar }) {
  const { session } = useAuth();
  const aDomicilio = tipo === 'Domicilio';
  const [origen, setOrigen] = useState(domicilio);
  const [sedes, setSedes] = useState([]);
  const [filtro, setFiltro] = useState('');
  const [error, setError] = useState('');

  const divRef = useRef(null);
  const mapaRef = useRef(null);
  const capaRef = useRef(null);
  const origenRef = useRef(null);
  const actualRef = useRef({});
  actualRef.current = { aDomicilio, alCambiar };

  // la atencion a domicilio siempre se mide desde el domicilio (es lo que revisa el trigger de cobertura)
  useEffect(() => {
    if (aDomicilio || !origen) setOrigen(domicilio);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aDomicilio, domicilio]);

  // se piden las sedes ordenadas por distancia con sus horas libres en la fecha (a domicilio cuentan el traslado)
  useEffect(() => {
    if (!origen || !fecha) return setSedes([]);
    const [lng, lat] = origen.coordinates;
    api(`/sedes/cercanas?lat=${lat}&lng=${lng}&fecha=${fecha}&tipo=${tipo}`, { token: session.token })
      .then(geojson => setSedes(geojson.features))
      .catch(e => setError(e.message));
  }, [origen, fecha, tipo, session.token]);

  // se crea el mapa; clic en el mapa = mover el punto de referencia (no en atencion a domicilio)
  useEffect(() => {
    const mapa = crearMapa(divRef.current).setView(CENTRO_SANTIAGO, 11);
    capaRef.current = L.layerGroup().addTo(mapa);
    mapa.on('click', e => { if (!actualRef.current.aDomicilio) setOrigen(aPunto(e.latlng)); });
    mapaRef.current = mapa;
    return () => mapa.remove();
  }, []);

  const deshabilitada = s => s.properties.horas_libres === 0 || (aDomicilio && !s.properties.cubre_domicilio);
  const destacadas = sedes.filter(s => s.properties.destacada);

  // se dibuja el punto de referencia, las sedes destacadas (y la elegida) y sus zonas de cobertura
  useEffect(() => {
    const mapa = mapaRef.current;
    capaRef.current.clearLayers();
    origenRef.current?.remove();
    origenRef.current = null;
    if (!origen) return;

    origenRef.current = L.marker(aLatLng(origen), { draggable: !aDomicilio, icon: icono('<div class="pin"></div>', 22), zIndexOffset: 1000 })
      .bindTooltip(aDomicilio ? 'Domicilio' : 'Punto de referencia (arrástralo para ajustarlo)')
      .on('dragend', e => setOrigen(aPunto(e.target.getLatLng())))
      .addTo(mapa);

    const visibles = sedes.filter(s => s.properties.destacada || String(s.properties.id) === String(valor));
    visibles.forEach(s => {
      const p = s.properties;
      const elegida = String(p.id) === String(valor);
      if (aDomicilio) {
        L.circle(aLatLng(s.geometry), { radius: p.radio_cobertura_m, color: '#145447', weight: elegida ? 2 : 1,
          dashArray: '6 6', fillOpacity: elegida ? 0.08 : 0.02, interactive: false }).addTo(capaRef.current);
      }
      L.marker(aLatLng(s.geometry), { icon: iconoSede(elegida) })
        .bindTooltip(`<b>${esc(p.nombre)}</b><br>${textoDistancia(p.distancia_m)} · ${p.horas_libres} horas libres`
          + `${aDomicilio && !p.cubre_domicilio ? '<br>No atiende a domicilio en tu dirección' : ''}`)
        .on('click', () => { if (!deshabilitada(s)) actualRef.current.alCambiar(String(p.id)); })
        .addTo(capaRef.current);
    });
    const puntos = [aLatLng(origen), ...visibles.map(s => aLatLng(s.geometry))];
    mapa.fitBounds(L.latLngBounds(puntos), { padding: [30, 30], maxZoom: 14, animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sedes, origen, aDomicilio, valor]);

  // se pide la ubicacion actual al navegador
  function usarGps() {
    setError('');
    if (!navigator.geolocation) return setError('El navegador no permite obtener la ubicación.');
    navigator.geolocation.getCurrentPosition(
      pos => setOrigen(aPunto({ lat: pos.coords.latitude, lng: pos.coords.longitude })),
      () => setError('No se pudo obtener tu ubicación. Marca el punto en el mapa.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  const texto = filtro.trim().toLowerCase();
  const coincide = s => !texto || s.properties.nombre.toLowerCase().includes(texto) || s.properties.direccion.toLowerCase().includes(texto);
  const resto = sedes.filter(s => !s.properties.destacada && coincide(s));

  // una fila de la lista de sedes
  const fila = s => {
    const p = s.properties;
    return (
      <button type="button" key={p.id} disabled={deshabilitada(s)} className={String(p.id) === String(valor) ? 'active' : ''}
        onClick={() => alCambiar(String(p.id))}>
        <span>{p.nombre}</span><span>{textoDistancia(p.distancia_m)}</span>
        <small>
          {p.direccion} · {p.horas_libres ? `${p.horas_libres} horas libres` : 'sin horas libres ese día'}
          {aDomicilio && !p.cubre_domicilio && ' · no atiende a domicilio en tu dirección'}
        </small>
      </button>
    );
  };

  return (
    <div className="ubicacion">
      <div className="fila-input">
        <span className="ayuda" style={{ flex: 1 }}>
          {aDomicilio ? 'Distancias desde el domicilio (la atención a domicilio solo la dan las sedes que lo cubren).'
            : origen ? 'Distancias desde el punto rojo: arrástralo o haz clic en el mapa para cambiarlo.'
              : 'Sin domicilio registrado: usa tu ubicación actual o haz clic en el mapa.'}
        </span>
        {!aDomicilio && <>
          {domicilio && <button type="button" onClick={() => setOrigen(domicilio)}>Usar el domicilio</button>}
          <button type="button" onClick={usarGps}>Usar mi ubicación actual</button>
        </>}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div ref={divRef} className="mapa-chico" />
      <input placeholder="Buscar sede por nombre o dirección…" value={filtro} onChange={e => setFiltro(e.target.value)} />
      <div className="lista-sedes">
        {!sedes.length && <p className="ayuda" style={{ padding: '.6rem' }}>{fecha ? 'Elige el punto de referencia.' : 'Elige la fecha primero.'}</p>}
        {sedes.length > 0 && filtro && !sedes.some(s => coincide(s)) && <p className="ayuda" style={{ padding: '.6rem' }}>Ninguna sede coincide con “{filtro}”.</p>}
        {destacadas.some(coincide) && <><h4>Más cercanas con horas libres</h4>{destacadas.filter(coincide).map(fila)}</>}
        {resto.length > 0 && <><h4>Todas las sedes (por distancia)</h4>{resto.map(fila)}</>}
      </div>
    </div>
  );
}

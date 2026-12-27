import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { api } from '../services/api.js';
import { CENTRO_SANTIAGO, aLatLng, aPunto, crearMapa, icono } from './mapa.js';

// direccion + mapa para confirmar la ubicacion: se busca la direccion (Nominatim, desde el backend) y despues
// se arrastra el marcador (o se hace clic en el mapa) hasta el punto exacto; radio = circulo de cobertura en metros
export default function UbicacionPicker({ direccion, punto, radio, alCambiar, etiqueta = 'Dirección' }) {
  const divRef = useRef(null);
  const mapaRef = useRef(null);
  const marcadorRef = useRef(null);
  const circuloRef = useRef(null);
  // los handlers del mapa se crean una vez, asi que leen los valores actuales desde una ref
  const actualRef = useRef({ direccion, alCambiar });
  actualRef.current = { direccion, alCambiar };

  const [resultados, setResultados] = useState([]);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState('');

  // se crea el mapa una sola vez; clic en el mapa = mover el punto ahi
  useEffect(() => {
    const mapa = crearMapa(divRef.current).setView(punto ? aLatLng(punto) : CENTRO_SANTIAGO, punto ? 16 : 11);
    // si ya hay punto y radio (al editar una sede) se muestra la zona de cobertura completa
    if (punto && radio > 0) mapa.fitBounds(L.latLng(aLatLng(punto)).toBounds(radio * 2.2), { animate: false });
    mapa.on('click', e => actualRef.current.alCambiar({ direccion: actualRef.current.direccion, punto: aPunto(e.latlng) }));
    mapaRef.current = mapa;
    return () => {
      mapa.remove();
      marcadorRef.current = null;
      circuloRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // se dibuja el marcador (arrastrable) y el circulo de cobertura cuando cambian
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!punto) return;
    const latLng = aLatLng(punto);
    if (!marcadorRef.current) {
      marcadorRef.current = L.marker(latLng, { draggable: true, icon: icono('<div class="pin"></div>', 22) }).addTo(mapa);
      marcadorRef.current.on('dragend', e => actualRef.current.alCambiar({
        direccion: actualRef.current.direccion, punto: aPunto(e.target.getLatLng()),
      }));
    } else {
      marcadorRef.current.setLatLng(latLng);
    }
    circuloRef.current?.remove();
    circuloRef.current = radio > 0
      ? L.circle(latLng, { radius: radio, color: '#145447', weight: 2, dashArray: '6 6', fillOpacity: 0.06, interactive: false }).addTo(mapa)
      : null;
  }, [punto, radio]);

  // se mueve el mapa al punto elegido
  function centrar(nuevoPunto, ajustarRadio = true) {
    const mapa = mapaRef.current;
    if (ajustarRadio && radio > 0) mapa.fitBounds(L.latLng(aLatLng(nuevoPunto)).toBounds(radio * 2.2));
    else mapa.setView(aLatLng(nuevoPunto), 16);
  }

  // se busca la direccion en el backend; con un resultado se usa directo, con varios se elige de la lista
  async function buscar() {
    setError('');
    setResultados([]);
    if (!direccion?.trim()) return setError('Escribe la dirección primero.');
    setBuscando(true);
    try {
      const { features } = await api(`/geocodificar?direccion=${encodeURIComponent(direccion)}`);
      if (features.length === 0) setError('No se encontró la dirección. Marca el punto directamente en el mapa.');
      else if (features.length === 1) elegir(features[0]);
      else setResultados(features);
    } catch (e) {
      setError(e.message);
    } finally {
      setBuscando(false);
    }
  }

  // se usa un resultado de la busqueda
  function elegir(resultado) {
    setResultados([]);
    alCambiar({ direccion, punto: resultado.geometry });
    centrar(resultado.geometry);
  }

  return (
    <div className="ubicacion">
      <label>{etiqueta}
        <div className="fila-input">
          <input required value={direccion} placeholder="Calle, número y comuna"
            onChange={e => alCambiar({ direccion: e.target.value, punto })}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } }} />
          <button type="button" onClick={buscar} disabled={buscando}>{buscando ? 'Buscando…' : 'Buscar en el mapa'}</button>
        </div>
      </label>
      {resultados.length > 0 && <div className="resultados">
        <span>Elige el resultado correcto:</span>
        {resultados.map((r, i) => <button type="button" key={i} onClick={() => elegir(r)}>{r.properties.direccion}</button>)}
      </div>}
      {error && <p role="alert" className="error">{error}</p>}
      <div ref={divRef} className="mapa-chico" />
      <p className="ayuda">{punto ? 'Arrastra el marcador o haz clic en el mapa para ajustar la ubicación exacta.' : 'Busca la dirección o haz clic en el mapa para marcar la ubicación.'}</p>
    </div>
  );
}

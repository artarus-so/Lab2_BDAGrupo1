import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import { distanciaM, textoDistancia } from '../components/mapa.js';
import MapaVigilancia from '../components/vigilancia/MapaVigilancia.jsx';
import LineaTiempo from '../components/vigilancia/LineaTiempo.jsx';
import PanelVigilancia, { olvidarTutores, panelDePunto } from '../components/vigilancia/PanelVigilancia.jsx';
import {
  NIVELES, NOMBRE_NIVEL, NOMBRE_NIVEL_LEYENDA, agrupar, armarCasos, construirTramos, nivelPorZoom, tramosLeyenda,
} from '../components/vigilancia/datos.js';

// lo que se elige en la pagina se guarda aqui al salir, asi al ir a editar una ficha y volver el mapa sigue igual
let memoria = null;

// mapa de calor de enfermedades contagiosas (vista materializada mv_vigilancia_epidemiologica): se cargan todos
// los casos una vez y se filtran aqui por enfermedad, fechas y sede, sin volver a pedirlos
export default function VigilanciaPage({ irA }) {
  const { session } = useAuth();
  const token = session.token;
  const hoy = new Date();
  const inicial = memoria ?? {
    seleccion: null, idSede: null, nivel: 'region', fijo: false, anio: hoy.getFullYear(), mes: hoy.getMonth(),
    rango: null, panel: { vista: 'ranking' }, vista: null,
  };

  // datos que vienen de la API
  const [casos, setCasos] = useState([]);
  const [actualizada, setActualizada] = useState(null);
  const [territorio, setTerritorio] = useState(null);
  const [sedes, setSedes] = useState([]);
  const [enfermedades, setEnfermedades] = useState([]);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');

  // lo que elige el usuario
  const [seleccion, setSeleccion] = useState(inicial.seleccion);   // ids de enfermedades (null = todas)
  const [idSede, setIdSede] = useState(inicial.idSede);
  const [nivel, setNivel] = useState(inicial.nivel);
  const [fijo, setFijo] = useState(inicial.fijo);                  // candado
  const [anio, setAnio] = useState(inicial.anio);                  // null = todos
  const [mes, setMes] = useState(inicial.mes);                     // null = todos
  const [rango, setRango] = useState(inicial.rango);               // [desde, hasta] en los tramos (null = todos)
  const [panel, setPanel] = useState(inicial.panel);
  const [vista, setVista] = useState(inicial.vista);               // centro, zoom y limites del mapa
  const mapaRef = useRef(null);

  // se guarda lo elegido para la proxima vez que se abra la pagina
  useEffect(() => {
    memoria = { seleccion, idSede, nivel, fijo, anio, mes, rango, panel, vista: vista && { center: vista.center, zoom: vista.zoom } };
  }, [seleccion, idSede, nivel, fijo, anio, mes, rango, panel, vista]);

  // se cargan los casos (vista materializada), el territorio, las sedes y las enfermedades
  const cargarCasos = useCallback(() => api('/vigilancia', { token }).then(geojson => {
    setCasos(armarCasos(geojson));
    setActualizada(geojson.actualizada);
  }), [token]);

  useEffect(() => {
    Promise.all([
      cargarCasos(),
      api('/territorio', { token }).then(setTerritorio),
      api('/sedes', { token }).then(setSedes),
      api('/enfermedades', { token }).then(setEnfermedades),
    ]).catch(e => setError(e.message));
  }, [token, cargarCasos]);

  // se refresca la vista materializada a mano (sin esperar al cron de las 03:00)
  async function refrescar() {
    try {
      await api('/vigilancia/refrescar', { token, method: 'POST' });
      olvidarTutores();
      await cargarCasos();
      setMensaje('Vista materializada refrescada.');
    } catch (e) {
      setMensaje(e.message);
    }
  }

  // ---------- linea de tiempo ----------
  const anioInicio = casos.length ? Math.min(...casos.map(c => c.fecha.getFullYear())) : hoy.getFullYear() - 2;
  const tramos = useMemo(() => construirTramos(anio, mes, anioInicio), [anio, mes, anioInicio]);
  const [desde, hasta] = rango && rango[1] < tramos.length ? rango : [0, tramos.length - 1];
  const alCambiarRango = useCallback((d, h) => setRango([d, h]), []);
  const cambiarAnio = a => { setAnio(a); setMes(null); setRango(null); };
  const cambiarMes = m => { setMes(m); setRango(null); };

  // ---------- filtros ----------
  const sede = sedes.find(s => s.id === idSede) ?? null;
  const elegidas = seleccion ?? enfermedades.map(e => e.id);
  // por enfermedad y por el circulo de la sede elegida (sin fechas: sirve para las barras de la linea de tiempo)
  const sinFechas = useMemo(() => casos.filter(c => elegidas.includes(c.id_enfermedad)
    && (!sede || distanciaM(sede.ubicacion.coordinates[1], sede.ubicacion.coordinates[0], c.lat, c.lng) <= sede.radio_cobertura_m)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [casos, elegidas.join(), sede]);
  const filtrados = useMemo(() => {
    if (!tramos.length) return [];
    const ini = tramos[desde].ini, fin = tramos[hasta].fin;
    return sinFechas.filter(c => c.fecha >= ini && c.fecha <= fin);
  }, [sinFechas, tramos, desde, hasta]);
  const cuenta = useMemo(() => tramos.map(t => sinFechas.filter(c => c.fecha >= t.ini && c.fecha <= t.fin).length), [sinFechas, tramos]);
  const grupos = useMemo(() => agrupar(filtrados, nivel), [filtrados, nivel]);
  const max = Math.max(1, ...[...grupos.values()].map(g => g.total));

  // ---------- nombres de zonas (para el ranking) ----------
  const nombres = useMemo(() => {
    const n = { region: {}, provincia: {}, comuna: {} };
    if (territorio) {
      territorio.regiones.features.forEach(f => { n.region[f.properties.id] = f.properties.nombre; });
      territorio.provincias.features.forEach(f => { n.provincia[f.properties.id] = f.properties.nombre; });
      territorio.comunas.features.forEach(f => { n.comuna[f.properties.id] = f.properties.nombre; });
    }
    return n;
  }, [territorio]);
  const nombreZona = (nivelZona, id) => nombres[nivelZona]?.[id] ?? 'Sin comuna';

  // ---------- niveles, candado y sede ----------
  // con candado, o con una sede elegida, el nivel no cambia con el zoom
  const nivelFijo = fijo || Boolean(sede);
  function alZoom(z) {
    if (!nivelFijo) setNivel(nivelPorZoom(z));
  }
  function elegirNivel(n) {
    if (nivelFijo) setNivel(n);
    else mapaRef.current.zoomANivel(n);
  }
  function alternarCandado() {
    const nuevo = !fijo;
    setFijo(nuevo);
    if (!nuevo && vista) setNivel(nivelPorZoom(vista.zoom));
  }
  // al elegir una sede el nivel queda en detalle y el panel muestra su zona;
  // al quitarla el mapa no se mueve: vuelven todos los casos y el nivel vuelve a depender del zoom
  function elegirSede(s) {
    if (s) {
      setIdSede(s.id);
      setNivel('detalle');
      setPanel({ vista: 'sede' });
    } else {
      setIdSede(null);
      if (!fijo && vista) setNivel(nivelPorZoom(vista.zoom));
      setPanel({ vista: 'ranking' });
    }
  }
  const abrirPunto = clave => setPanel(panelDePunto(clave, casos, sede ? { vista: 'sede' } : { vista: 'ranking' }));
  const puntoElegido = panel.vista === 'tutor' ? `t${panel.idTutor}` : panel.vista === 'punto' ? panel.clave : null;

  // ---------- chips de enfermedades ----------
  const quitarEnfermedad = id => setSeleccion(elegidas.filter(e => e !== id));
  const agregarEnfermedad = valor => setSeleccion(valor === 'todas' ? null : [...elegidas, Number(valor)]);
  const libres = enfermedades.filter(e => !elegidas.includes(e.id));

  if (error) return <section><p role="alert" className="error">{error}</p></section>;

  return <>
    <div className="titulo-vig">
      <div>
        <h2>Vigilancia epidemiológica</h2>
        <p className="ayuda">Casos de enfermedades contagiosas según el domicilio del tutor (o la sede, si el tutor no tiene domicilio).
          Un caso es una mascota enferma: los controles a menos de 30 días de la ficha anterior son del mismo caso.</p>
      </div>
      <div className="acciones">
        {actualizada && <span>Vista actualizada: {new Date(actualizada).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' })}</span>}
        <button onClick={refrescar}>↻ Refrescar</button>
      </div>
    </div>
    {mensaje && <p>{mensaje}</p>}

    <div className="card filtros">
      <span className="etq">Enfermedades:</span>
      {enfermedades.filter(e => elegidas.includes(e.id)).map(e => (
        <span key={e.id} className="chip">{e.nombre}<button title="Quitar" onClick={() => quitarEnfermedad(e.id)}>×</button></span>
      ))}
      {libres.length > 0 && <select value="" onChange={e => e.target.value && agregarEnfermedad(e.target.value)}>
        <option value="">+ Agregar enfermedad</option>
        {libres.length > 1 && <option value="todas">Todas</option>}
        {libres.map(e => <option key={e.id} value={e.id}>{e.nombre}</option>)}
      </select>}
      <div className="resumen">
        <div><b>{filtrados.length}</b>casos</div>
        <div><b>{new Set(filtrados.map(c => c.id_comuna).filter(Boolean)).size}</b>comunas afectadas</div>
        <div><b>{new Set(filtrados.filter(c => c.en_domicilio).map(c => c.id_tutor)).size}</b>domicilios</div>
      </div>
    </div>

    <div className="grid-vig">
      <div className="card mapa-card">
        <div className="mapa-wrap">
          <MapaVigilancia ref={mapaRef} territorio={territorio} sedes={sedes} nivel={nivel} grupos={grupos} max={max}
            sedeElegida={sede} puntoElegido={puntoElegido} fijo={fijo} vistaInicial={inicial.vista}
            onZoom={alZoom} onVista={setVista} onPunto={abrirPunto} onSede={elegirSede} />
          <div className="niveles">
            <div className="grupo">
              {NIVELES.map(n => <button key={n} className={n === nivel ? 'active' : ''} onClick={() => elegirNivel(n)}>{NOMBRE_NIVEL[n]}</button>)}
            </div>
            <button className={`candado${nivelFijo ? ' on' : ''}`} disabled={Boolean(sede)} onClick={alternarCandado}
              title={sede ? 'Fijo en detalle mientras haya una sede elegida' : fijo ? 'Nivel fijo: clic para que vuelva a cambiar con el zoom' : 'Fijar el nivel: al hacer zoom no cambia'}>
              {nivelFijo ? '🔒' : '🔓'}
            </button>
          </div>
          <div className="leyenda">
            <div><b>Casos</b> por {NOMBRE_NIVEL_LEYENDA[nivel]}</div>
            <div className="rampa">{tramosLeyenda(max).map(t => <div key={t.texto}><span style={{ background: t.color }} />{t.texto}</div>)}</div>
            <div className="simb">
              <span><span className="sede-ico mini">✚</span> Sede</span>
              {nivel === 'detalle' && <span><span className="pto sede-caso mini" /> Casos sin domicilio (en la sede)</span>}
            </div>
          </div>
          {sede && <div className="sede-card">
            <h3>{sede.nombre}</h3>
            <p>Radio de atención a domicilio: {textoDistancia(sede.radio_cobertura_m)}</p>
            <p>{filtrados.length} casos dentro de la zona en el período</p>
            <button onClick={() => elegirSede(null)}>✕ Quitar filtro de sede</button>
          </div>}
        </div>
        {tramos.length > 0 && <LineaTiempo tramos={tramos} cuenta={cuenta} desde={desde} hasta={hasta} alCambiarRango={alCambiarRango}
          anio={anio} mes={mes} anios={Array.from({ length: hoy.getFullYear() - anioInicio + 1 }, (_, i) => hoy.getFullYear() - i)}
          alCambiarAnio={cambiarAnio} alCambiarMes={cambiarMes} />}
      </div>

      <PanelVigilancia panel={panel} setPanel={setPanel} casos={filtrados} todosLosCasos={casos} nivel={nivel}
        nombreZona={nombreZona} bounds={vista?.bounds} sede={sede} irA={irA}
        alAcercar={(nivelZona, id) => mapaRef.current.acercarZona(nivelZona, id)} />
    </div>
  </>;
}

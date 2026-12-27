import { useEffect, useRef, useState } from 'react';
import { MESES } from './datos.js';

// linea de tiempo: año y mes cambian el detalle de las barras (años -> meses -> dias) y la barra con dos perillas
// elige desde cuando hasta cuando se muestra; clic en una barra elige ese tramo y doble clic baja un nivel
export default function LineaTiempo({ tramos, cuenta, desde, hasta, alCambiarRango, anio, mes, anios, alCambiarAnio, alCambiarMes }) {
  const sliderRef = useRef(null);
  const [arrastrando, setArrastrando] = useState(null);
  const [reproduciendo, setReproduciendo] = useState(false);
  const hoy = new Date();
  const maximo = Math.max(1, ...cuenta);

  // ▶ avanza la ventana un tramo cada 0,8 s hasta llegar al final
  useEffect(() => {
    if (!reproduciendo) return;
    if (hasta >= tramos.length - 1) return setReproduciendo(false);
    const t = setTimeout(() => alCambiarRango(desde + 1, hasta + 1), 800);
    return () => clearTimeout(t);
  }, [reproduciendo, desde, hasta, tramos.length, alCambiarRango]);

  function reproducir() {
    if (reproduciendo) return setReproduciendo(false);
    // si la ventana ya esta al final, parte desde el principio con el mismo ancho
    if (hasta >= tramos.length - 1) alCambiarRango(0, hasta - desde);
    setReproduciendo(true);
  }

  // indice del tramo bajo el puntero
  const indiceEn = x => {
    const r = sliderRef.current.getBoundingClientRect();
    return Math.max(0, Math.min(tramos.length - 1, Math.floor((x - r.left) / r.width * tramos.length)));
  };

  // se mueve la perilla que se esta arrastrando; si "desde" pasa a "hasta" (o al reves) cambian de papel
  function mover(perilla, i) {
    if (perilla === 'desde' && i > hasta) { setArrastrando('hasta'); return alCambiarRango(hasta, i); }
    if (perilla === 'hasta' && i < desde) { setArrastrando('desde'); return alCambiarRango(i, desde); }
    if (perilla === 'desde') alCambiarRango(i, hasta);
    else alCambiarRango(desde, i);
  }

  function presionar(e) {
    const i = indiceEn(e.clientX);
    // si estan juntas gana la del pasado ("desde"); si no, la mas cercana al puntero
    const perilla = desde === hasta || Math.abs(i - desde) <= Math.abs(i - hasta) ? 'desde' : 'hasta';
    sliderRef.current.setPointerCapture(e.pointerId);
    setArrastrando(perilla);
    setReproduciendo(false);
    mover(perilla, i);
  }

  // doble clic en una barra: año -> sus meses, mes -> sus dias
  function bajar(i) {
    const tramo = tramos[i];
    if (anio === null) alCambiarAnio(tramo.ini.getFullYear());
    else if (mes === null) alCambiarMes(tramo.ini.getMonth());
  }

  const posicion = i => `${(i + 0.5) / tramos.length * 100}%`;
  const paso = tramos.length > 16 ? Math.ceil(tramos.length / 16) : 1;
  const rango = desde === hasta ? tramos[desde]?.largo : `${tramos[desde]?.largo} → ${tramos[hasta]?.largo}`;

  return (
    <div className="tiempo">
      <div className="tiempo-top">
        <label>Año{' '}
          <select value={anio ?? ''} onChange={e => { setReproduciendo(false); alCambiarAnio(e.target.value === '' ? null : Number(e.target.value)); }}>
            <option value="">Todos</option>
            {anios.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label>Mes{' '}
          <select value={mes ?? ''} disabled={anio === null}
            onChange={e => { setReproduciendo(false); alCambiarMes(e.target.value === '' ? null : Number(e.target.value)); }}>
            <option value="">Todos</option>
            {MESES.map((m, i) => (anio === hoy.getFullYear() && i > hoy.getMonth() ? null
              : <option key={m} value={i}>{m[0].toUpperCase() + m.slice(1)}</option>))}
          </select>
        </label>
        <button type="button" className="play" onClick={reproducir} title="Reproducir: la ventana avanza en el tiempo">{reproduciendo ? '❚❚' : '▶'}</button>
        <span className="rango">{rango}</span>
      </div>
      <div className="hist">
        {cuenta.map((n, i) => (
          <div key={i} className={`b${i >= desde && i <= hasta ? ' in' : ''}`} title={`${tramos[i].largo}: ${n} casos`}
            onClick={() => { setReproduciendo(false); alCambiarRango(i, i); }} onDoubleClick={() => bajar(i)}>
            <span style={{ height: `${n / maximo * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="slider" ref={sliderRef} onPointerDown={presionar}
        onPointerMove={e => arrastrando && mover(arrastrando, indiceEn(e.clientX))}
        onPointerUp={() => setArrastrando(null)} onPointerCancel={() => setArrastrando(null)}>
        <div className="pista" />
        <div className="sel" style={{ left: posicion(desde), width: `${(hasta - desde) / tramos.length * 100}%` }} />
        <div className={`thumb${arrastrando === 'desde' ? ' drag' : ''}`} style={{ left: posicion(desde) }} title="Desde" />
        <div className={`thumb${arrastrando === 'hasta' ? ' drag' : ''}`} style={{ left: posicion(hasta) }} title="Hasta" />
      </div>
      <div className="etiquetas">{tramos.map((t, i) => <span key={i}>{i % paso === 0 ? t.etq : ''}</span>)}</div>
    </div>
  );
}

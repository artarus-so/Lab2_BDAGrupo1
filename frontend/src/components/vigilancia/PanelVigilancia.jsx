import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../services/api.js';
import { textoDistancia } from '../mapa.js';
import { CAMPO_NIVEL, aFecha, agrupar, enfermedadesOrdenadas, fmtFecha } from './datos.js';

const TITULO_RANKING = { region: 'Regiones', provincia: 'Provincias', comuna: 'Comunas', detalle: 'Domicilios' };
const ICONO = { Perro: '🐕', Gato: '🐈', Ave: '🐦', Roedor: '🐹', Pez: '🐟' };
const textoVolver = v => (v.vista === 'sede' ? '← Volver a la zona de la sede' : v.vista === 'tutor' ? '← Volver al domicilio' : '← Volver al ranking');
const fechaCorta = texto => fmtFecha(aFecha(texto));

// panel lateral del mapa: ranking de zonas, zona de una sede, domicilio de un tutor o detalle de una ficha
// panel = { vista: 'ranking' | 'sede' | 'punto' | 'tutor' | 'ficha', ...datos de la vista, volver: panel anterior }
export default function PanelVigilancia({ panel, setPanel, casos, todosLosCasos, nivel, nombreZona, bounds, sede, alAcercar, irA }) {
  if (panel.vista === 'ficha') return <Ficha panel={panel} setPanel={setPanel} todosLosCasos={todosLosCasos} irA={irA} />;
  if (panel.vista === 'tutor') return <Tutor panel={panel} setPanel={setPanel} casos={casos} todosLosCasos={todosLosCasos} />;
  if (panel.vista === 'punto') return <PuntoSede panel={panel} setPanel={setPanel} todosLosCasos={todosLosCasos} />;
  if (panel.vista === 'sede' && sede) return <ZonaSede sede={sede} casos={casos} setPanel={setPanel} />;
  return <Ranking casos={casos} nivel={nivel} nombreZona={nombreZona} bounds={bounds} setPanel={setPanel} alAcercar={alAcercar} />;
}

// abre el punto de un grupo: un domicilio es un tutor; los casos ubicados en una sede pueden ser de varios tutores
export function panelDePunto(clave, todosLosCasos, volver) {
  const tutores = new Set(todosLosCasos.filter(c => c.clave === clave).map(c => c.id_tutor));
  if (tutores.size === 1) return { vista: 'tutor', idTutor: [...tutores][0], clave, volver };
  return { vista: 'punto', clave, volver };
}

// ranking de las zonas (o domicilios) con mas casos; en comuna y detalle solo las de la parte visible del mapa
function Ranking({ casos, nivel, nombreZona, bounds, setPanel, alAcercar }) {
  let filas = [...agrupar(casos, nivel).values()];
  const local = nivel === 'comuna' || nivel === 'detalle';
  if (local && bounds) filas = filas.filter(f => bounds.contains([f.lat, f.lng]));
  filas.sort((a, b) => b.total - a.total);
  const maximo = filas[0]?.total ?? 1;

  // clic: en un domicilio se abren sus fichas; en una zona el mapa se acerca y baja un nivel
  const abrir = f => (nivel === 'detalle' ? setPanel(panelDePunto(f.clave, casos, { vista: 'ranking' })) : alAcercar(nivel, f.clave));

  return (
    <div className="card panel">
      <h3>{TITULO_RANKING[nivel]} con más casos</h3>
      <p className="sub">{local ? 'En la zona visible del mapa.' : 'En todo Chile.'} {nivel === 'detalle' ? 'Clic para ver las fichas.' : 'Clic para acercarte.'}</p>
      <div className="scroll">
        {filas.length === 0 && <div className="vacio">Sin casos para los filtros elegidos.</div>}
        {filas.slice(0, 30).map(f => (
          <div key={f.clave} className="fila" onClick={() => abrir(f)}>
            <span>{nivel === 'detalle' ? (f.enDomicilio ? f.casos[0].tutor : 'Casos sin domicilio (en la sede)') : nombreZona(nivel, f.clave)}</span>
            <span className="n">{f.total}</span>
            <div className="barra"><span style={{ width: `${f.total / maximo * 100}%` }} /></div>
            <small>
              {nivel === 'detalle' && `${nombreZona('comuna', f.casos[0][CAMPO_NIVEL.comuna])} · `}
              {enfermedadesOrdenadas(f.porEnfermedad).map(([e, n]) => `${e} ${n}`).join(' · ')}
            </small>
          </div>
        ))}
      </div>
    </div>
  );
}

// datos de un tutor (se piden una vez y se guardan, asi volver atras no vuelve a pedirlos)
const tutoresCargados = new Map();
function useTutor(idTutor) {
  const { session } = useAuth();
  const [tutor, setTutor] = useState(tutoresCargados.get(idTutor) ?? null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (tutoresCargados.has(idTutor)) return setTutor(tutoresCargados.get(idTutor));
    api(`/vigilancia/tutores/${idTutor}`, { token: session.token })
      .then(t => { tutoresCargados.set(idTutor, t); setTutor(t); })
      .catch(e => setError(e.message));
  }, [idTutor, session.token]);
  return { tutor, error };
}
// al refrescar la vista se olvidan los tutores cargados (pueden haber cambiado sus fichas)
export const olvidarTutores = () => tutoresCargados.clear();

// caso al que pertenece una ficha (la vista materializada guarda las fichas de cada caso)
const casoDeFicha = (todosLosCasos, idFicha) => todosLosCasos.find(c => c.fichas.some(f => f.id === idFicha));

// insignias con el estado de cada vacuna del plan de la especie
function Vacunas({ vacunas }) {
  if (!vacunas.length) return <div className="vacs"><span className="vac mal">Su especie no tiene planes de vacunación</span></div>;
  return (
    <div className="vacs">
      {vacunas.map(v => (
        <span key={v.nombre_vacuna} className={`vac ${v.estado === 'Aplicada' ? 'ok' : 'mal'}`}
          title={v.ultima_dosis ? `Última dosis: ${fechaCorta(v.ultima_dosis)} (${v.dosis} de ${v.total_dosis})` : 'Sin dosis registradas'}>
          {v.nombre_vacuna} {v.estado === 'Aplicada' ? '✓' : `· ${v.estado.toLowerCase()}`}
        </span>
      ))}
    </div>
  );
}

// domicilio de un tutor: sus mascotas con vacunas y todas sus fichas (las de enfermedad contagiosa marcadas)
function Tutor({ panel, setPanel, casos, todosLosCasos }) {
  const { tutor, error } = useTutor(panel.idTutor);
  const volver = panel.volver ?? { vista: 'ranking' };
  const casosAqui = casos.filter(c => c.id_tutor === panel.idTutor);
  const enMapa = new Set(casosAqui.flatMap(c => c.fichas.map(f => f.id)));

  return (
    <div className="card panel">
      <button className="volver" onClick={() => setPanel(volver)}>{textoVolver(volver)}</button>
      {error && <p className="error">{error}</p>}
      {!tutor && !error && <p className="vacio">Cargando…</p>}
      {tutor && <>
        <h3>Domicilio de {tutor.nombre}</h3>
        <p className="sub">{casosAqui.length} caso{casosAqui.length === 1 ? '' : 's'} en el período</p>
        <div className="scroll">
          <div className="tutor"><b>{tutor.nombre}</b>
            <div>{tutor.direccion ?? 'Sin domicilio registrado'} · {tutor.correo}</div>
          </div>
          {tutor.mascotas.map(m => {
            const totalCasos = todosLosCasos.filter(c => c.id_mascota === m.id).length;
            return (
              <div key={m.id} className="mascota">
                <h4>{ICONO[m.especie] ?? '🐾'} {m.nombre} <small>{m.especie} · Mascota N° {m.id}{totalCasos ? ` · ${totalCasos} caso${totalCasos > 1 ? 's' : ''} en total` : ''}</small></h4>
                <Vacunas vacunas={m.vacunas} />
                {m.fichas.length === 0 && <p className="sub">Sin fichas.</p>}
                {m.fichas.map(f => {
                  const caso = f.id_enfermedad ? casoDeFicha(todosLosCasos, f.id) : null;
                  const control = caso && caso.fichas[0].id !== f.id;
                  return (
                    <div key={f.id} className={`ficha-item${f.id_enfermedad ? ' contagio' : ''}`}
                      onClick={() => setPanel({ vista: 'ficha', idTutor: tutor.id, idFicha: f.id, volver: panel })}>
                      <span className="f">{fechaCorta(f.fecha_hora)}</span>
                      <span>{f.enfermedad ? <><b>{f.enfermedad}</b>{control ? ' · control' : ''}</> : (f.diagnostico ?? 'Por atender')}
                        {enMapa.has(f.id) && <> · <i>en el mapa</i></>}</span>
                      <small>{f.veterinario} · {f.sede}</small>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </>}
    </div>
  );
}

// casos ubicados en una sede porque sus tutores no tenian domicilio: se elige el tutor
function PuntoSede({ panel, setPanel, todosLosCasos }) {
  const volver = panel.volver ?? { vista: 'ranking' };
  const porTutor = [...agruparPor(todosLosCasos.filter(c => c.clave === panel.clave), 'id_tutor').values()];
  return (
    <div className="card panel">
      <button className="volver" onClick={() => setPanel(volver)}>{textoVolver(volver)}</button>
      <h3>Casos sin domicilio</h3>
      <p className="sub">Tutores sin domicilio registrado: sus casos se ubican en la sede donde se atendieron.</p>
      <div className="scroll">
        {porTutor.map(g => (
          <div key={g.clave} className="fila" onClick={() => setPanel({ vista: 'tutor', idTutor: g.clave, volver: panel })}>
            <span>{g.casos[0].tutor}</span><span className="n">{g.casos.length}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// detalle de una ficha, sin salir del mapa; "Abrir en Fichas Clinicas" la abre en su formulario para editarla
function Ficha({ panel, setPanel, todosLosCasos, irA }) {
  const { tutor, error } = useTutor(panel.idTutor);
  const volver = panel.volver;
  const mascota = tutor?.mascotas.find(m => m.fichas.some(f => f.id === panel.idFicha));
  const ficha = mascota?.fichas.find(f => f.id === panel.idFicha);
  const caso = ficha?.id_enfermedad ? casoDeFicha(todosLosCasos, ficha.id) : null;
  const numero = caso ? caso.fichas.findIndex(f => f.id === ficha.id) : -1;

  return (
    <div className="card panel">
      <button className="volver" onClick={() => setPanel(volver)}>{textoVolver(volver)}</button>
      {error && <p className="error">{error}</p>}
      {!ficha && !error && <p className="vacio">Cargando…</p>}
      {ficha && <>
        <h3>Ficha clínica #{ficha.id}</h3>
        <p className="sub">{mascota.nombre} ({mascota.especie}, mascota N° {mascota.id}) · Tutor: {tutor.nombre}</p>
        <button style={{ marginBottom: '.6rem' }} onClick={() => irA('fichas', { idFicha: ficha.id, volver: 'vigilancia' })}>✎ Abrir en Fichas Clínicas</button>
        <div className="scroll detalle">
          <dl>
            <dt>Fecha</dt><dd>{fechaCorta(ficha.fecha_hora)} {ficha.fecha_hora.slice(11)}</dd>
            <dt>Atención</dt><dd>{ficha.tipo_atencion} · {ficha.sede}</dd>
            <dt>Veterinario</dt><dd>{ficha.veterinario}</dd>
            <dt>Estado</dt><dd>{ficha.abierta ? 'Abierta' : 'Cerrada'}</dd>
            <dt>Enfermedad</dt><dd>{ficha.enfermedad ? <span className="etiqueta-enf">{ficha.enfermedad}</span>
              : ficha.enfermedad_otra ? `Otra (no listada): ${ficha.enfermedad_otra}` : 'Ninguna contagiosa'}</dd>
            {caso && <><dt>Caso</dt><dd>{numero === 0 ? 'Primera ficha del caso' : `Control N° ${numero} del caso iniciado el ${fmtFecha(caso.fecha)}`}
              {' '}({caso.fichas.length} ficha{caso.fichas.length > 1 ? 's' : ''}, cuenta como 1 caso)</dd></>}
            <dt>Diagnóstico</dt><dd>{ficha.diagnostico ?? '—'}</dd>
            <dt>Tratamiento</dt><dd>{ficha.tratamiento ?? '—'}</dd>
            <dt>Recetas</dt><dd>{ficha.recetas.length ? ficha.recetas.map(r => `${r.medicamento} x${r.cantidad}`).join(', ') : '—'}</dd>
          </dl>
          <h4 style={{ margin: '.25rem 0 .4rem', fontSize: '.9rem' }}>Vacunas de {mascota.nombre}</h4>
          <table>
            <thead><tr><th>Vacuna</th><th>Última dosis</th><th /></tr></thead>
            <tbody>
              {mascota.vacunas.map(v => (
                <tr key={v.nombre_vacuna}><td>{v.nombre_vacuna}</td><td>{v.ultima_dosis ? fechaCorta(v.ultima_dosis) : '—'}</td>
                  <td><span className={`vac ${v.estado === 'Aplicada' ? 'ok' : 'mal'}`}>{v.estado}</span></td></tr>
              ))}
              {mascota.vacunas.length === 0 && <tr><td colSpan="3">Su especie no tiene planes de vacunación</td></tr>}
            </tbody>
          </table>
        </div>
      </>}
    </div>
  );
}

// zona de una sede: todos los casos dentro de su circulo, agrupados por tutor y mascota
function ZonaSede({ sede, casos, setPanel }) {
  const grupos = [...agruparPor(casos, 'id_tutor').values()].sort((a, b) => b.casos.length - a.casos.length);
  const volverAqui = { vista: 'sede' };
  return (
    <div className="card panel">
      <h3>Zona de {sede.nombre}</h3>
      <p className="sub">{casos.length} caso{casos.length === 1 ? '' : 's'} en el período · {grupos.length} tutor{grupos.length === 1 ? '' : 'es'}
        {' '}· radio {textoDistancia(sede.radio_cobertura_m)}</p>
      <div className="scroll">
        {grupos.length === 0 && <div className="vacio">Sin casos dentro de la zona para los filtros elegidos.</div>}
        {grupos.map(g => (
          <div key={g.clave}>
            <div className="tutor"><b>{g.casos[0].tutor}</b> · {g.casos.length} caso{g.casos.length === 1 ? '' : 's'}
              {!g.casos[0].en_domicilio && <div>Sin domicilio registrado (caso ubicado en la sede)</div>}
              <div><a href="#" onClick={e => { e.preventDefault(); setPanel({ vista: 'tutor', idTutor: g.clave, volver: volverAqui }); }}>Ver todas sus fichas →</a></div>
            </div>
            {[...agruparPor(g.casos, 'id_mascota').values()].map(m => (
              <div key={m.clave} className="mascota">
                <h4>{m.casos[0].mascota} <small>Mascota N° {m.clave}</small></h4>
                {m.casos.flatMap(c => c.fichas.map((f, i) => ({ ...f, caso: c, control: i > 0 })))
                  .sort((a, b) => b.fecha.localeCompare(a.fecha))
                  .map(f => (
                    <div key={f.id} className="ficha-item contagio"
                      onClick={() => setPanel({ vista: 'ficha', idTutor: g.clave, idFicha: f.id, volver: volverAqui })}>
                      <span className="f">{fechaCorta(f.fecha)}</span>
                      <span><b>{f.caso.enfermedad}</b>{f.control ? ' · control' : ''}</span>
                    </div>
                  ))}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// se agrupan casos por un campo: Map(valor -> { clave, casos })
function agruparPor(casos, campo) {
  const grupos = new Map();
  casos.forEach(c => {
    if (!grupos.has(c[campo])) grupos.set(c[campo], { clave: c[campo], casos: [] });
    grupos.get(c[campo]).casos.push(c);
  });
  return grupos;
}

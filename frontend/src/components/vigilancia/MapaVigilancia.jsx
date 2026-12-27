import { useEffect, useImperativeHandle, useRef } from 'react';
import L from 'leaflet';
import { VISTA_CHILE, crearMapa, esc, icono, iconoSede } from '../mapa.js';
import { CENTRO_CHILE, RAMPA, SIGUIENTE, ZOOM_INICIO, ZOOM_NIVEL, claseDe, enfermedadesOrdenadas } from './datos.js';

// mapa de calor de Leaflet: pinta las zonas del nivel (o los puntos en el nivel detalle) con los grupos que le pasa
// la pagina, y le avisa los cambios de zoom, de vista y los clics en puntos y sedes
export default function MapaVigilancia({
  ref, territorio, sedes, nivel, grupos, max, sedeElegida, puntoElegido, fijo, vistaInicial,
  onZoom, onVista, onPunto, onSede,
}) {
  const divRef = useRef(null);
  const mapaRef = useRef(null);
  const capasRef = useRef(null);
  const detalleRef = useRef(null);
  const sedesRef = useRef(null);
  const circuloRef = useRef(null);
  const sedeAnteriorRef = useRef(null);
  // los handlers de Leaflet se crean una vez, asi que leen las funciones actuales desde una ref
  const avisos = useRef({});
  avisos.current = { onZoom, onVista, onPunto, onSede };

  // clic en una zona: se acerca a ella y siempre baja un nivel (region -> provincia -> comuna -> detalle);
  // si la zona cabe con mas zoom se acerca mas, pero nunca menos que el zoom donde empieza el nivel siguiente
  function bajarNivel(bounds, nivelZona) {
    const siguiente = SIGUIENTE[nivelZona];
    if (!siguiente) return;
    const mapa = mapaRef.current;
    const zoom = Math.min(mapa.getMaxZoom(), Math.max(mapa.getBoundsZoom(bounds, false, L.point(20, 20)), ZOOM_INICIO[siguiente]));
    mapa.setView(bounds.getCenter(), zoom);
  }

  // lo que la pagina le puede pedir al mapa
  useImperativeHandle(ref, () => ({
    zoomANivel: n => mapaRef.current.setView(mapaRef.current.getCenter(), ZOOM_NIVEL[n]),
    acercarZona: (nivelZona, id) => capasRef.current?.[nivelZona].eachLayer(l => {
      if (l.feature.properties.id === id) bajarNivel(l.getBounds(), nivelZona);
    }),
  }));

  // se crea el mapa; con el zoom minimo se ve Chile completo y queda al centro
  useEffect(() => {
    const mapa = crearMapa(divRef.current, { maxBounds: [[-62, -105], [-11.5, -37]], maxBoundsViscosity: 0.8 });
    if (vistaInicial) mapa.setView(vistaInicial.center, vistaInicial.zoom);
    else mapa.fitBounds(VISTA_CHILE);
    mapa.setMinZoom(mapa.getBoundsZoom(VISTA_CHILE));
    const avisarVista = () => avisos.current.onVista({ center: mapa.getCenter(), zoom: mapa.getZoom(), bounds: mapa.getBounds() });
    mapa.on('zoomend', () => {
      if (mapa.getZoom() <= mapa.getMinZoom()) mapa.panTo(CENTRO_CHILE, { animate: false });
      avisos.current.onZoom(mapa.getZoom());
    });
    mapa.on('moveend', avisarVista);
    detalleRef.current = L.layerGroup();
    sedesRef.current = L.layerGroup().addTo(mapa);
    mapaRef.current = mapa;
    avisarVista();
    return () => mapa.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // se crean las capas de regiones, provincias y comunas cuando llega el territorio
  useEffect(() => {
    if (!territorio) return;
    const capa = (geojson, nivelZona) => L.geoJSON(geojson, {
      onEachFeature: (_, layer) => layer.on('click', () => bajarNivel(layer.getBounds(), nivelZona)),
    });
    capasRef.current = {
      region: capa(territorio.regiones, 'region'),
      provincia: capa(territorio.provincias, 'provincia'),
      comuna: capa(territorio.comunas, 'comuna'),
    };
    return () => Object.values(capasRef.current).forEach(c => c.remove());
  }, [territorio]);

  // se pintan las zonas del nivel actual (o los puntos del detalle) con la escala de color
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!capasRef.current) return;
    Object.entries(capasRef.current).forEach(([nivelCapa, capa]) => {
      if (nivelCapa !== nivel) return capa.remove();
      capa.addTo(mapa);
      capa.eachLayer(layer => {
        const { id, nombre } = layer.feature.properties;
        const grupo = grupos.get(id);
        const color = grupo ? RAMPA[claseDe(grupo.total, max)] : null;
        layer.setStyle({
          color: color ? '#ffffff' : '#9fb0ad', weight: nivelCapa === 'comuna' ? 1 : 1.5, opacity: 1,
          fillColor: color ?? '#dfe6e4', fillOpacity: color ? 0.88 : 0.45,
        });
        const html = `<div class="tt"><b>${esc(nombre)}</b><br>${grupo ? `${grupo.total} caso${grupo.total > 1 ? 's' : ''}${tablaEnfermedades(grupo)}` : 'Sin casos en el período'}</div>`;
        if (layer.getTooltip()) layer.setTooltipContent(html);
        else layer.bindTooltip(html, { sticky: true });
      });
    });

    const detalle = detalleRef.current;
    detalle.clearLayers();
    if (nivel !== 'detalle') return void detalle.remove();
    detalle.addTo(mapa);
    grupos.forEach(g => {
      const clase = claseDe(g.total, max);
      const tamano = 18 + Math.min(g.total, 10) * 1.8;
      const elegido = g.clave === puntoElegido;
      const html = `<div class="pto${g.enDomicilio ? '' : ' sede-caso'}${clase < 2 ? ' claro' : ''}${elegido ? ' sel' : ''}"
        style="width:${tamano}px;height:${tamano}px;background:${RAMPA[clase]}">${g.total > 1 ? g.total : ''}</div>`;
      const quien = g.enDomicilio ? g.casos[0].tutor : 'Casos sin domicilio (ubicados en la sede)';
      L.marker([g.lat, g.lng], { icon: icono(html, tamano), zIndexOffset: g.total * 10 + (elegido ? 1000 : 0) })
        .bindTooltip(`<div class="tt"><b>${esc(quien)}</b><br>${g.total} caso${g.total > 1 ? 's' : ''}<br><i>Clic para ver las fichas</i></div>`)
        .on('click', () => avisos.current.onPunto(g.clave))
        .addTo(detalle);
    });
  }, [nivel, grupos, max, puntoElegido, territorio]);

  // se dibujan las sedes y el circulo de la sede elegida (al elegirla, el mapa se acerca al circulo si no hay candado)
  useEffect(() => {
    const mapa = mapaRef.current;
    sedesRef.current.clearLayers();
    sedes.forEach(s => {
      const elegida = sedeElegida?.id === s.id;
      L.marker([s.ubicacion.coordinates[1], s.ubicacion.coordinates[0]], { icon: iconoSede(elegida), zIndexOffset: 5000 })
        .bindTooltip(`<div class="tt"><b>${esc(s.nombre)}</b><br>Atención a domicilio: ${(s.radio_cobertura_m / 1000).toLocaleString('es-CL')} km<br>
          <i>${elegida ? 'Clic para quitar el filtro' : 'Clic para ver solo su zona'}</i></div>`)
        .on('click', () => avisos.current.onSede(elegida ? null : s))
        .addTo(sedesRef.current);
    });

    circuloRef.current?.remove();
    circuloRef.current = null;
    if (sedeElegida) {
      const centro = [sedeElegida.ubicacion.coordinates[1], sedeElegida.ubicacion.coordinates[0]];
      circuloRef.current = L.circle(centro, {
        radius: sedeElegida.radio_cobertura_m, color: '#145447', weight: 2, dashArray: '6 6', fillOpacity: 0.04, interactive: false,
      }).addTo(mapa);
      if (sedeAnteriorRef.current !== sedeElegida.id && !fijo) mapa.fitBounds(circuloRef.current.getBounds(), { padding: [30, 30] });
    }
    sedeAnteriorRef.current = sedeElegida?.id ?? null;
  }, [sedes, sedeElegida, fijo]);

  return <div ref={divRef} className="mapa-vig" />;
}

// tabla de casos por enfermedad para los tooltips
function tablaEnfermedades(grupo) {
  return `<table>${enfermedadesOrdenadas(grupo.porEnfermedad).map(([nombre, n]) => `<tr><td>${esc(nombre)}</td><td>${n}</td></tr>`).join('')}</table>`;
}

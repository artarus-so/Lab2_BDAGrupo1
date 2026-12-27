// utilidades del mapa de vigilancia: niveles, escala de color, linea de tiempo y casos

// ---------- niveles del mapa segun el zoom ----------
export const NIVELES = ['region', 'provincia', 'comuna', 'detalle'];
export const NOMBRE_NIVEL = { region: 'Región', provincia: 'Provincia', comuna: 'Comuna', detalle: 'Detalle' };
export const NOMBRE_NIVEL_LEYENDA = { region: 'región', provincia: 'provincia', comuna: 'comuna', detalle: 'domicilio' };
// campo de cada caso con el id de la zona del nivel
export const CAMPO_NIVEL = { region: 'id_region', provincia: 'id_provincia', comuna: 'id_comuna' };
export const nivelPorZoom = z => (z < 7 ? 'region' : z < 9.5 ? 'provincia' : z < 13 ? 'comuna' : 'detalle');
// zoom al apretar el boton de un nivel, y zoom donde empieza cada nivel (los mismos cortes de nivelPorZoom)
export const ZOOM_NIVEL = { region: 5, provincia: 8, comuna: 11, detalle: 14 };
export const ZOOM_INICIO = { provincia: 7, comuna: 9.5, detalle: 13 };
export const SIGUIENTE = { region: 'provincia', provincia: 'comuna', comuna: 'detalle' };
export const CENTRO_CHILE = [-36.75, -71];

// ---------- escala de color ----------
// rampa secuencial de un solo tono (claro = pocos casos, oscuro = muchos)
export const RAMPA = ['#fee8d8', '#fdc9a9', '#fba77a', '#f4804c', '#e35a2a', '#c13f17', '#93290c'];
// escala relativa con raiz cuadrada: el color mas oscuro es la zona con mas casos de lo que se esta viendo, y los
// tramos se reparten sobre la raiz de los casos para que las zonas con pocos casos no queden todas del mismo color
export const claseDe = (n, max) => Math.max(0, Math.min(RAMPA.length - 1, Math.ceil(Math.sqrt(n / max) * RAMPA.length) - 1));

// textos de la leyenda (con pocos casos se omiten los tramos vacios)
export function tramosLeyenda(max) {
  const salida = [];
  for (let i = 0; i < RAMPA.length; i++) {
    const desde = Math.floor(max * (i / RAMPA.length) ** 2) + 1;
    const hasta = Math.floor(max * ((i + 1) / RAMPA.length) ** 2);
    if (hasta >= desde) salida.push({ color: RAMPA[i], texto: desde === hasta ? String(desde) : `${desde}–${hasta}` });
  }
  return salida;
}

// ---------- fechas ----------
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const fmtFecha = d => d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' });
// 'AAAA-MM-DD' o 'AAAA-MM-DD HH:MI' a una fecha local (sin correr la hora por la zona horaria)
export function aFecha(texto) {
  const [a, m, d, h = 0, min = 0] = texto.split(/[- :]/).map(Number);
  return new Date(a, m - 1, d, h, min);
}
const finDelDia = d => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

// tramos de la linea de tiempo: sin año = un tramo por año, con año = por mes, con mes = por dia
export function construirTramos(anio, mes, anioInicio) {
  const hoy = new Date();
  const tramos = [];
  if (anio === null) {
    for (let a = anioInicio; a <= hoy.getFullYear(); a++) {
      tramos.push({ ini: new Date(a, 0, 1), fin: finDelDia(new Date(a, 11, 31)), etq: String(a), largo: String(a) });
    }
  } else if (mes === null) {
    for (let m = 0; m < 12 && new Date(anio, m, 1) <= hoy; m++) {
      tramos.push({ ini: new Date(anio, m, 1), fin: finDelDia(new Date(anio, m + 1, 0)), etq: MESES[m].slice(0, 3), largo: `${MESES[m]} ${anio}` });
    }
  } else {
    const ultimo = new Date(anio, mes + 1, 0).getDate();
    for (let d = 1; d <= ultimo && new Date(anio, mes, d) <= hoy; d++) {
      const dia = new Date(anio, mes, d);
      tramos.push({ ini: dia, fin: finDelDia(dia), etq: String(d), largo: fmtFecha(dia) });
    }
  }
  return tramos;
}

// ---------- casos ----------
// se pasa el GeoJSON de /vigilancia a una lista de casos; "clave" agrupa los casos de un mismo punto del mapa
// (el domicilio del tutor, o la sede si el tutor no tenia domicilio)
export function armarCasos(geojson) {
  return geojson.features.map(f => {
    const p = f.properties;
    const [lng, lat] = f.geometry.coordinates;
    return {
      ...p,
      lat, lng,
      fecha: aFecha(p.dia),
      clave: p.en_domicilio ? `t${p.id_tutor}` : `s${lat},${lng}`,
    };
  });
}

// se cuentan los casos por zona (o por punto en el nivel detalle), con el detalle por enfermedad
export function agrupar(casos, nivel) {
  const grupos = new Map();
  casos.forEach(c => {
    const clave = nivel === 'detalle' ? c.clave : c[CAMPO_NIVEL[nivel]];
    if (!clave) return;
    if (!grupos.has(clave)) grupos.set(clave, { clave, lat: c.lat, lng: c.lng, enDomicilio: c.en_domicilio, total: 0, porEnfermedad: {}, casos: [] });
    const g = grupos.get(clave);
    g.total++;
    g.porEnfermedad[c.enfermedad] = (g.porEnfermedad[c.enfermedad] ?? 0) + 1;
    g.casos.push(c);
  });
  return grupos;
}

// enfermedades de un grupo de la mas a la menos frecuente: [[nombre, casos], ...]
export const enfermedadesOrdenadas = porEnfermedad => Object.entries(porEnfermedad).sort((a, b) => b[1] - a[1]);

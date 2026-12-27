// lista desplegable con una opcion por elemento; si es opcional se puede dejar vacia (textoVacio, por defecto Ninguno)
export default function Selector({ valor, opciones, texto, alCambiar, opcional = false, textoVacio = 'Ninguno' }) {
  return (
    <select required={!opcional} value={valor} onChange={e => alCambiar(e.target.value)}>
      <option value="">{opcional ? textoVacio : 'Selecciona…'}</option>
      {opciones.map(opcion => (
        <option key={opcion.id} value={opcion.id}>{texto(opcion)}</option>
      ))}
    </select>
  );
}

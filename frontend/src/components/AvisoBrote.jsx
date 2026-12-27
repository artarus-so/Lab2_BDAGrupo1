import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import { textoDistancia } from './mapa.js';

// aviso de brote para el tutor: se pide al entrar (Layout se monta en cada inicio de sesion) y se calcula en ese momento,
// asi aparece cada vez hasta que ya no se cumplan las condiciones
export default function AvisoBrote() {
  const { session } = useAuth();
  const [alertas, setAlertas] = useState([]);
  const [cerrado, setCerrado] = useState(false);

  useEffect(() => {
    api('/alertas/mis-alertas', { token: session.token }).then(setAlertas).catch(() => setAlertas([]));
  }, [session.token]);

  if (cerrado || alertas.length === 0) return null;

  return (
    <div className="aviso-brote" role="alert">
      <div>
        <b>⚠ Ten cuidado: hay un brote cerca de tu domicilio</b>
        <ul>
          {alertas.map(a => (
            <li key={`${a.id_mascota}-${a.id_enfermedad}`}>
              {a.casos} casos recientes de <b>{a.enfermedad}</b> a {textoDistancia(a.distancia_m)} de tu domicilio,
              una enfermedad que puede afectar a {a.mascota} ({a.especie}).
            </li>
          ))}
        </ul>
        <p>Si notas algún síntoma o tienes sospechas, lleva a tu mascota al veterinario.</p>
      </div>
      <button onClick={() => setCerrado(true)}>Entendido</button>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useAuth } from './context/AuthContext.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import ListPage from './pages/ListPage.jsx';
import MascotasPage from './pages/MascotasPage.jsx';
import CitasPage from './pages/CitasPage.jsx';
import FichasPage from './pages/FichasPage.jsx';
import VacunasPage from './pages/VacunasPage.jsx';
import PersonalPage from './pages/PersonalPage.jsx';
import SedesPage from './pages/SedesPage.jsx';
import InventarioPage from './pages/InventarioPage.jsx';
import EstadisticasPage from './pages/EstadisticasPage.jsx';
import RutaPage from './pages/RutaPage.jsx';
import EnfermedadesPage from './pages/EnfermedadesPage.jsx';
import VigilanciaPage from './pages/VigilanciaPage.jsx';
import AlertasPage from './pages/AlertasPage.jsx';

// se muestra el login o, si hay sesion, el menu con la pagina elegida
export default function App() {
  const { session } = useAuth();
  // pagina actual y datos que le pasa otra pagina (por ejemplo, el mapa abre una ficha en Fichas Clinicas)
  const [vista, setVista] = useState({ page: 'inicio', params: {} });
  const irA = (page, params = {}) => setVista({ page, params });

  // cada vez que alguien entra o sale, se vuelve al inicio
  useEffect(() => {
    setVista({ page: 'inicio', params: {} });
  }, [session]);

  if (!session) return <Login />;

  // el key hace que cada pagina empiece de cero (por ejemplo, en la pagina 1 de su tabla)
  return (
    <Layout page={vista.page} setPage={irA}>
      <Page key={`${vista.page}-${JSON.stringify(vista.params)}`} page={vista.page} params={vista.params} irA={irA} />
    </Layout>
  );
}

// se elige que pantalla mostrar segun el boton del menu
function Page({ page, params, irA }) {
  if (page === 'mascotas') return <MascotasPage />;
  if (page === 'citas') return <CitasPage />;
  if (page === 'fichas') return <FichasPage params={params} irA={irA} />;
  if (page === 'vacunas') return <VacunasPage />;
  if (page === 'personal') return <PersonalPage />;
  if (page === 'sedes') return <SedesPage />;
  if (page === 'inventario') return <InventarioPage />;
  if (page === 'auditoria') {
    return <ListPage title="Auditoría de fichas cerradas" endpoint="/auditoria" columns={[
      ['fecha_modificacion', 'Fecha'], ['mascota', 'Mascota'], ['diagnostico_anterior', 'Diagnóstico anterior'],
      ['diagnostico_nuevo', 'Diagnóstico nuevo'], ['modificado_por', 'Modificado por'],
    ]} />;
  }
  if (page === 'estadisticas') return <EstadisticasPage />;
  if (page === 'ruta') return <RutaPage />;
  if (page === 'enfermedades') return <EnfermedadesPage />;
  if (page === 'vigilancia') return <VigilanciaPage irA={irA} />;
  if (page === 'alertas') return <AlertasPage />;
  return <Dashboard />;
}

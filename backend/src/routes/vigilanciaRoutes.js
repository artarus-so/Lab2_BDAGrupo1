import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import * as controller from '../controllers/vigilanciaController.js';

const soloAdmin = authorize('Administrador');
const soloTutor = authorize('Tutor');

const router = Router();
// todas las rutas de este archivo piden token
router.use(authenticate);

// vigilancia epidemiologica (vista materializada)
router.get('/vigilancia', soloAdmin, controller.getCasos);
router.get('/vigilancia/comunas', soloAdmin, controller.getCasosPorComuna);
router.get('/vigilancia/tutores/:id', soloAdmin, controller.getTutor);
router.post('/vigilancia/refrescar', soloAdmin, controller.postRefrescar);

// alerta de brote: el admin ve los focos y a quien se avisa; el tutor ve solo sus avisos
router.get('/alertas/brote', soloAdmin, controller.getAlertaBrote);
router.get('/alertas/mis-alertas', soloTutor, controller.getMisAlertas);

// configuracion de la alerta de brote (radio, dias y cantidad de casos)
router.get('/configuracion', soloAdmin, controller.getConfiguracion);
router.put('/configuracion', soloAdmin, controller.putConfiguracion);

export default router;

import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import * as controller from '../controllers/ubicacionController.js';

const router = Router();

// direccion -> coordenadas; no pide token porque se usa al crear la cuenta de tutor
router.get('/geocodificar', controller.getGeocodificar);

// poligonos de regiones, provincias y comunas para el mapa de vigilancia
router.get('/territorio', authenticate, authorize('Administrador'), controller.getTerritorio);

export default router;

import { Router } from 'express';
import { ROLES } from '../config/constants';
import { employeeController } from '../controllers';
import {
  authenticate,
  authorize,
  validateBody,
  validateParams,
  validateQuery,
} from '../middlewares';
import {
  changeAssignmentSchema,
  changeEmploymentStatusSchema,
  createDirectHireSchema,
  employeeIdParamSchema,
  listEmployeesQuerySchema,
  updateEmployeeSchema,
} from '../validators';

const router = Router();

router.use(authenticate);

// Self-service profile & safe non-PII supervisor summary (must precede `/:id`)
router.get('/me', employeeController.getMe);
router.get('/me/supervisor', employeeController.getMySupervisor);

// Read endpoints: RLS scopes HR Admin (all), Supervisor (team + self), Employee (self)
router.get('/', validateQuery(listEmployeesQuerySchema), employeeController.list);
router.get('/:id', validateParams(employeeIdParamSchema), employeeController.getById);
router.get('/:id/history', validateParams(employeeIdParamSchema), employeeController.getHistory);

// Write endpoints: HR Admin only
router.post(
  '/',
  authorize(ROLES.HR_ADMIN),
  validateBody(createDirectHireSchema),
  employeeController.createDirectHire
);
router.patch(
  '/:id',
  authorize(ROLES.HR_ADMIN),
  validateParams(employeeIdParamSchema),
  validateBody(updateEmployeeSchema),
  employeeController.update
);
router.patch(
  '/:id/assignment',
  authorize(ROLES.HR_ADMIN),
  validateParams(employeeIdParamSchema),
  validateBody(changeAssignmentSchema),
  employeeController.changeAssignment
);
router.patch(
  '/:id/status',
  authorize(ROLES.HR_ADMIN),
  validateParams(employeeIdParamSchema),
  validateBody(changeEmploymentStatusSchema),
  employeeController.changeStatus
);

export default router;

import { Router } from 'express';
import { ROLES } from '../config/constants';
import { setupController } from '../controllers';
import {
  authenticate,
  authorize,
  validateBody,
  validateParams,
  validateQuery,
} from '../middlewares';
import {
  createDepartmentSchema,
  createEmploymentTypeSchema,
  createHolidaySchema,
  createLeaveTypeSchema,
  createPositionSchema,
  listHolidaysQuerySchema,
  listPositionsQuerySchema,
  listSetupQuerySchema,
  setupIdParamSchema,
  updateDepartmentSchema,
  updateEmploymentTypeSchema,
  updateHolidaySchema,
  updateLeaveTypeSchema,
  updatePositionSchema,
} from '../validators';

const router = Router();

router.use(authenticate);

// Roles (reference table)
router.get('/roles', setupController.listRoles);

// Departments (deactivate via PATCH { is_active: false }, never delete)
router.get('/departments', validateQuery(listSetupQuerySchema), setupController.listDepartments);
router.post(
  '/departments',
  authorize(ROLES.HR_ADMIN),
  validateBody(createDepartmentSchema),
  setupController.createDepartment
);
router.patch(
  '/departments/:id',
  authorize(ROLES.HR_ADMIN),
  validateParams(setupIdParamSchema),
  validateBody(updateDepartmentSchema),
  setupController.updateDepartment
);

// Positions
router.get('/positions', validateQuery(listPositionsQuerySchema), setupController.listPositions);
router.post(
  '/positions',
  authorize(ROLES.HR_ADMIN),
  validateBody(createPositionSchema),
  setupController.createPosition
);
router.patch(
  '/positions/:id',
  authorize(ROLES.HR_ADMIN),
  validateParams(setupIdParamSchema),
  validateBody(updatePositionSchema),
  setupController.updatePosition
);

// Employment Types
router.get(
  '/employment-types',
  validateQuery(listSetupQuerySchema),
  setupController.listEmploymentTypes
);
router.post(
  '/employment-types',
  authorize(ROLES.HR_ADMIN),
  validateBody(createEmploymentTypeSchema),
  setupController.createEmploymentType
);
router.patch(
  '/employment-types/:id',
  authorize(ROLES.HR_ADMIN),
  validateParams(setupIdParamSchema),
  validateBody(updateEmploymentTypeSchema),
  setupController.updateEmploymentType
);

// Employment Statuses (reference table)
router.get('/employment-statuses', setupController.listEmploymentStatuses);

// Leave Types
router.get('/leave-types', validateQuery(listSetupQuerySchema), setupController.listLeaveTypes);
router.post(
  '/leave-types',
  authorize(ROLES.HR_ADMIN),
  validateBody(createLeaveTypeSchema),
  setupController.createLeaveType
);
router.patch(
  '/leave-types/:id',
  authorize(ROLES.HR_ADMIN),
  validateParams(setupIdParamSchema),
  validateBody(updateLeaveTypeSchema),
  setupController.updateLeaveType
);

// Holidays
router.get('/holidays', validateQuery(listHolidaysQuerySchema), setupController.listHolidays);
router.post(
  '/holidays',
  authorize(ROLES.HR_ADMIN),
  validateBody(createHolidaySchema),
  setupController.createHoliday
);
router.patch(
  '/holidays/:id',
  authorize(ROLES.HR_ADMIN),
  validateParams(setupIdParamSchema),
  validateBody(updateHolidaySchema),
  setupController.updateHoliday
);

export default router;

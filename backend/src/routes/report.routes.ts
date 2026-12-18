import { Router } from 'express';
import { ROLES } from '../config/constants';
import { reportController } from '../controllers';
import { authenticate, authorize, validateQuery } from '../middlewares';
import { auditQuerySchema, reportFormatQuerySchema } from '../validators';

const router = Router();

router.use(authenticate);

// Role-specific Dashboard overview (all roles)
router.get('/dashboard', reportController.dashboard);

// HR Admin & Supervisor (team-scoped via RLS) reports
router.get(
  '/headcount',
  authorize(ROLES.HR_ADMIN, ROLES.SUPERVISOR),
  validateQuery(reportFormatQuerySchema),
  reportController.headcount
);
router.get(
  '/leave-summary',
  authorize(ROLES.HR_ADMIN, ROLES.SUPERVISOR),
  validateQuery(reportFormatQuerySchema),
  reportController.leaveSummary
);
router.get(
  '/employee-movement',
  authorize(ROLES.HR_ADMIN, ROLES.SUPERVISOR),
  validateQuery(reportFormatQuerySchema),
  reportController.employeeMovement
);
router.get(
  '/who-is-on-leave',
  authorize(ROLES.HR_ADMIN, ROLES.SUPERVISOR),
  validateQuery(reportFormatQuerySchema),
  reportController.whoIsOnLeave
);

// HR Admin only reports
router.get(
  '/applicant-pipeline',
  authorize(ROLES.HR_ADMIN),
  validateQuery(reportFormatQuerySchema),
  reportController.applicantPipeline
);
router.get(
  '/leave-balances',
  authorize(ROLES.HR_ADMIN),
  validateQuery(reportFormatQuerySchema),
  reportController.leaveBalances
);
router.get(
  '/employee-masterlist',
  authorize(ROLES.HR_ADMIN),
  validateQuery(reportFormatQuerySchema),
  reportController.employeeMasterlist
);
router.get(
  '/turnover-rate',
  authorize(ROLES.HR_ADMIN),
  validateQuery(reportFormatQuerySchema),
  reportController.turnoverRate
);
router.get(
  '/probation-due',
  authorize(ROLES.HR_ADMIN),
  validateQuery(reportFormatQuerySchema),
  reportController.probationDue
);
router.get(
  '/audit',
  authorize(ROLES.HR_ADMIN),
  validateQuery(auditQuerySchema),
  reportController.auditReport
);

export default router;

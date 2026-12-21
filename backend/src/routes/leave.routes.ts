import { Router } from 'express';
import { ROLES } from '../config/constants';
import { leaveController } from '../controllers';
import {
  authenticate,
  authorize,
  validateBody,
  validateParams,
  validateQuery,
} from '../middlewares';
import {
  adjustLeaveBalanceSchema,
  cancelLeaveSchema,
  decideLeaveSchema,
  fileLeaveSchema,
  leaveCalendarQuerySchema,
  leaveRequestIdParamSchema,
  listLeaveBalancesQuerySchema,
  listLeaveRequestsQuerySchema,
  previewWorkingDaysQuerySchema,
} from '../validators';

const router = Router();

router.use(authenticate);

// Live working-day preview (excludes weekends & holidays)
router.get(
  '/working-days',
  validateQuery(previewWorkingDaysQuerySchema),
  leaveController.previewWorkingDays
);

// Coverage calendar with role-based reason masking & `can_decide`
router.get(
  '/calendar',
  validateQuery(leaveCalendarQuerySchema),
  leaveController.calendar
);

// Leave requests
router.get('/requests', validateQuery(listLeaveRequestsQuerySchema), leaveController.listRequests);
router.get(
  '/requests/:id',
  validateParams(leaveRequestIdParamSchema),
  leaveController.getRequestById
);
router.post('/requests', validateBody(fileLeaveSchema), leaveController.fileLeave);
router.post(
  '/requests/:id/decide',
  authorize(ROLES.HR_ADMIN, ROLES.SUPERVISOR),
  validateParams(leaveRequestIdParamSchema),
  validateBody(decideLeaveSchema),
  leaveController.decideLeave
);
router.post(
  '/requests/:id/cancel',
  validateParams(leaveRequestIdParamSchema),
  validateBody(cancelLeaveSchema),
  leaveController.cancelLeave
);

// Leave balances & credit transactions
router.get('/balances', validateQuery(listLeaveBalancesQuerySchema), leaveController.listBalances);
router.post(
  '/balances/adjust',
  authorize(ROLES.HR_ADMIN),
  validateBody(adjustLeaveBalanceSchema),
  leaveController.adjustBalance
);
router.get(
  '/transactions',
  validateQuery(listLeaveBalancesQuerySchema),
  leaveController.listTransactions
);

export default router;

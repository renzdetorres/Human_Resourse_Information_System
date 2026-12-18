import { Router } from 'express';
import { ROLES } from '../config/constants';
import { auditController } from '../controllers';
import { authenticate, authorize, validateQuery } from '../middlewares';
import { auditQuerySchema } from '../validators';

const router = Router();

// Audit trail is strictly read-only and HR Admin only
router.use(authenticate, authorize(ROLES.HR_ADMIN));

router.get('/', validateQuery(auditQuerySchema), auditController.list);

export default router;

import { Router } from 'express';
import { ROLES } from '../config/constants';
import { applicantController } from '../controllers';
import {
  authenticate,
  authorize,
  validateBody,
  validateParams,
  validateQuery,
} from '../middlewares';
import {
  applicantIdParamSchema,
  convertApplicantSchema,
  createApplicantSchema,
  listApplicantsQuerySchema,
  updateApplicantSchema,
} from '../validators';

const router = Router();

router.use(authenticate, authorize(ROLES.HR_ADMIN));

router.get('/', validateQuery(listApplicantsQuerySchema), applicantController.list);
router.get('/:id', validateParams(applicantIdParamSchema), applicantController.getById);
router.get('/:id/history', validateParams(applicantIdParamSchema), applicantController.getHistory);
router.post('/', validateBody(createApplicantSchema), applicantController.create);
router.patch(
  '/:id',
  validateParams(applicantIdParamSchema),
  validateBody(updateApplicantSchema),
  applicantController.update
);
router.post(
  '/:id/convert',
  validateParams(applicantIdParamSchema),
  validateBody(convertApplicantSchema),
  applicantController.convert
);

export default router;

import { Router } from 'express';
import { ROLES } from '../config/constants';
import { userController } from '../controllers';
import { authenticate, authorize, validateBody, validateParams } from '../middlewares';
import { createUserSchema, updateUserSchema, userIdParamSchema } from '../validators';

const router = Router();

router.use(authenticate, authorize(ROLES.HR_ADMIN));

router.get('/', userController.list);
router.get('/:id', validateParams(userIdParamSchema), userController.getById);
router.post('/', validateBody(createUserSchema), userController.create);
router.patch(
  '/:id',
  validateParams(userIdParamSchema),
  validateBody(updateUserSchema),
  userController.update
);

export default router;

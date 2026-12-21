import { Router } from 'express';
import { authController } from '../controllers';
import { authenticate, authRateLimiter, validateBody } from '../middlewares';
import { changePasswordSchema, loginSchema, refreshTokenSchema } from '../validators';

const router = Router();

router.post('/login', authRateLimiter, validateBody(loginSchema), authController.login);
router.post('/refresh', authRateLimiter, validateBody(refreshTokenSchema), authController.refresh);
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.me);
router.patch(
  '/password',
  authenticate,
  validateBody(changePasswordSchema),
  authController.changePassword
);

export default router;

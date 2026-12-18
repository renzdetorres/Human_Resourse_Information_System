import { Router } from 'express';
import applicantRoutes from './applicant.routes';
import auditRoutes from './audit.routes';
import authRoutes from './auth.routes';
import employeeRoutes from './employee.routes';
import leaveRoutes from './leave.routes';
import reportRoutes from './report.routes';
import setupRoutes from './setup.routes';
import userRoutes from './user.routes';

const router = Router();

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/applicants', applicantRoutes);
router.use('/employees', employeeRoutes);
router.use('/leave', leaveRoutes);
router.use('/setup', setupRoutes);
router.use('/audit-logs', auditRoutes);
router.use('/reports', reportRoutes);

export default router;

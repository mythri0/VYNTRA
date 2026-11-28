import { Router, Response } from 'express';
import { authenticate, requireRole, AuthenticatedRequest } from '../middleware/authMiddleware';
import { UserStore } from '../services/userStore';
import { SessionService, PublicSessionInfo } from '../services/sessionService';
import { AuditLogger } from '../services/auditLogger';

const router = Router();

// All admin routes require valid Redis session + 'admin' role
router.use(authenticate, requireRole('admin'));

/**
 * GET /api/admin/users
 * Lists all registered users (sanitized).
 */
router.get('/users', (_req: AuthenticatedRequest, res: Response): void => {
  res.status(200).json({ users: UserStore.listAllSanitized() });
});

/**
 * GET /api/admin/sessions
 * Lists all active sessions across all users.
 */
router.get('/sessions', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const users = UserStore.listAllSanitized();
  const allSessions: PublicSessionInfo[] = [];

  for (const u of users) {
    const userSessions = await SessionService.listUserSessions(u.id, req.auth?.sessionId);
    allSessions.push(...userSessions);
  }

  res.status(200).json({ sessions: allSessions });
});

/**
 * DELETE /api/admin/sessions/:sessionId
 * Allows an admin to revoke any active session.
 */
router.delete('/sessions/:sessionId', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { sessionId } = req.params;
  await SessionService.revokeSession(sessionId, undefined, 'SESSION_REVOKED');
  res.status(200).json({ success: true, revokedSessionId: sessionId });
});

/**
 * GET /api/admin/audit-logs
 * Returns recent structured security audit logs.
 */
router.get('/audit-logs', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || '50'), 10) || 50));
  const logs = await AuditLogger.getRecentLogs(limit);
  res.status(200).json({ logs });
});

export default router;


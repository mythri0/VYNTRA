import { Router, Response } from 'express';
import { authenticate, requireRole, AuthenticatedRequest } from '../middleware/authMiddleware';
import { UserStore } from '../services/userStore';
import { SessionService, PublicSessionInfo } from '../services/sessionService';
import { AuditLogger } from '../services/auditLogger';
import { getSupabaseAdmin } from '../services/supabaseAdmin';
import { redisManager } from '../services/redisClient';

const router = Router();

// All admin routes require valid Redis session + 'admin' role
router.use(authenticate, requireRole('admin'));

/**
 * GET /api/admin/users
 * Lists all registered users (sanitized).
 */
router.get('/users', async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
  res.status(200).json({ users: await UserStore.listAllSanitized() });
});

/**
 * GET /api/admin/sessions
 * Lists all active sessions across all users.
 */
router.get('/sessions', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const users = await UserStore.listAllSanitized();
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

/**
 * GET /api/admin/analytics
 * Server-side proxy for Google Apps Script / Google Sheets analytics + Supabase leads + System health.
 * Never exposes webhook secrets or service role keys to the frontend.
 */
router.get('/analytics', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const webhookUrl = process.env.ANALYTICS_WEBHOOK_URL || process.env.VITE_ANALYTICS_WEBHOOK_URL || '';
    const secret = process.env.ANALYTICS_SECRET || process.env.VITE_ANALYTICS_SECRET || '';
    const range = String(req.query.range || '7d');

    let sheetsData: { configured: boolean; events: any[]; error?: string } = {
      configured: Boolean(webhookUrl && !webhookUrl.includes('YOUR_DEPLOYMENT_ID')),
      events: [],
    };

    if (sheetsData.configured) {
      try {
        const url = new URL(webhookUrl);
        url.searchParams.set('action', 'read');
        url.searchParams.set('range', range);
        if (secret) url.searchParams.set('secret', secret);
        const resp = await fetch(url.toString(), { method: 'GET' });
        if (resp.ok) {
          const json = await resp.json().catch(() => null);
          if (json && Array.isArray(json.events)) {
            sheetsData.events = json.events;
          } else if (Array.isArray(json)) {
            sheetsData.events = json;
          }
        } else {
          sheetsData.error = `Apps Script responded with HTTP ${resp.status}`;
        }
      } catch (err: any) {
        sheetsData.error = err?.message || 'Failed to reach Google Apps Script';
      }
    }

    // Fetch real leads & service requests from Supabase if configured
    let contactLeads: any[] = [];
    let serviceRequests: any[] = [];
    const sb = getSupabaseAdmin();
    if (sb) {
      const [leadsRes, reqsRes] = await Promise.all([
        sb.from('contact_leads').select('*').order('created_at', { ascending: false }).limit(200),
        sb.from('service_requests').select('*').order('created_at', { ascending: false }).limit(200),
      ]);
      if (!leadsRes.error && leadsRes.data) contactLeads = leadsRes.data;
      if (!reqsRes.error && reqsRes.data) serviceRequests = reqsRes.data;
    }

    const health = await redisManager.healthCheck();

    res.status(200).json({
      sheets: sheetsData,
      contactLeads,
      serviceRequests,
      system: {
        sessionStore: health,
        supabaseConfigured: Boolean(sb),
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err) {
    console.error('[VYNTRA Admin Analytics Error]', err);
    res.status(500).json({ error: 'Failed to load admin analytics' });
  }
});

export default router;


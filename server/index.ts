import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { redisManager } from './services/redisClient';
import authRoutes from './routes/authRoutes';
import adminRoutes from './routes/adminRoutes';

const app = express();

// Trust proxy when behind Vercel / Nginx / load balancer
app.set('trust proxy', 1);

app.use(
  cors({
    origin: [env.FRONTEND_URL, 'http://localhost:5173', 'http://127.0.0.1:5173'],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));

// Health check endpoint (includes Redis status)
app.get('/api/health', async (_req, res) => {
  const redis = await redisManager.healthCheck();
  res.status(200).json({
    status: 'ok',
    service: 'vyntra-auth-server',
    environment: env.NODE_ENV,
    redis,
    timestamp: new Date().toISOString(),
  });
});

// Auth & Admin API routes
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);

// Global error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[VYNTRA Server Error]', err.message);
  res.status(500).json({ error: 'Internal server error' });
});

const server = app.listen(env.PORT, () => {
  console.info(`[VYNTRA Auth Server] Listening on http://localhost:${env.PORT}`);
});

// Graceful shutdown
async function shutdown(signal: string): Promise<void> {
  console.info(`[VYNTRA Auth Server] Received ${signal}. Shutting down gracefully...`);
  server.close(async () => {
    await redisManager.shutdown();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

export default app;


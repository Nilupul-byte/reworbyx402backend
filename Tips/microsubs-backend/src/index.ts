// src/index.ts
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import claimRoutes from './routes/claim';
import tipsRoutes from './routes/tips';
import usersRoutes from './routes/users';
import twitterWebhookRoutes from './routes/twitter-webhook';
import { startEventListener } from './services/blockchain';
// Using Search API polling (450 req/15min) instead of Mentions API (1 req/15min)
// This allows 2-minute polling instead of 20-minute polling! 🚀
import { twitterSearchPolling as twitterPolling } from './services/twitter-search-polling';

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL || 'https://tipstesting.netlify.app/',
  credentials: true,
}));
app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Routes
app.use('/api/claim', claimRoutes);
app.use('/api/tips', tipsRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/twitter', twitterWebhookRoutes);

// Error handling middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Server error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: err.message,
  });
});

// Start server
app.listen(PORT, async () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`📡 Frontend URL: ${process.env.FRONTEND_URL}`);

  // Start blockchain event listener
  try {
    await startEventListener();
    console.log('✅ Blockchain event listener started');
  } catch (error) {
    console.error('❌ Failed to start event listener:', error);
  }

  // Start Twitter polling service
  try {
    await twitterPolling.start();
    console.log('✅ Twitter polling service started');
  } catch (error) {
    console.error('❌ Failed to start Twitter polling:', error);
  }
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n🛑 Shutting down gracefully...');
  twitterPolling.stop();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n🛑 Shutting down gracefully...');
  twitterPolling.stop();
  process.exit(0);
});
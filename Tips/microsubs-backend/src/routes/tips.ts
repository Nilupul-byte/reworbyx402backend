// src/routes/tips.ts
import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { hashUsername } from '../services/blockchain';

const router = Router();
const prisma = new PrismaClient();

/**
 * GET /api/tips/recent
 * Get recent tips
 */
router.get('/recent', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 10;

    const tips = await prisma.tip.findMany({
      take: limit,
      orderBy: { createdAt: 'desc' },
    });

    res.json({ tips });
  } catch (error) {
    console.error('Recent tips error:', error);
    res.status(500).json({ error: 'Failed to fetch tips' });
  }
});

/**
 * GET /api/tips/user/:username
 * Get tips for a specific username
 */
router.get('/user/:username', async (req, res) => {
  try {
    const { username } = req.params;
    const normalizedUsername = username.startsWith('@') ? username : `@${username}`;
    const usernameHash = hashUsername(normalizedUsername);

    const tips = await prisma.tip.findMany({
      where: { toUsernameHash: usernameHash },
      orderBy: { createdAt: 'desc' },
    });

    res.json({
      username: normalizedUsername,
      tips,
      total: tips.length,
    });
  } catch (error) {
    console.error('User tips error:', error);
    res.status(500).json({ error: 'Failed to fetch user tips' });
  }
});

/**
 * GET /api/tips/stats
 * Get platform statistics
 */
router.get('/stats', async (req, res) => {
  try {
    const [totalTips, totalUsers, pendingTips, claimedTips] = await Promise.all([
      prisma.tip.count(),
      prisma.user.count(),
      prisma.tip.count({ where: { status: 'pending' } }),
      prisma.tip.count({ where: { status: 'claimed' } }),
    ]);

    const allTips = await prisma.tip.findMany({
      select: { amount: true },
    });

    const totalAmount = allTips.reduce((sum, tip) => {
      return BigInt(sum) + BigInt(tip.amount);
    }, BigInt(0));

    res.json({
      totalTips,
      totalUsers,
      pendingTips,
      claimedTips,
      totalAmount: totalAmount.toString(),
    });
  } catch (error) {
    console.error('Stats error:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

export default router;
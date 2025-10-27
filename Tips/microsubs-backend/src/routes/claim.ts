// src/routes/claim.ts
import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { claimTips, getPendingBalance, hashUsername } from '../services/blockchain';
import { isAddress } from 'viem';

const router = Router();
const prisma = new PrismaClient();

/**
 * POST /api/claim/register
 * Register a username with wallet address
 */
router.post('/register', async (req, res) => {
  try {
    const { username, walletAddress } = req.body;

    if (!username || !walletAddress) {
      return res.status(400).json({ error: 'Username and wallet address required' });
    }

    if (!isAddress(walletAddress)) {
      return res.status(400).json({ error: 'Invalid wallet address' });
    }

    const normalizedUsername = username.startsWith('@') ? username : `@${username}`;
    const usernameHash = hashUsername(normalizedUsername);

    // Check if username already registered
    const existing = await prisma.user.findUnique({
      where: { usernameHash },
    });

    if (existing && existing.walletAddress) {
      return res.status(400).json({ error: 'Username already registered' });
    }

    // Register user
    const user = await prisma.user.upsert({
      where: { usernameHash },
      update: { walletAddress },
      create: {
        username: normalizedUsername,
        usernameHash,
        walletAddress,
      },
    });

    res.json({
      success: true,
      message: 'Username registered successfully',
      user: {
        username: user.username,
        walletAddress: user.walletAddress,
      },
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Failed to register username' });
  }
});

/**
 * POST /api/claim/execute
 * Claim pending tips for a username
 */
router.post('/execute', async (req, res) => {
  try {
    const { username, walletAddress } = req.body;

    if (!username || !walletAddress) {
      return res.status(400).json({ error: 'Username and wallet address required' });
    }

    if (!isAddress(walletAddress)) {
      return res.status(400).json({ error: 'Invalid wallet address' });
    }

    const normalizedUsername = username.startsWith('@') ? username : `@${username}`;

    // Check pending balance
    const balance = await getPendingBalance(normalizedUsername);
    if (parseFloat(balance) === 0) {
      return res.status(400).json({ error: 'No pending tips to claim' });
    }

    // Execute claim on blockchain
    const txHash = await claimTips(normalizedUsername, walletAddress as `0x${string}`);

    res.json({
      success: true,
      message: `Successfully claimed ${balance} USDC`,
      txHash,
      amount: balance,
    });
  } catch (error: any) {
    console.error('Claim error:', error);
    res.status(500).json({ 
      error: error.message || 'Failed to claim tips',
    });
  }
});

/**
 * GET /api/claim/balance/:username
 * Get pending balance for a username
 */
router.get('/balance/:username', async (req, res) => {
  try {
    const { username } = req.params;
    const normalizedUsername = username.startsWith('@') ? username : `@${username}`;

    const balance = await getPendingBalance(normalizedUsername);

    res.json({
      username: normalizedUsername,
      balance,
      token: 'USDC',
    });
  } catch (error) {
    console.error('Balance check error:', error);
    res.status(500).json({ error: 'Failed to fetch balance' });
  }
});

/**
 * GET /api/claim/status/:username
 * Get claim status and user info
 */
router.get('/status/:username', async (req, res) => {
  try {
    const { username } = req.params;
    const normalizedUsername = username.startsWith('@') ? username : `@${username}`;
    const usernameHash = hashUsername(normalizedUsername);

    const user = await prisma.user.findUnique({
      where: { usernameHash },
    });

    // Get pending tips separately
    const pendingTips = await prisma.tip.findMany({
      where: { 
        toUsernameHash: usernameHash,
        status: 'pending' 
      },
    });

    const balance = await getPendingBalance(normalizedUsername);

    res.json({
      username: normalizedUsername,
      registered: !!user?.walletAddress,
      walletAddress: user?.walletAddress,
      pendingBalance: balance,
      pendingTips: pendingTips.length,
    });
  } catch (error) {
    console.error('Status check error:', error);
    res.status(500).json({ error: 'Failed to fetch status' });
  }
});

export default router;
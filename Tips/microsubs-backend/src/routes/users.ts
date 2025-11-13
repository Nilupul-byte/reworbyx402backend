// src/routes/users.ts
import express from 'express';
import { PrismaClient } from '@prisma/client';
import { createServerWallet } from '../services/privy';
import { keccak256, toBytes } from 'viem';

const router = express.Router();
const prisma = new PrismaClient();

/**
 * Link Privy user with Twitter account and create server wallet
 */
router.post('/link-privy', async (req, res) => {
  try {
    const { username, twitterId, privyUserId } = req.body;

    if (!username || !twitterId || !privyUserId) {
      return res.status(400).json({
        error: 'Missing required fields: username, twitterId, privyUserId',
      });
    }

    // Ensure username has @ prefix
    const formattedUsername = username.startsWith('@') ? username : `@${username}`;
    const usernameHash = keccak256(toBytes(formattedUsername));

    console.log(`Linking Privy user ${privyUserId} with Twitter ${formattedUsername}`);

    // Check if user already exists
    let user = await prisma.user.findUnique({
      where: { username: formattedUsername },
    });

    if (user) {
      // Update existing user with Privy info
      user = await prisma.user.update({
        where: { username: formattedUsername },
        data: {
          privyUserId,
          twitterId,
        },
      });
    } else {
      // Create new user
      user = await prisma.user.create({
        data: {
          username: formattedUsername,
          usernameHash,
          privyUserId,
          twitterId,
        },
      });
    }

    // Create server wallet if doesn't exist
    if (!user.privyWalletAddress) {
      try {
        const wallet = await createServerWallet(privyUserId);
        const walletAddress = (wallet as any).address;

        // Update user with wallet address
        user = await prisma.user.update({
          where: { id: user.id },
          data: {
            privyWalletAddress: walletAddress,
          },
        });

        console.log(`✅ Server wallet created and linked: ${walletAddress}`);
      } catch (walletError) {
        console.error('Error creating server wallet:', walletError);
        // Continue even if wallet creation fails - can retry later
      }
    }

    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        privyUserId: user.privyUserId,
        privyWalletAddress: user.privyWalletAddress,
        twitterId: user.twitterId,
        botEnabled: user.botEnabled,
      },
    });
  } catch (error) {
    console.error('Error linking Privy user:', error);
    res.status(500).json({
      error: 'Failed to link Privy user',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

/**
 * Get user by Twitter ID
 */
router.get('/twitter/:twitterId', async (req, res) => {
  try {
    const { twitterId } = req.params;

    const user = await prisma.user.findUnique({
      where: { twitterId },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({
      user: {
        id: user.id,
        username: user.username,
        privyUserId: user.privyUserId,
        privyWalletAddress: user.privyWalletAddress,
        botEnabled: user.botEnabled,
        dailyTransactionLimit: user.dailyTransactionLimit,
        maxTransactionAmount: user.maxTransactionAmount,
      },
    });
  } catch (error) {
    console.error('Error getting user:', error);
    res.status(500).json({ error: 'Failed to get user' });
  }
});

/**
 * Toggle bot enabled status for user
 */
router.post('/bot-settings', async (req, res) => {
  try {
    const { twitterId, botEnabled, dailyTransactionLimit, maxTransactionAmount } = req.body;

    if (!twitterId) {
      return res.status(400).json({ error: 'Missing twitterId' });
    }

    const user = await prisma.user.update({
      where: { twitterId },
      data: {
        ...(typeof botEnabled === 'boolean' && { botEnabled }),
        ...(dailyTransactionLimit && { dailyTransactionLimit }),
        ...(maxTransactionAmount && { maxTransactionAmount }),
      },
    });

    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        botEnabled: user.botEnabled,
        dailyTransactionLimit: user.dailyTransactionLimit,
        maxTransactionAmount: user.maxTransactionAmount,
      },
    });
  } catch (error) {
    console.error('Error updating bot settings:', error);
    res.status(500).json({ error: 'Failed to update bot settings' });
  }
});

export default router;

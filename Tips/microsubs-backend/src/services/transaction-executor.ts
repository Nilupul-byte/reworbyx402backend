// src/services/transaction-executor.ts
import { PrismaClient } from '@prisma/client';
import { executeTransaction } from './privy';
import { tweetParser } from './tweet-parser';
import type { Hex } from 'viem';
import { createPublicClient, http, parseUnits, formatUnits } from 'viem';
import { base } from 'viem/chains';

const prisma = new PrismaClient();

// USDC contract address on Base
const USDC_ADDRESS = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';

// ERC20 transfer function signature
const ERC20_TRANSFER_ABI = [
  {
    constant: false,
    inputs: [
      { name: '_to', type: 'address' },
      { name: '_value', type: 'uint256' },
    ],
    name: 'transfer',
    outputs: [{ name: '', type: 'bool' }],
    type: 'function',
  },
] as const;

// Create a public client for Base
const publicClient = createPublicClient({
  chain: base,
  transport: http(),
});

export interface TransactionRequest {
  tweetId: string;
  tweetUrl: string;
  fromUsername: string;
  fromTwitterId: string;
  toUsername: string;
  amount: string; // in wei
  token: 'ETH' | 'USDC';
  tokenAddress?: string;
}

export interface TransactionResult {
  success: boolean;
  txHash?: string;
  error?: string;
  errorCode?: string;
  transactionId?: string;
}

/**
 * Transaction Executor Service
 * Handles the execution of crypto transactions from Twitter mentions
 */
export class TransactionExecutorService {
  /**
   * Execute a transaction based on tweet command
   */
  async executeTransaction(request: TransactionRequest): Promise<TransactionResult> {
    let transactionRecord;

    try {
      // 1. Get sender from database
      const sender = await prisma.user.findUnique({
        where: { twitterId: request.fromTwitterId },
      });

      if (!sender) {
        return {
          success: false,
          error: 'Sender not found. Please sign in first at tipstesting.netlify.app',
          errorCode: 'SENDER_NOT_FOUND',
        };
      }

      if (!sender.privyWalletAddress) {
        return {
          success: false,
          error: 'Sender wallet not created. Please sign in first at tipstesting.netlify.app',
          errorCode: 'SENDER_NO_WALLET',
        };
      }

      if (!sender.botEnabled) {
        return {
          success: false,
          error: 'Bot is not enabled for your account. Enable it in settings.',
          errorCode: 'BOT_DISABLED',
        };
      }

      // 2. Get or create recipient
      let recipient = await prisma.user.findFirst({
        where: {
          OR: [
            { username: `@${request.toUsername}` },
            { username: request.toUsername },
          ],
        },
      });

      // If recipient doesn't exist, create a placeholder
      if (!recipient) {
        const { keccak256, toBytes } = await import('viem');
        const formattedUsername = request.toUsername.startsWith('@')
          ? request.toUsername
          : `@${request.toUsername}`;
        const usernameHash = keccak256(toBytes(formattedUsername));

        recipient = await prisma.user.create({
          data: {
            username: formattedUsername,
            usernameHash,
          },
        });
      }

      // 3. Check if transaction already exists (prevent duplicates)
      const existingTx = await prisma.botTransaction.findUnique({
        where: { tweetId: request.tweetId },
      });

      if (existingTx) {
        return {
          success: existingTx.status === 'success',
          txHash: existingTx.txHash || undefined,
          error: existingTx.status === 'failed' ? existingTx.errorMessage || 'Transaction failed' : undefined,
          transactionId: existingTx.id,
        };
      }

      // 4. Validate transaction limits
      const limitCheck = tweetParser.validateLimits(
        request.amount,
        request.token,
        sender.dailyTransactionLimit || '100000000000000000', // 0.1 ETH default
        sender.maxTransactionAmount || '50000000000000000' // 0.05 ETH default
      );

      if (!limitCheck.isValid) {
        return {
          success: false,
          error: limitCheck.error,
          errorCode: 'LIMIT_EXCEEDED',
        };
      }

      // 5. Check daily spending limit
      const dailySpent = await this.getDailySpending(sender.id, request.token);
      const newDailyTotal = BigInt(dailySpent) + BigInt(request.amount);
      const dailyLimit = BigInt(sender.dailyTransactionLimit || '100000000000000000');

      if (newDailyTotal > dailyLimit) {
        return {
          success: false,
          error: `Daily limit exceeded. You've spent ${tweetParser.convertFromWei(dailySpent, request.token)} ${request.token} today.`,
          errorCode: 'DAILY_LIMIT_EXCEEDED',
        };
      }

      // 6. Check rate limiting
      const rateLimitCheck = await this.checkRateLimit(sender.id, 'transaction');
      if (!rateLimitCheck.allowed) {
        return {
          success: false,
          error: `Rate limit exceeded. Please wait ${rateLimitCheck.retryAfter} seconds.`,
          errorCode: 'RATE_LIMIT_EXCEEDED',
        };
      }

      // 7. Check sender's balance
      const balance = await this.getBalance(
        sender.privyWalletAddress,
        request.token,
        request.tokenAddress
      );

      if (BigInt(balance) < BigInt(request.amount)) {
        return {
          success: false,
          error: `Insufficient balance. You have ${tweetParser.convertFromWei(balance, request.token)} ${request.token}`,
          errorCode: 'INSUFFICIENT_BALANCE',
        };
      }

      // 8. Create transaction record
      transactionRecord = await prisma.botTransaction.create({
        data: {
          userId: sender.id,
          tweetId: request.tweetId,
          tweetUrl: request.tweetUrl,
          fromUsername: request.fromUsername,
          toUsername: request.toUsername,
          fromAddress: sender.privyWalletAddress,
          toAddress: recipient.privyWalletAddress || null,
          amount: request.amount,
          token: request.token,
          tokenAddress: request.tokenAddress || null,
          status: 'processing',
        },
      });

      // 9. Prepare transaction
      let txHash: string;

      if (request.token === 'ETH') {
        // Native ETH transfer
        const recipientAddress = recipient.privyWalletAddress;
        if (!recipientAddress) {
          throw new Error('Recipient has no wallet address');
        }

        txHash = await executeTransaction(
          sender.privyWalletAddress,
          {
            to: recipientAddress as Hex,
            value: `0x${BigInt(request.amount).toString(16)}` as Hex,
          },
          'eip155:8453' // Base mainnet
        );
      } else if (request.token === 'USDC') {
        // ERC20 token transfer
        const recipientAddress = recipient.privyWalletAddress;
        if (!recipientAddress) {
          throw new Error('Recipient has no wallet address');
        }

        // Encode transfer function call
        const { encodeFunctionData } = await import('viem');
        const data = encodeFunctionData({
          abi: ERC20_TRANSFER_ABI,
          functionName: 'transfer',
          args: [recipientAddress as Hex, BigInt(request.amount)],
        });

        txHash = await executeTransaction(
          sender.privyWalletAddress,
          {
            to: USDC_ADDRESS as Hex,
            data: data as Hex,
          },
          'eip155:8453' // Base mainnet
        );
      } else {
        throw new Error(`Unsupported token: ${request.token}`);
      }

      // 10. Update transaction record with success
      await prisma.botTransaction.update({
        where: { id: transactionRecord.id },
        data: {
          txHash,
          status: 'success',
          completedAt: new Date(),
        },
      });

      // 11. Update rate limit
      await this.incrementRateLimit(sender.id, 'transaction');

      return {
        success: true,
        txHash,
        transactionId: transactionRecord.id,
      };
    } catch (error: any) {
      console.error('Transaction execution error:', error);

      // Update transaction record with failure
      if (transactionRecord) {
        await prisma.botTransaction.update({
          where: { id: transactionRecord.id },
          data: {
            status: 'failed',
            errorMessage: error.message,
            errorCode: error.code || 'UNKNOWN_ERROR',
            completedAt: new Date(),
          },
        });
      }

      return {
        success: false,
        error: error.message || 'Transaction failed',
        errorCode: error.code || 'UNKNOWN_ERROR',
        transactionId: transactionRecord?.id,
      };
    }
  }

  /**
   * Get balance for a wallet address
   */
  private async getBalance(
    address: string,
    token: 'ETH' | 'USDC',
    tokenAddress?: string
  ): Promise<string> {
    try {
      if (token === 'ETH') {
        const balance = await publicClient.getBalance({ address: address as Hex });
        return balance.toString();
      } else if (token === 'USDC' && tokenAddress) {
        const { readContract } = await import('viem/actions');
        const balance = await readContract(publicClient, {
          address: tokenAddress as Hex,
          abi: [
            {
              constant: true,
              inputs: [{ name: '_owner', type: 'address' }],
              name: 'balanceOf',
              outputs: [{ name: 'balance', type: 'uint256' }],
              type: 'function',
            },
          ],
          functionName: 'balanceOf',
          args: [address as Hex],
        }) as bigint;
        return balance.toString();
      }
      return '0';
    } catch (error) {
      console.error('Error getting balance:', error);
      return '0';
    }
  }

  /**
   * Get total spending for today
   */
  private async getDailySpending(userId: string, token: string): Promise<string> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const transactions = await prisma.botTransaction.findMany({
      where: {
        userId,
        token,
        status: 'success',
        createdAt: { gte: today },
      },
    });

    const total = transactions.reduce((sum, tx) => sum + BigInt(tx.amount), BigInt(0));
    return total.toString();
  }

  /**
   * Check rate limit for a user action
   */
  private async checkRateLimit(
    userId: string,
    action: string
  ): Promise<{ allowed: boolean; retryAfter?: number }> {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

    // Check transactions in the last hour
    const recentCount = await prisma.botTransaction.count({
      where: {
        userId,
        createdAt: { gte: oneHourAgo },
      },
    });

    const HOURLY_LIMIT = 10;
    if (recentCount >= HOURLY_LIMIT) {
      return { allowed: false, retryAfter: 3600 };
    }

    // Check daily limit
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const dailyCount = await prisma.botTransaction.count({
      where: {
        userId,
        createdAt: { gte: today },
      },
    });

    const DAILY_LIMIT = 50;
    if (dailyCount >= DAILY_LIMIT) {
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const retryAfter = Math.floor((tomorrow.getTime() - now.getTime()) / 1000);
      return { allowed: false, retryAfter };
    }

    return { allowed: true };
  }

  /**
   * Increment rate limit counter
   */
  private async incrementRateLimit(userId: string, action: string): Promise<void> {
    // This is a simple implementation - you might want to use a more sophisticated
    // rate limiting solution like Redis in production
    const now = new Date();
    const windowStart = new Date(now);
    windowStart.setMinutes(0, 0, 0);

    const resetAt = new Date(windowStart);
    resetAt.setHours(resetAt.getHours() + 1);

    await prisma.rateLimit.upsert({
      where: {
        userId_action_windowStart: {
          userId,
          action,
          windowStart,
        },
      },
      create: {
        userId,
        action,
        count: 1,
        windowStart,
        resetAt,
      },
      update: {
        count: { increment: 1 },
      },
    });
  }
}

// Export singleton instance
export const transactionExecutor = new TransactionExecutorService();
export default TransactionExecutorService;

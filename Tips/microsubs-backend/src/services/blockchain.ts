// src/services/blockchain.ts
import { keccak256, toBytes, formatUnits } from 'viem';
import { walletClient } from '../config/wallet';
import { CONTRACT_ADDRESS, USDC_ADDRESS, ESCROW_ABI } from '../config/contracts';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Hash a username to bytes32
 */
export function hashUsername(username: string): `0x${string}` {
  // Ensure username starts with @
  const normalizedUsername = username.startsWith('@') ? username : `@${username}`;
  return keccak256(toBytes(normalizedUsername));
}

/**
 * Get pending balance for a username
 */
export async function getPendingBalance(username: string): Promise<string> {
  const usernameHash = hashUsername(username);
  
  try {
    const balance = await walletClient.readContract({
      address: CONTRACT_ADDRESS,
      abi: ESCROW_ABI,
      functionName: 'getBalance',
      args: [USDC_ADDRESS, usernameHash],
    });

    // Convert from smallest unit (6 decimals for USDC)
    return formatUnits(balance as bigint, 6);
  } catch (error) {
    console.error('Error fetching balance:', error);
    throw error;
  }
}

/**
 * Claim tips for a user
 */
export async function claimTips(
  username: string,
  receiverAddress: `0x${string}`
): Promise<string> {
  const usernameHash = hashUsername(username);

  try {
    // Check if there's balance to claim
    const balance = await walletClient.readContract({
      address: CONTRACT_ADDRESS,
      abi: ESCROW_ABI,
      functionName: 'getBalance',
      args: [USDC_ADDRESS, usernameHash],
    });

    if (balance === 0n) {
      throw new Error('No balance to claim');
    }

    // Call claim function
    const hash = await walletClient.writeContract({
      address: CONTRACT_ADDRESS,
      abi: ESCROW_ABI,
      functionName: 'claim',
      args: [usernameHash, USDC_ADDRESS, receiverAddress],
    });

    // Wait for transaction
    const receipt = await walletClient.waitForTransactionReceipt({ hash });

    if (receipt.status === 'reverted') {
      throw new Error('Transaction reverted');
    }

    // Update database
    await prisma.tip.updateMany({
      where: {
        toUsernameHash: usernameHash,
        status: 'pending',
      },
      data: {
        status: 'claimed',
        claimedAt: new Date(),
      },
    });

    // Update user wallet address
    await prisma.user.upsert({
      where: { usernameHash },
      update: { walletAddress: receiverAddress },
      create: {
        username,
        usernameHash,
        walletAddress: receiverAddress,
      },
    });

    // Create notification
    await prisma.notification.create({
      data: {
        username,
        message: `Successfully claimed ${formatUnits(balance, 6)} USDC`,
        type: 'tip_claimed',
      },
    });

    return hash;
  } catch (error) {
    console.error('Error claiming tips:', error);
    throw error;
  }
}

/**
 * Poll for TipSent events (alternative to watchContractEvent)
 */
let lastProcessedBlock = 0n;

async function pollForEvents() {
  try {
    const currentBlock = await walletClient.getBlockNumber();
    
    // On first run, start from current block
    if (lastProcessedBlock === 0n) {
      lastProcessedBlock = currentBlock;
      console.log('🎯 Starting from block:', lastProcessedBlock.toString());
      return;
    }

    // Get logs from last processed block to current
    if (currentBlock > lastProcessedBlock) {
      console.log(`🔍 Checking blocks ${lastProcessedBlock} to ${currentBlock}`);
      
      const logs = await walletClient.getContractEvents({
        address: CONTRACT_ADDRESS,
        abi: ESCROW_ABI,
        eventName: 'TipSent',
        fromBlock: lastProcessedBlock + 1n,
        toBlock: currentBlock,
      });

      if (logs.length > 0) {
        console.log('🔥 Found', logs.length, 'new tip(s)!');
        
        for (const log of logs) {
          const { from, usernameHash, token, amount } = log.args;

          try {
            // Check if we already have this transaction
            const existing = await prisma.tip.findUnique({
              where: { txHash: log.transactionHash },
            });

            if (existing) {
              console.log('⏭️  Tip already recorded, skipping:', log.transactionHash);
              continue;
            }

            // Store tip in database
            await prisma.tip.create({
              data: {
                fromAddress: from as string,
                toUsername: 'unknown',
                toUsernameHash: usernameHash as string,
                tokenAddress: token as string,
                amount: amount?.toString() || '0',
                txHash: log.transactionHash,
                status: 'pending',
              },
            });

            console.log('✅ New tip recorded:', {
              from,
              amount: formatUnits(amount as bigint, 6),
              txHash: log.transactionHash,
            });
          } catch (error) {
            console.error('❌ Error storing tip:', error);
          }
        }
      }

      lastProcessedBlock = currentBlock;
    }
  } catch (error) {
    console.error('❌ Polling error:', error);
  }
}

/**
 * Start event listener using polling (compatible with public RPCs)
 */
export async function startEventListener() {
  console.log('🎧 Starting event listener (polling mode)...');
  console.log('📍 Watching contract:', CONTRACT_ADDRESS);
  console.log('🔗 RPC URL:', process.env.BASE_RPC_URL);

  // Poll every 12 seconds (Base block time is ~2 seconds, so this catches multiple blocks)
  const pollInterval = setInterval(pollForEvents, 12000);

  // Initial poll
  await pollForEvents();

  console.log('✅ Event listener active (polling every 12 seconds)');

  // Return cleanup function
  return () => {
    clearInterval(pollInterval);
    console.log('🛑 Event listener stopped');
  };
}
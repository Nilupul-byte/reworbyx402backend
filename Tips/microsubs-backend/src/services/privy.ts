// src/services/privy.ts
import { PrivyClient } from '@privy-io/server-auth';
import type { Hex } from 'viem';
import dotenv from 'dotenv';

dotenv.config();

if (!process.env.PRIVY_APP_ID || !process.env.PRIVY_APP_SECRET) {
  throw new Error('PRIVY_APP_ID and PRIVY_APP_SECRET must be set in environment variables');
}

// Initialize Privy client
export const privyClient = new PrivyClient(
  process.env.PRIVY_APP_ID,
  process.env.PRIVY_APP_SECRET
);

/**
 * Create a server wallet for a user
 * This wallet is controlled by the server and can execute transactions on behalf of the user
 */
export async function createServerWallet(userId: string) {
  try {
    const user = await privyClient.createWallets({
      userId,
      createEthereumWallet: true,
      createSolanaWallet: false,
    });

    // Get the newly created wallet
    const wallet = user.linkedAccounts.find(
      (account: any) => account.type === 'wallet' && account.walletClientType === 'privy'
    );

    if (!wallet) {
      throw new Error('Failed to create wallet');
    }

    console.log(`✅ Created server wallet for user ${userId}:`, (wallet as any).address);
    return wallet;
  } catch (error) {
    console.error('❌ Error creating server wallet:', error);
    throw error;
  }
}

/**
 * Get user's server wallets
 */
export async function getUserWallets(userId: string) {
  try {
    const user = await privyClient.getUserById(userId);
    return user.linkedAccounts.filter(
      (account: any) => account.type === 'wallet' && account.walletClientType === 'privy'
    );
  } catch (error) {
    console.error('❌ Error getting user wallets:', error);
    throw error;
  }
}

/**
 * Execute a transaction using server wallet
 * @param walletAddress - The server wallet address
 * @param transaction - Transaction details
 * @param caip2ChainId - CAIP-2 chain ID (e.g., "eip155:8453" for Base)
 */
export async function executeTransaction(
  walletAddress: string,
  transaction: {
    to: Hex;
    value?: Hex;
    data?: Hex;
  },
  caip2ChainId: string = 'eip155:8453' // Base mainnet by default
) {
  try {
    // Send the transaction using Privy's Wallet API
    const result = await privyClient.walletApi.ethereum.sendTransaction({
      address: walletAddress,
      chainType: 'ethereum',
      caip2: caip2ChainId as `eip155:${string}`,
      transaction,
    });

    console.log(`✅ Transaction sent: ${result.hash}`);
    return result.hash;
  } catch (error) {
    console.error('❌ Error executing transaction:', error);
    throw error;
  }
}

/**
 * Get user by Twitter account (using Twitter OAuth subject/ID)
 */
export async function getUserByTwitter(twitterSubject: string) {
  try {
    const user = await privyClient.getUserByTwitterSubject(twitterSubject);
    return user;
  } catch (error) {
    // User not found
    return null;
  }
}

/**
 * Get user by Twitter username
 */
export async function getUserByTwitterUsername(username: string) {
  try {
    const user = await privyClient.getUserByTwitterUsername(username);
    return user;
  } catch (error) {
    // User not found
    return null;
  }
}

/**
 * Link Twitter account to Privy user
 */
export async function linkTwitterAccount(privyUserId: string, twitterId: string) {
  try {
    // This is done automatically by Privy when user logs in with Twitter
    // This function is a placeholder for any custom logic you might need
    console.log(`Linking Twitter ${twitterId} to Privy user ${privyUserId}`);
    return true;
  } catch (error) {
    console.error('❌ Error linking Twitter account:', error);
    throw error;
  }
}

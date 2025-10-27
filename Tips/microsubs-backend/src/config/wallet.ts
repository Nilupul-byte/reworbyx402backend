// src/config/wallet.ts
import { createWalletClient, http, publicActions } from 'viem';
import { base } from 'viem/chains';
import { privateKeyToAccount } from 'viem/accounts';

if (!process.env.BOT_PRIVATE_KEY) {
  throw new Error('BOT_PRIVATE_KEY is required');
}

if (!process.env.BASE_RPC_URL) {
  throw new Error('BASE_RPC_URL is required');
}

// Create bot wallet account
const account = privateKeyToAccount(process.env.BOT_PRIVATE_KEY as `0x${string}`);

// Create wallet client with public actions
export const walletClient = createWalletClient({
  account,
  chain: base,
  transport: http(process.env.BASE_RPC_URL),
}).extend(publicActions);

export const botAddress = account.address;

console.log('✅ Bot wallet initialized:', botAddress);
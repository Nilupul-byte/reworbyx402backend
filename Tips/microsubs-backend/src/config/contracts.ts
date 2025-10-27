// src/config/contracts.ts

export const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS as `0x${string}`;
export const USDC_ADDRESS = process.env.USDC_ADDRESS as `0x${string}`;

export const ESCROW_ABI = [
  {
    inputs: [
      { name: 'usernameHash', type: 'bytes32' },
      { name: 'token', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    name: 'tip',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [
      { name: 'usernameHash', type: 'bytes32' },
      { name: 'token', type: 'address' },
      { name: 'receiver', type: 'address' },
    ],
    name: 'claim',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'usernameHash', type: 'bytes32' },
    ],
    name: 'getBalance',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, name: 'from', type: 'address' },
      { indexed: true, name: 'usernameHash', type: 'bytes32' },
      { indexed: true, name: 'token', type: 'address' },
      { indexed: false, name: 'amount', type: 'uint256' },
    ],
    name: 'TipSent',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, name: 'usernameHash', type: 'bytes32' },
      { indexed: true, name: 'receiver', type: 'address' },
      { indexed: true, name: 'token', type: 'address' },
      { indexed: false, name: 'amount', type: 'uint256' },
    ],
    name: 'Claimed',
    type: 'event',
  },
] as const;
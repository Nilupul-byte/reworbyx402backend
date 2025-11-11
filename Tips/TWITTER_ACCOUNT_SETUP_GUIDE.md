# @RewoBot Twitter Account Setup Guide

## Step-by-Step Guide to Setting Up Your Twitter Bot Account

---

## Part 1: Create the Twitter Account (15 minutes)

### Step 1: Create a New Twitter Account
1. **Use a different browser or incognito mode** (to avoid conflicts with your personal account)
2. Go to https://twitter.com/signup
3. Create account with these details:
   - **Username**: `RewoBot` (or your preferred bot name)
   - **Display Name**: `RewoBot` or `Rewo Bot 🤖`
   - **Email**: Use a new email (or use email+rewobot@gmail.com trick)
   - **Phone**: Twitter will require phone verification

4. **Complete verification**:
   - Verify email
   - Verify phone number
   - Complete any CAPTCHA challenges

### Step 2: Set Up the Bot Profile
1. **Profile Picture**: Upload a bot/crypto-themed image
2. **Bio**: Add something like:
   ```
   🤖 Crypto tipping bot for Twitter
   💸 Send tips to your friends with mentions
   ⚡ Powered by Base & Privy
   🔗 tipstesting.netlify.app
   ```
3. **Header Image**: Optional - create a crypto/bot themed banner
4. **Location**: Optional - add your location or "Blockchain"

### Step 3: Secure the Account
1. **Enable 2FA** (Two-Factor Authentication):
   - Go to Settings → Security → Two-factor authentication
   - Use authenticator app (Google Authenticator or Authy)
   - **Save backup codes** in a safe place

2. **Update password**:
   - Use a strong, unique password
   - Store it in a password manager

---

## Part 2: Create Twitter Developer Account (20-30 minutes)

### Step 1: Apply for Twitter Developer Access
1. Go to https://developer.twitter.com/en/portal/dashboard
2. **Sign in** with your @RewoBot account
3. Click **"Sign up for Free Account"** or **"Apply"**

### Step 2: Fill Out the Application

#### Basic Information:
- **What's your name?**: Your real name
- **Country**: Your country
- **What would you like us to call you?**: Your name or nickname

#### Use Case Information:
Select: **"Making a bot"**

#### Tell us about your bot:
**Example application text you can use/modify:**

```
I'm building a crypto tipping bot called RewoBot that allows Twitter users to send cryptocurrency tips to each other through simple mentions.

How it works:
1. Users authenticate via Twitter OAuth and get an auto-generated crypto wallet
2. Users can send crypto tips by tweeting: "@RewoBot send 0.01 ETH to @friend"
3. The bot detects mentions, parses commands, and executes blockchain transactions
4. Recipients can claim tips by verifying Twitter account ownership

Technical implementation:
- Backend: Express.js with Privy server wallets for custodial wallet management
- Blockchain: Base network (Ethereum L2) for low-cost transactions
- Tokens: ETH and USDC
- Rate limiting: 10 transactions/hour, 50/day per user with spending limits

API usage:
- Mentions timeline API: Poll every 60 seconds to detect new mentions
- Tweet API: Reply to users with transaction confirmations and errors
- User lookup: Verify recipient accounts exist
- Estimated usage: ~1,440 requests/day (1 poll/minute)

The bot promotes financial inclusion by making crypto accessible through familiar social media interactions. All transactions are public on the blockchain for transparency.

This is an educational project to learn about Web3 integration with social platforms.
```

#### Will your app use Tweet, Retweet, Like, Follow, or Direct Message functionality?
**Yes**

Explain:
```
Yes, the bot will:
1. Reply to tweets with transaction confirmations/errors
2. Send DMs for security notifications (optional future feature)
3. Read mentions timeline to detect tipping commands
```

#### Are you planning to analyze Twitter data?
**No** (or minimal - just parsing mentions for commands)

#### Will your product, service, or analysis make Twitter content or derived information available to a government entity?
**No**

### Step 3: Accept Terms and Submit
1. Review your application
2. Accept Twitter Developer Agreement
3. Submit application

**Wait time**: Usually approved within **minutes to 24 hours**

---

## Part 3: Create Twitter App & Get API Keys (10 minutes)

### Step 1: Create a New App
1. Once approved, go to https://developer.twitter.com/en/portal/dashboard
2. Click **"+ Create App"** or **"Create Project"**
3. Fill in details:
   - **App name**: `RewoBot` or `RewoBot-Production`
   - **Environment**: Choose based on your plan (usually "Development")

### Step 2: Get Your API Keys

#### You'll need 5 credentials:

1. **API Key** (also called Consumer Key)
2. **API Secret** (also called Consumer Secret)
3. **Bearer Token**
4. **Access Token**
5. **Access Token Secret**

#### How to get them:

1. **API Key & Secret**:
   - Go to your app → "Keys and tokens" tab
   - Under "Consumer Keys", you'll see:
     - API Key
     - API Secret
   - **Copy these immediately** (you can only see API Secret once!)

2. **Bearer Token**:
   - Same "Keys and tokens" tab
   - Click "Generate" under Bearer Token
   - **Copy and save it**

3. **Access Token & Secret**:
   - Same "Keys and tokens" tab
   - Under "Authentication Tokens"
   - Click "Generate" for Access Token and Secret
   - **Important**: Set permissions to **"Read and Write"**
   - **Copy both** (you can only see the secret once!)

### Step 3: Configure App Settings

1. **App Permissions**:
   - Go to app Settings
   - Set permissions to: **"Read and Write"** (not just "Read")
   - This allows the bot to reply to tweets

2. **User Authentication Settings** (for OAuth):
   - Go to "User authentication settings"
   - Click "Set up"
   - App permissions: **Read and Write**
   - Type of App: **Web App**
   - Callback URL: `https://tipstesting.netlify.app/api/auth/callback/twitter`
   - Website URL: `https://tipstesting.netlify.app`
   - Click Save

---

## Part 4: Apply for Elevated Access (CRITICAL - Do this immediately!)

### Why You Need This:
- **Free tier**: Only 1 request per 15 minutes on mentions endpoint ❌
- **Elevated tier**: 180 requests per 15 minutes ✅
- **Our bot needs**: ~15 requests per 15 minutes (polling every 60 seconds)

### How to Apply:

1. Go to https://developer.twitter.com/en/portal/products/elevated
2. Click **"Apply for Elevated"**
3. Fill out the form:

#### What's your use case?
```
I need elevated access for my crypto tipping bot (@RewoBot) which allows users to send cryptocurrency via Twitter mentions.

Current limitation: The free tier only allows 1 request per 15 minutes on the mentions timeline endpoint, which prevents my bot from detecting user commands in a timely manner.

With elevated access (180 requests/15 min), my bot can poll every 60 seconds, allowing near real-time responses to users while staying well under rate limits (15 requests per 15 minutes).

Technical details:
- Polling interval: 60 seconds
- Estimated usage: 1,440 requests/day on mentions endpoint
- Well under elevated limits: 17,280 requests/day allowed
- No other high-volume endpoints needed

This is an educational project demonstrating Web3 social integration.
```

#### Will you make Twitter content available to a government?
**No**

4. Submit and **wait for approval** (usually < 24 hours, often immediate)

---

## Part 5: Add Credentials to Railway (5 minutes)

Once you have all your API keys:

### Add to Railway Environment Variables:

1. Go to your Railway project
2. Navigate to your backend service
3. Go to **Variables** tab
4. Add these variables:

```env
TWITTER_API_KEY=your_api_key_here
TWITTER_API_SECRET=your_api_secret_here
TWITTER_BEARER_TOKEN=your_bearer_token_here
TWITTER_ACCESS_TOKEN=your_access_token_here
TWITTER_ACCESS_TOKEN_SECRET=your_access_secret_here
TWITTER_BOT_USERNAME=RewoBot
```

### Important Notes:
- **Don't include quotes** around the values
- Make sure there are **no spaces** before/after the `=`
- Click **"Add"** for each variable
- Railway will **auto-redeploy** after adding variables

---

## Part 6: Test Your Setup (10 minutes)

### Step 1: Wait for Railway to Deploy
- Check Railway logs to see deployment progress
- Look for: `[TwitterClient] Initialized with user ID: ...`

### Step 2: Check Bot Status
```bash
curl https://micro-back-production.up.railway.app/api/twitter/status
```

**Expected response when working:**
```json
{
  "status": "online",
  "mode": "polling",
  "polling": {
    "isRunning": true,
    "pollIntervalSeconds": 60,
    "lastTweetId": null
  },
  "configuration": {
    "apiKey": true,
    "apiSecret": true,
    "bearerToken": true,
    "accessToken": true,
    "accessSecret": true
  },
  "ready": true
}
```

### Step 3: Enable Bot for Your Account

First, you need your Twitter user ID. Get it here:
- Go to https://tweeterid.com/
- Enter your Twitter username
- Copy your numeric user ID

Then enable the bot:
```bash
curl -X POST https://micro-back-production.up.railway.app/api/users/bot-settings \
  -H "Content-Type: application/json" \
  -d '{
    "twitterId": "YOUR_TWITTER_USER_ID",
    "botEnabled": true
  }'
```

### Step 4: Test with a Tweet

1. **Fund your wallet** with test ETH on Base:
   - Go to https://tipstesting.netlify.app
   - Login with Twitter
   - Copy your wallet address
   - Get Base Sepolia testnet ETH from: https://www.coinbase.com/faucets/base-ethereum-sepolia-faucet
   - Or use Base mainnet with real ETH (for production)

2. **Send a test tweet**:
   ```
   @RewoBot help
   ```

3. **Wait ~60 seconds** (polling interval)

4. **Check for bot reply** with help message

5. **Try a transaction**:
   ```
   @RewoBot send 0.001 ETH to @YourTestAccount
   ```

6. **Verify**:
   - Bot should reply within 60 seconds
   - Reply should contain transaction hash
   - Check transaction on https://basescan.org

---

## Troubleshooting

### Bot Not Responding?

1. **Check Railway logs**:
   ```bash
   railway logs
   ```
   Look for errors in polling service

2. **Check rate limits**:
   - If you see "429 Too Many Requests", elevated access not approved yet
   - Temporary fix: Increase polling interval to 5 minutes

3. **Check initialization**:
   - Look for `[TwitterClient] Initialized with user ID: ...` in logs
   - If missing, API credentials might be wrong

4. **Verify bot is enabled**:
   ```bash
   curl https://micro-back-production.up.railway.app/api/users/twitter/YOUR_TWITTER_ID
   ```
   Should show `"botEnabled": true`

### API Key Issues?

- **Regenerate keys** if they're not working
- Make sure you copied them **immediately** after generation
- API Secret and Access Token Secret can only be seen **once**
- If you lost them, regenerate new ones

### Rate Limit Still Hit After Elevated Approval?

- Wait 15 minutes for limits to reset
- Make sure you're using the **correct API keys** (regenerate after approval if needed)
- Check Twitter Developer Dashboard for current tier

---

## Security Checklist

Before going live:

- [ ] 2FA enabled on @RewoBot Twitter account
- [ ] Strong unique password set
- [ ] Backup codes saved securely
- [ ] API keys stored in Railway (not in code)
- [ ] API keys not committed to git
- [ ] App permissions set to "Read and Write" only (not DM unless needed)
- [ ] Rate limiting enabled in bot code (already done ✅)
- [ ] Transaction limits configured (already done ✅)

---

## Summary

### Total Time: ~1-2 hours (plus waiting for approvals)

### Order of Operations:
1. ✅ Create @RewoBot Twitter account (15 min)
2. ✅ Apply for Developer account (30 min)
3. ⏳ Wait for approval (instant to 24 hours)
4. ✅ Create app and get API keys (10 min)
5. ✅ Apply for Elevated Access (10 min)
6. ⏳ Wait for Elevated approval (instant to 24 hours)
7. ✅ Add keys to Railway (5 min)
8. ✅ Test the bot (10 min)

### You Can Start Now:
- Steps 1-5 can be done immediately
- While waiting for Elevated Access, you can test locally with increased polling interval
- Once Elevated is approved, bot will work at full speed (60 sec polling)

---

## Next Steps After Setup

Once your bot is working:

1. **Monitor Railway logs** for errors
2. **Test all commands**: help, balance, send
3. **Test error cases**: insufficient balance, invalid commands
4. **Invite friends to test** (give them test ETH)
5. **Update TODO.md** with completion status
6. **Consider adding analytics** to track usage

---

Need help? Check:
- Twitter Developer Docs: https://developer.twitter.com/en/docs
- Privy Docs: https://docs.privy.io
- Railway Docs: https://docs.railway.app
- Base Docs: https://docs.base.org

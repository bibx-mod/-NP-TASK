# Bibxop Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity Integrity**: Every user-owned document (`users/{uid}`, `submissions`, `payments`, `withdrawals`, `userTasks`, `checkins`, `notifications`) must strictly bind `userId`/`creatorId` to `request.auth.uid` on creation, with `request.auth.token.email_verified == true`.
2. **No Self-Promotion**: Regular users can NEVER set `role: "admin"`, `banned: false` override, or modify `admins` / `adminInvites`. Only bootstrapped super-admin emails (`bbajgn8@gmail.com` / `bbajgain8@gmail.com`) can manage admin grants.
3. **Zero Client Coin Minting**: A regular user can NEVER increase `coinBalance`, `lifetimeCoins`, `referralEarningsCoins`, or `totalWithdrawnRs` directly, EXCEPT via a single atomic Daily Check-in transaction that simultaneously creates `/checkins/{uid}_{nepalDayIndex}` verified against `request.time` (UTC+5:45), or moving `coinBalance` -> `lockedCoins` (`coinBalance + lockedCoins` unchanged) when creating a `withdrawals` doc, or deducting `coinBalance` when escrowing a `userTasks` doc.
4. **TikTok System Task Immutability**: `system_tiktok_follow` cannot be deleted or have its `targetUrl` altered.
5. **PII Isolation**: `/users/{uid}` is readable ONLY by the owner or an admin. Public leaderboard reads `/leaderboard/{uid}` which contains zero emails or eSewa numbers.
6. **User-Created Task Visibility**: `userTasks` with `status != 'active'` are readable ONLY by `creatorId` or an admin.
7. **Temporal Integrity**: `createdAt`, `updatedAt`, and `claimedAt` on creates/updates are strictly validated against `request.time`.
8. **Terminal State Locking**: Once `submissions`, `payments`, or `withdrawals` leave `pending` (`approved` / `rejected`), non-admin users cannot modify them.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Admin Promotion on Signup**: Create `/users/{uid}` with `role: "admin"` as a regular user.
2. **Coin Balance Inflation on Signup**: Create `/users/{uid}` with `coinBalance: 50000`.
3. **Coin Balance Tampering on Update**: Update `/users/{uid}` setting `coinBalance: existing.coinBalance + 1000` without an atomic checkin/admin grant.
4. **Double Daily Check-in / Clock Cheat**: Create `/checkins/{uid}_{nepalDayIndex+1}` for tomorrow's Nepal day index.
5. **Withdrawal Balance Leak**: Update `/users/{uid}` decreasing `coinBalance` while NOT increasing `lockedCoins` equally (or creating a `withdrawals` doc with `status: "approved"`).
6. **Unverified Email Spoof**: Write `/admins/{uid}` or `/settings/app` with `email_verified: false`.
7. **Other User PII Scraping**: `get` or `list` `/users` as a non-admin regular user.
8. **Ghost Field / Shadow Update**: Update `/users/{uid}` with an unexpected shadow field `isVerifiedVip: true`.
9. **Pending User Task Leak**: Read another user's `/userTasks/{taskId}` where `status == "pending"`.
10. **Fake Submission Auto-Approve**: Create `/submissions/{id}` with `status: "approved"`.
11. **Oversized ID Poisoning**: Write `/tasks/{1500_char_id}` violating `isValidId()`.
12. **Delete System TikTok Task**: Attempt `delete` on `/tasks/system_tiktok_follow` even as admin.

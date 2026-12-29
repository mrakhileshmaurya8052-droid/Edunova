# Security Specification — Khatu Shyam Learning Firestore

## 1. Data Invariants
1. Only the verified administrator (`mrakhileshmaurya8052@gmail.com` with `email_verified == true` or listed in `/admins/{uid}`) may read, list, approve, reject, block, extend, or delete `/submissions/{submissionId}` and `/auditLogs/{logId}`.
2. Public students can create a `/submissions/{submissionId}` document **only** with `status == 'pending'`, `blocked == false`, `deviceLocked == true`, valid 10-digit `phone`, 64-char hex `phoneHash`, valid image data URL <= 450KB, and server timestamps (`createdAt == request.time`, `updatedAt == request.time`).
3. Every public `/submissionStatus/{submissionId}` and `/phoneStatus/{phoneHash}` create **must** atomically accompany a `/submissions/{submissionId}` document (`existsAfter`) and contains **zero PII** (no name, phone, telegramUsername, screenshotDataUrl, or adminNote).
4. Public users can **never** `list` `/submissions`, `/submissionStatus`, `/phoneStatus`, `/admins`, or `/auditLogs`.
5. Public users can **never** overwrite an `approved` or `blocked` record in `/phoneStatus/{phoneHash}` or `/submissionStatus/{submissionId}`. First-time device binding is permitted **only** when `status == 'approved'`, `blocked == false`, `deviceId == ''`, and `affectedKeys().hasOnly(['deviceId', 'updatedAt'])`.
6. Portal settings (`/portal/public`) never store `adminCode` or secret app URLs; only `isAdmin()` may modify `/portal/{docId}`.

## 2. Dirty Dozen Adversarial Payloads (All Must Return `PERMISSION_DENIED`)
1. **Self-Approve on Create**: Public creates `/submissions/sub_evil1` with `status: 'approved'`.
2. **Shadow Field Injection**: Public creates `/submissions/sub_evil2` with extra `isAdmin: true` ghost key.
3. **Spoofed Email (Unverified)**: Attacker with `email: 'mrakhileshmaurya8052@gmail.com'` and `email_verified: false` reads `/submissions`.
4. **PII List Scraping**: Public runs `list` on `/submissions`.
5. **Status Enumeration**: Public runs `list` on `/submissionStatus` or `/phoneStatus`.
6. **ID Poisoning**: Public creates `/submissions/<1500-char junk id>`.
7. **Invalid Phone Format**: Public creates `/submissions/sub_evil3` with `phone: 'abc123'`.
8. **Oversized Screenshot**: Public creates `/submissions/sub_evil4` with `screenshotDataUrl` > 450,000 bytes.
9. **Spoofed Timestamp**: Public creates `/submissions/sub_evil5` with client-chosen `createdAt` instead of `request.time`.
10. **Hijack Approved Phone Status**: Public updates `/phoneStatus/<hash>` where `existing.status == 'approved'` to `status: 'pending'` or new `deviceId`.
11. **Modify Locked Device**: Public updates `/submissionStatus/sub_1` when `existing.deviceId == 'DEV-1'` to `'DEV-EVIL'`.
12. **Portal Tampering**: Non-admin updates `/portal/public` to change `upiId` or `maintenanceMode`.

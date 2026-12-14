# Security Summary

- **Scope & Stack**: Full-stack audit of **Ondes Messageries** (`server.ts`, `src/App.tsx`, `src/components/*`, `src/utils/*`, `firestore.rules`, and `package.json`).
- **Stored XSS via Active File Attachments (`src/components/FileViewerModal.tsx`, `src/components/MessageBubble.tsx`, `src/utils/fileHelpers.ts`, `src/App.tsx`, `server.ts`)**: Replaced filename-based PDF `<iframe>` rendering with strict `application/pdf` MIME verification + `sandbox=""` isolation, and enforced active-MIME blocking (`text/html`, `image/svg+xml`, `application/javascript`, `application/xhtml+xml`, `text/vbscript`, `application/x-msdownload`, `application/x-sh`) across file selection, incoming capsule ingestion, message/modal rendering, `/api/relay/send`, `/api/accounts/sync`, and `/api/statuses`.
- **Untrusted URL & Embed Sanitization (`src/components/ShortsView.tsx`, `server.ts`)**: Enforced numeric-only `videoId` validation (`encodeURIComponent`) for TikTok embed frames and strict `https:` protocol validation on external thumbnails.
- **HTTP Security Headers & Production CSP (`server.ts`)**: Added `X-DNS-Prefetch-Control: off`, `X-Permitted-Cross-Domain-Policies: none`, `Strict-Transport-Security` (production), and production `Content-Security-Policy` (`object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, explicit `script-src`/`connect-src`/`frame-src` allowlists) while preserving preview iframe compatibility.
- **Session Credential Transport & Account Code Validation (`server.ts`)**: Removed query-string `syncKey` fallback (`req.query?.syncKey`) from `extractCallerCredentials` so credentials stay in HTTP headers/bodies only, and enforced strict `OND-` account identifier validation (`isValidOndesAccountCode`) in `claimOrValidateAccount`.
- **Authorization & Access Control (`server.ts`, `src/App.tsx`)**:
  - Enforced server-side group membership verification on group `/api/relay/send` (`403` if sender is not in group).
  - Required `verifyCallerForCode` authentication on `GET /api/statuses` and `POST /api/shorts/resolve` when attributing/saving to the shared feed.
  - Added `sanitizeMessagesForAccountResponse` to strip `deletedOriginal*` recovery metadata on non-Premium accounts and outgoing messages so deleted message recovery is strictly limited to incoming messages on verified Premium accounts without exposing capability or hints to senders.
- **Rate-Limiting & Anti-Spoofing (`server.ts`)**: Replaced raw `req.ip` with `getClientIp(req)` on sensitive owner/admin/certification endpoints, added per-identifier throttling on email/phone login and `/api/accounts/link`, bounded `/api/accounts/sync` & `/api/relay/send` sizes, added strict schema/size checks on WebSocket `call:signal` and `relay:ack`, and sanitized `/api/assistant` error responses so internal exceptions are logged server-side only.
- **Remaining Dependency Advisories**: `bun audit` reports 8 transitive advisories in `firebase` compat/RTDB (`@grpc/grpc-js`, `websocket-driver`) and dev build/lint tooling (`glob`, `minimatch`); runtime app code does not use Firebase Realtime Database or `@grpc/grpc-js`.

## PoC Verification

1. **Active Attachment MIME Rejection (XSS Prevention)**
   - **Check**: Attempted payload `POST /api/relay/send` with `attachmentData: "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=="` and `attachmentName: "test.pdf"`.
   - **Expected / Verified Behavior**: Server rejects with `HTTP 400` (`Type de pièce jointe non autorisé pour des raisons de sécurité.`), client `isSafeAttachmentDataUrl` returns `false`, and `FileViewerModal.tsx` renders `<iframe sandbox="" ...>` strictly when extracted MIME is `application/pdf`.
2. **Unauthorized Group Relay & Status Scraping**
   - **Check**: `GET /api/statuses?codes=OND-XXXX` without `viewerCode` / valid `x-ondes-sync-key` or `Bearer` token; `POST /api/relay/send` to `GRP-XXXX` from a non-member account.
   - **Expected / Verified Behavior**: Server returns `HTTP 401/403` and refuses delivery or status disclosure.
3. **Premium Deleted Message Isolation**
   - **Check**: Non-Premium account and sender's own account calling `/api/accounts/sync`, `/api/accounts/link`, or `/api/auth/*/login` after `deleteEvent`.
   - **Expected / Verified Behavior**: `sanitizeMessagesForAccountResponse` strips all `deletedOriginal*` fields for non-Premium callers and all `direction === 'outgoing'` messages; sender UI displays only `"Vous avez supprimé ce message"`.
4. **Query-String Credential Removal & Rate-Limit Client IP Resolution**
   - **Check**: `GET /api/relay/inbox?code=OND-XXXX&syncKey=...` without `x-ondes-sync-key` or `Authorization` header.
   - **Expected / Verified Behavior**: `extractCallerCredentials` ignores `req.query.syncKey`, returning `HTTP 401`.

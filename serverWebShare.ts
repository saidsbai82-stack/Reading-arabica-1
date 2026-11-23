import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import {
  consumeShareLinkAtomic,
  createShareLinkRecord,
  describeStorageError,
  findLatestActiveLinkForCreator,
  getShareLinkById,
  getWebSessionByHash,
  revokeShareLinkById,
  type ShareLinkRecord,
  type ShareLinkStatus,
} from './serverStorage.ts';

const LINK_TTL_MS = 10 * 60 * 1000; // 10 minutes before use
const WEB_SESSION_TTL_MS = 60 * 60 * 1000; // 60 minutes active web session
const COOKIE_MAX_AGE_SEC = 24 * 60 * 60; // Keep cookie marker for 24h so server detects expired 60m sessions cleanly

const CREATOR_COOKIE = 'baraem_app_creator';
const WEB_SESSION_COOKIE = 'baraem_web_session';

// Session signing key from env with strong ephemeral CSPRNG fallback
const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

export type { ShareLinkStatus, ShareLinkRecord };

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

function hmacHex(raw: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(raw, 'utf8').digest('hex');
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header || typeof header !== 'string') return out;
  for (const pair of header.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || req.protocol === 'https' || xfProto === 'https';
}

function setHttpCookie(req: Request, res: Response, name: string, value: string, maxAgeSec: number): void {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
    isHttps ? 'Secure' : '',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    isHttps ? 'Partitioned' : '',
  ].filter(Boolean);
  res.append('Set-Cookie', parts.join('; '));
}

function clearHttpCookie(req: Request, res: Response, name: string): void {
  setHttpCookie(req, res, name, '', 0);
}

function isPreviewHost(hostOrUrl: string): boolean {
  const lower = hostOrUrl.toLowerCase();
  return lower.includes('ais-dev-') || lower.includes('ais-pre-');
}

export function resolvePublicBaseUrl(req: Request): string {
  const configured = process.env.PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return `${parsed.protocol}//${parsed.host}`;
      }
    } catch {
      // Fallback below
    }
  }

  // Prefer a configured standalone domain in ALLOWED_ORIGINS over preview hosts
  const extraOrigins = process.env.ALLOWED_ORIGINS?.trim();
  if (extraOrigins) {
    for (const item of extraOrigins.split(',')) {
      const trimmed = item.trim();
      if (!trimmed || !trimmed.includes('://')) continue;
      try {
        const parsed = new URL(trimmed);
        if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && !isPreviewHost(parsed.host)) {
          return `${parsed.protocol}//${parsed.host}`;
        }
      } catch {
        // Ignore malformed item
      }
    }
  }

  const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  const proto = isHttpsRequest(req) ? 'https' : 'http';
  if (forwardedHost) {
    return `${proto}://${forwardedHost}`;
  }
  return '';
}

function getAllowedHostSet(req: Request): Set<string> {
  const hosts = new Set<string>();
  const requestHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (requestHost) hosts.add(requestHost);

  const publicUrl = process.env.PUBLIC_APP_URL?.trim();
  if (publicUrl) {
    try {
      hosts.add(new URL(publicUrl).host.toLowerCase());
    } catch {
      // Ignore invalid URL
    }
  }

  const extraOrigins = process.env.ALLOWED_ORIGINS?.trim();
  if (extraOrigins) {
    for (const item of extraOrigins.split(',')) {
      const trimmed = item.trim();
      if (!trimmed) continue;
      try {
        const host = trimmed.includes('://') ? new URL(trimmed).host : trimmed;
        if (host) hosts.add(host.toLowerCase());
      } catch {
        // Ignore malformed item
      }
    }
  }

  return hosts;
}

function verifyMutationOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  const hasCustomAppHeader = req.headers['x-requested-with'] === 'BaraemApp';

  if (typeof origin === 'string' && origin.trim()) {
    try {
      const parsedOrigin = new URL(origin);
      const originHost = parsedOrigin.host.toLowerCase();
      const allowedHosts = getAllowedHostSet(req);
      if (allowedHosts.has(originHost)) {
        return true;
      }
      // Behind reverse proxies that rewrite Host to loopback without X-Forwarded-Host,
      // browsers still cannot send custom X-Requested-With cross-origin without CORS preflight.
      const rawHost = String(req.headers.host || '').toLowerCase();
      if (
        hasCustomAppHeader &&
        (rawHost.startsWith('127.0.0.1') || rawHost.startsWith('localhost')) &&
        (parsedOrigin.protocol === 'https:' || parsedOrigin.protocol === 'http:')
      ) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }
  // Allow native app / non-browser client only when custom app header is explicitly present
  return hasCustomAppHeader;
}

function applySecurityNoStoreHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

function sanitizeLinkSummary(link: ShareLinkRecord) {
  return {
    id: link.id,
    status: link.status,
    createdAt: link.createdAt,
    expiresAt: link.expiresAt,
    usedAt: link.usedAt,
    revokedAt: link.revokedAt,
  };
}

function isValidRawToken(token: unknown): token is string {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{20,128}$/.test(token.trim());
}

function isValidUuid(id: unknown): id is string {
  return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id.trim());
}

export function registerWebShareRoutes(app: Express): void {
  // 1. Check current session mode: either primary App/Android mode or temporary Web Share guest session
  app.get('/api/web-share/session', async (req: Request, res: Response) => {
    applySecurityNoStoreHeaders(res);
    try {
      const cookies = parseCookies(req);
      const rawSession = cookies[WEB_SESSION_COOKIE];

      if (rawSession && rawSession.length >= 20) {
        const sessionHash = hmacHex(rawSession);
        const found = await getWebSessionByHash(sessionHash);

        if (!found || found.revoked) {
          return res.json({
            mode: 'guest',
            active: false,
            expired: true,
            message: 'انتهت جلسة الويب، يرجى إنشاء رابط جديد من التطبيق',
          });
        }

        const expMs = Date.parse(found.expiresAt);
        const nowMs = Date.now();
        if (!Number.isFinite(expMs) || nowMs >= expMs) {
          return res.json({
            mode: 'guest',
            active: false,
            expired: true,
            expiresAt: found.expiresAt,
            message: 'انتهت جلسة الويب، يرجى إنشاء رابط جديد من التطبيق',
          });
        }

        return res.json({
          mode: 'guest',
          active: true,
          expired: false,
          sessionId: found.id,
          expiresAt: found.expiresAt,
          remainingSeconds: Math.max(0, Math.floor((expMs - nowMs) / 1000)),
        });
      }

      // Primary App / Android host mode
      let rawCreator = cookies[CREATOR_COOKIE];
      let issueNewCreatorCookie = false;
      if (!rawCreator || !/^[A-Za-z0-9_-]{20,128}$/.test(rawCreator)) {
        rawCreator = crypto.randomBytes(32).toString('base64url');
        issueNewCreatorCookie = true;
      }
      const creatorHash = hmacHex(rawCreator);
      const activeLink = await findLatestActiveLinkForCreator(creatorHash);

      if (issueNewCreatorCookie) {
        setHttpCookie(req, res, CREATOR_COOKIE, rawCreator, 30 * 24 * 60 * 60);
      }

      return res.json({
        mode: 'app',
        active: true,
        activeLink: activeLink ? sanitizeLinkSummary(activeLink) : null,
      });
    } catch (err) {
      const info = describeStorageError(err);
      console.error('[web-share/session]', info.code, err instanceof Error ? err.message : err);
      return res.status(info.status).json({ error: info.message, errorCode: info.code });
    }
  });

  // 2. Create a new cryptographically strong 10-minute One-Time Access Link (Primary/Android App only)
  app.post('/api/web-share/create', async (req: Request, res: Response) => {
    applySecurityNoStoreHeaders(res);
    if (!verifyMutationOrigin(req)) {
      return res.status(403).json({
        error: 'تعذر التحقق من نطاق الطلب (Origin / ALLOWED_ORIGINS).',
        errorCode: 'origin_not_allowed',
      });
    }

    const cookies = parseCookies(req);
    if (cookies[WEB_SESSION_COOKIE]) {
      return res.status(403).json({
        error: 'لا يمكن إنشاء رابط جديد من داخل جلسة الويب المؤقتة.',
        errorCode: 'guest_forbidden',
      });
    }

    try {
      const revokePrevious = req.body?.revokePrevious !== false;

      let rawCreator = cookies[CREATOR_COOKIE];
      let setNewCreator = false;
      if (!rawCreator || !/^[A-Za-z0-9_-]{20,128}$/.test(rawCreator)) {
        rawCreator = crypto.randomBytes(32).toString('base64url');
        setNewCreator = true;
      }
      const creatorHash = hmacHex(rawCreator);

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const rawToken = crypto.randomBytes(32).toString('base64url');
      const tokenHash = sha256Hex(rawToken);
      const linkId = crypto.randomUUID();
      const expiresAt = new Date(nowMs + LINK_TTL_MS).toISOString();

      const record: ShareLinkRecord = {
        id: linkId,
        tokenHash,
        creatorHash,
        createdAt: nowIso,
        expiresAt,
        status: 'active',
        usedAt: null,
        revokedAt: null,
        webSessionId: null,
      };

      await createShareLinkRecord({ record, revokePrevious });

      if (setNewCreator) {
        setHttpCookie(req, res, CREATOR_COOKIE, rawCreator, 30 * 24 * 60 * 60);
      }

      const sharePath = `/?access=${encodeURIComponent(rawToken)}`;
      const baseUrl = resolvePublicBaseUrl(req);
      const shareUrl = baseUrl ? `${baseUrl}${sharePath}` : sharePath;

      return res.status(201).json({
        link: sanitizeLinkSummary(record),
        token: rawToken,
        sharePath,
        shareUrl,
        isPreviewHost: isPreviewHost(shareUrl),
        ttlSeconds: Math.floor(LINK_TTL_MS / 1000),
      });
    } catch (err) {
      const info = describeStorageError(err);
      console.error('[web-share/create]', info.code, err instanceof Error ? err.message : err);
      return res.status(info.status).json({ error: info.message, errorCode: info.code });
    }
  });

  // 3. Atomic One-Time Link Verification & Consumption -> Creates separate 60-minute Web Session
  app.post('/api/web-share/consume', async (req: Request, res: Response) => {
    applySecurityNoStoreHeaders(res);
    if (!verifyMutationOrigin(req)) {
      return res.status(403).json({ valid: false, status: 'invalid', message: 'طلب غير مصرح به.' });
    }

    const rawToken = req.body?.token;
    if (!isValidRawToken(rawToken)) {
      return res.status(400).json({ valid: false, status: 'invalid', message: 'الرابط غير صالح.' });
    }

    try {
      const tokenHash = sha256Hex(rawToken.trim());
      const webSessionId = crypto.randomUUID();
      const rawSessionSecret = crypto.randomBytes(32).toString('base64url');
      const sessionHash = hmacHex(rawSessionSecret);

      const outcome = await consumeShareLinkAtomic({
        tokenHash,
        webSessionId,
        sessionHash,
        sessionTtlMs: WEB_SESSION_TTL_MS,
      });

      if (!outcome.valid) {
        return res.status(outcome.httpStatus).json({
          valid: false,
          status: outcome.status,
          message: outcome.message,
        });
      }

      // Bind HttpOnly Web Session cookie and clear any creator privilege on this browser
      setHttpCookie(req, res, WEB_SESSION_COOKIE, rawSessionSecret, COOKIE_MAX_AGE_SEC);
      clearHttpCookie(req, res, CREATOR_COOKIE);

      return res.status(200).json({
        valid: true,
        sessionId: outcome.sessionId,
        expiresAt: outcome.expiresAt,
        remainingSeconds: Math.floor(WEB_SESSION_TTL_MS / 1000),
        message: 'الرابط صالح، جارٍ فتح التطبيق...',
      });
    } catch (err) {
      const info = describeStorageError(err);
      console.error('[web-share/consume]', info.code, err instanceof Error ? err.message : err);
      return res.status(info.status).json({
        valid: false,
        status: 'error',
        errorCode: info.code,
        message: 'حدث خطأ في الاتصال.',
      });
    }
  });

  // 4. Manually revoke an active link from the Android/Primary App
  app.post('/api/web-share/revoke', async (req: Request, res: Response) => {
    applySecurityNoStoreHeaders(res);
    if (!verifyMutationOrigin(req)) {
      return res.status(403).json({
        error: 'تعذر التحقق من نطاق الطلب (Origin / ALLOWED_ORIGINS).',
        errorCode: 'origin_not_allowed',
      });
    }

    const cookies = parseCookies(req);
    if (cookies[WEB_SESSION_COOKIE]) {
      return res.status(403).json({ error: 'غير مصرح للجلسة المؤقتة.', errorCode: 'guest_forbidden' });
    }

    const rawCreator = cookies[CREATOR_COOKIE];
    if (!rawCreator) {
      return res.status(403).json({ error: 'غير مصرح بإلغاء هذا الرابط.', errorCode: 'missing_creator' });
    }
    const creatorHash = hmacHex(rawCreator);

    const linkId = req.body?.linkId;
    if (!isValidUuid(linkId)) {
      return res.status(400).json({ error: 'معرّف الرابط غير صالح.' });
    }

    try {
      const outcome = await revokeShareLinkById(linkId.trim(), creatorHash);
      if (outcome.status === 'not_found') {
        return res.status(404).json({ error: 'الرابط غير موجود.' });
      }
      if (outcome.status === 'forbidden' || outcome.status !== 'ok') {
        return res.status(403).json({ error: 'غير مصرح بإلغاء هذا الرابط.' });
      }
      return res.status(200).json({
        link: sanitizeLinkSummary(outcome.link),
        message: 'الرابط ملغى.',
      });
    } catch (err) {
      const info = describeStorageError(err);
      console.error('[web-share/revoke]', info.code, err instanceof Error ? err.message : err);
      return res.status(info.status).json({ error: info.message, errorCode: info.code });
    }
  });

  // 5. Inspect current link status (for creator countdown & live consumed indicator)
  app.get('/api/web-share/status/:linkId', async (req: Request, res: Response) => {
    applySecurityNoStoreHeaders(res);
    const cookies = parseCookies(req);
    if (cookies[WEB_SESSION_COOKIE] || !cookies[CREATOR_COOKIE]) {
      return res.status(403).json({ error: 'غير مصرح.' });
    }

    const linkId = req.params.linkId;
    if (!isValidUuid(linkId)) {
      return res.status(400).json({ error: 'معرّف الرابط غير صالح.' });
    }

    const creatorHash = hmacHex(cookies[CREATOR_COOKIE]);

    try {
      const link = await getShareLinkById(linkId.trim());
      if (!link) return res.status(404).json({ error: 'الرابط غير موجود.' });
      if (link.creatorHash !== creatorHash) return res.status(403).json({ error: 'غير مصرح.' });
      return res.status(200).json({ link: sanitizeLinkSummary(link) });
    } catch (err) {
      const info = describeStorageError(err);
      console.error('[web-share/status]', info.code, err instanceof Error ? err.message : err);
      return res.status(info.status).json({ error: info.message, errorCode: info.code });
    }
  });
}

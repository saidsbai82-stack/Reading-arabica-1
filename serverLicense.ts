import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import {
  createLicenseKeyRecord,
  getLicenseKeyByHash,
  listLicenseKeyRecords,
  revokeLicenseKeyById,
  verifyAndActivateLicenseAtomic,
  type LicenseKeyRecord,
} from './serverStorage.ts';

const LICENSE_COOKIE = 'baraem_license_session';
const DEVICE_COOKIE = 'baraem_device_id';
const WEB_SESSION_COOKIE = 'baraem_web_session';

const LICENSE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function getSessionSecret(): string {
  return process.env.SESSION_SECRET?.trim() || fallbackRuntimeSecret;
}
const fallbackRuntimeSecret = crypto.randomBytes(32).toString('hex');

export function isLicenseEnforcementRequired(): boolean {
  return process.env.LICENSE_ENFORCEMENT?.trim().toLowerCase() === 'required';
}

export function getConfiguredPublicHost(): string | null {
  const raw = process.env.PUBLIC_APP_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).host.toLowerCase();
  } catch {
    return null;
  }
}

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

function signCookiePayload(payload: string): string {
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload, 'utf8').digest('base64url');
  return `${payload}.${sig}`;
}

function verifySignedCookiePayload(token: string | undefined): string | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(payload, 'utf8').digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;
  return payload;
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

function generateReadableLicenseKey(): string {
  const segment = (len: number) => {
    const bytes = crypto.randomBytes(len);
    let out = '';
    for (let i = 0; i < len; i++) {
      out += LICENSE_ALPHABET[bytes[i] % LICENSE_ALPHABET.length];
    }
    return out;
  };
  return `BRM-${segment(4)}-${segment(4)}-${segment(4)}-${segment(4)}`;
}

function verifyAdminAuth(req: Request): { ok: boolean; status: number; error?: string } {
  const configuredSecret = process.env.LICENSE_ADMIN_SECRET?.trim() || '';
  if (!configuredSecret) {
    return {
      ok: false,
      status: 503,
      error: 'يرجى ضبط LICENSE_ADMIN_SECRET في إعدادات البيئة على الخادم لإدارة مفاتيح الترخيص.',
    };
  }

  const authHeader = String(req.headers.authorization || '').trim();
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const customHeader = String(req.headers['x-admin-secret'] || '').trim();
  const provided = bearerToken || customHeader;

  if (!provided) {
    return { ok: false, status: 401, error: 'مطلوب رمز إدارة التراخيص.' };
  }

  const providedHash = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const expectedHash = crypto.createHash('sha256').update(configuredSecret, 'utf8').digest();
  if (!crypto.timingSafeEqual(providedHash, expectedHash)) {
    return { ok: false, status: 403, error: 'رمز إدارة التراخيص غير صحيح.' };
  }

  return { ok: true, status: 200 };
}

function sanitizeLicenseSummary(lic: LicenseKeyRecord) {
  return {
    id: lic.id,
    keyPrefix: lic.keyPrefix,
    label: lic.label,
    status: lic.status,
    maxActivations: lic.maxActivations,
    activationsUsed: Array.isArray(lic.activatedDevices) ? lic.activatedDevices.length : 0,
    allowAnyDomain: lic.allowAnyDomain,
    allowedDomain: lic.allowedDomain,
    createdAt: lic.createdAt,
    expiresAt: lic.expiresAt,
    revokedAt: lic.revokedAt,
    lastActivatedAt: lic.lastActivatedAt,
  };
}

function normalizeLicenseKeyInput(rawKey: unknown): string {
  if (typeof rawKey !== 'string') return '';
  return rawKey.trim().toUpperCase().replace(/\s+/g, '');
}

function applyNoStoreHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
}

export function registerLicenseRoutes(app: Express): void {
  // 1. Check current license state (independent of AI Studio URLs)
  app.get('/api/license/status', async (req: Request, res: Response) => {
    applyNoStoreHeaders(res);
    const required = isLicenseEnforcementRequired();
    const cookies = parseCookies(req);
    const hasGuestWebSession = Boolean(cookies[WEB_SESSION_COOKIE]);

    const verifiedKeyHash = verifySignedCookiePayload(cookies[LICENSE_COOKIE]);
    if (verifiedKeyHash) {
      try {
        const record = await getLicenseKeyByHash(verifiedKeyHash);
        if (record && record.status === 'active') {
          return res.json({
            enforcement: required ? 'required' : 'optional',
            licensed: true,
            accessGranted: true,
            license: sanitizeLicenseSummary(record),
            configuredDomain: getConfiguredPublicHost(),
          });
        }
      } catch {
        // Fall through
      }
    }

    return res.json({
      enforcement: required ? 'required' : 'optional',
      licensed: false,
      accessGranted: !required || hasGuestWebSession,
      license: null,
      configuredDomain: getConfiguredPublicHost(),
    });
  });

  // 2. Verify & Activate an independent License Key
  app.post('/api/license/activate', async (req: Request, res: Response) => {
    applyNoStoreHeaders(res);
    const normalizedKey = normalizeLicenseKeyInput(req.body?.licenseKey);
    if (!/^BRM-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(normalizedKey)) {
      return res.status(400).json({
        valid: false,
        message: 'صيغة مفتاح الترخيص غير صحيحة (المتوقع: BRM-XXXX-XXXX-XXXX-XXXX).',
      });
    }

    const cookies = parseCookies(req);
    let deviceId = verifySignedCookiePayload(cookies[DEVICE_COOKIE]);
    let setNewDeviceCookie = false;
    if (!deviceId) {
      deviceId = crypto.randomUUID();
      setNewDeviceCookie = true;
    }

    const requestHost =
      getConfiguredPublicHost() ||
      String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();

    const keyHash = sha256Hex(normalizedKey);

    try {
      const outcome = await verifyAndActivateLicenseAtomic({
        keyHash,
        deviceId,
        requestHost,
      });

      if (!outcome.valid) {
        return res.status(403).json({
          valid: false,
          status: outcome.status,
          message: outcome.message,
        });
      }

      if (setNewDeviceCookie) {
        setHttpCookie(req, res, DEVICE_COOKIE, signCookiePayload(deviceId), 365 * 24 * 60 * 60);
      }
      setHttpCookie(req, res, LICENSE_COOKIE, signCookiePayload(keyHash), 90 * 24 * 60 * 60);

      return res.json({
        valid: true,
        message: 'تم تفعيل الترخيص بنجاح.',
        license: sanitizeLicenseSummary(outcome.license),
      });
    } catch {
      return res.status(500).json({
        valid: false,
        message: 'تعذر التحقق من الترخيص حالياً، يرجى المحاولة مجدداً.',
      });
    }
  });

  // 3. Deactivate current browser's license cookie
  app.post('/api/license/deactivate', (req: Request, res: Response) => {
    applyNoStoreHeaders(res);
    clearHttpCookie(req, res, LICENSE_COOKIE);
    return res.json({ success: true });
  });

  // 4. Admin: Create independent License Key (never tied to AI Studio URLs)
  app.post('/api/license/admin/create', async (req: Request, res: Response) => {
    applyNoStoreHeaders(res);
    const auth = verifyAdminAuth(req);
    if (!auth.ok) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const label = typeof req.body?.label === 'string' && req.body.label.trim() ? req.body.label.trim().slice(0, 120) : 'نسخة براعم مستقلة';
    const maxActivationsRaw = Number(req.body?.maxActivations ?? 5);
    const maxActivations = Number.isFinite(maxActivationsRaw) && maxActivationsRaw >= 0 ? Math.min(1000, Math.floor(maxActivationsRaw)) : 5;
    const validDaysRaw = req.body?.validDays;
    let expiresAt: string | null = null;
    if (validDaysRaw !== undefined && validDaysRaw !== null && Number(validDaysRaw) > 0) {
      expiresAt = new Date(Date.now() + Number(validDaysRaw) * 24 * 60 * 60 * 1000).toISOString();
    }

    const allowedDomainRaw = typeof req.body?.allowedDomain === 'string' ? req.body.allowedDomain.trim().toLowerCase() : '';
    const allowAnyDomain = req.body?.allowAnyDomain !== false && !allowedDomainRaw;

    const rawLicenseKey = generateReadableLicenseKey();
    const keyHash = sha256Hex(rawLicenseKey);
    const prefix = `${rawLicenseKey.slice(0, 8)}-••••-••••-${rawLicenseKey.slice(-4)}`;

    const record: LicenseKeyRecord = {
      id: crypto.randomUUID(),
      keyHash,
      keyPrefix: prefix,
      label,
      status: 'active',
      maxActivations,
      activatedDevices: [],
      allowAnyDomain,
      allowedDomain: allowAnyDomain ? null : allowedDomainRaw,
      createdAt: new Date().toISOString(),
      expiresAt,
      revokedAt: null,
      lastActivatedAt: null,
    };

    try {
      await createLicenseKeyRecord(record);
      return res.status(201).json({
        licenseKey: rawLicenseKey,
        license: sanitizeLicenseSummary(record),
      });
    } catch {
      return res.status(500).json({ error: 'فشل إنشاء مفتاح الترخيص.' });
    }
  });

  // 5. Admin: List issued licenses (masked prefixes only)
  app.get('/api/license/admin/list', async (req: Request, res: Response) => {
    applyNoStoreHeaders(res);
    const auth = verifyAdminAuth(req);
    if (!auth.ok) {
      return res.status(auth.status).json({ error: auth.error });
    }

    try {
      const records = await listLicenseKeyRecords();
      return res.json({
        licenses: records.map(sanitizeLicenseSummary),
      });
    } catch {
      return res.status(500).json({ error: 'فشل قراءة قائمة التراخيص.' });
    }
  });

  // 6. Admin: Revoke an existing license key by ID
  app.post('/api/license/admin/revoke', async (req: Request, res: Response) => {
    applyNoStoreHeaders(res);
    const auth = verifyAdminAuth(req);
    if (!auth.ok) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const licenseId = typeof req.body?.licenseId === 'string' ? req.body.licenseId.trim() : '';
    if (!/^[0-9a-f-]{36}$/i.test(licenseId)) {
      return res.status(400).json({ error: 'معرّف الترخيص غير صالح.' });
    }

    try {
      const revoked = await revokeLicenseKeyById(licenseId);
      if (!revoked) {
        return res.status(404).json({ error: 'الترخيص غير موجود.' });
      }
      return res.json({ license: sanitizeLicenseSummary(revoked) });
    } catch {
      return res.status(500).json({ error: 'فشل إلغاء الترخيص.' });
    }
  });
}

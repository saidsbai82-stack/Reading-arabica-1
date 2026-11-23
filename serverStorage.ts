import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Firestore } from '@google-cloud/firestore';

export type StorageDriver = 'file' | 'firestore';
export type ShareLinkStatus = 'active' | 'used' | 'expired' | 'revoked';
export type LicenseStatus = 'active' | 'revoked' | 'expired';

export interface ShareLinkRecord {
  id: string;
  tokenHash: string;
  creatorHash: string;
  createdAt: string;
  expiresAt: string;
  status: ShareLinkStatus;
  usedAt: string | null;
  revokedAt: string | null;
  webSessionId: string | null;
}

export interface WebSessionRecord {
  id: string;
  sessionHash: string;
  linkId: string;
  createdAt: string;
  expiresAt: string;
  revoked: boolean;
}

export interface LicenseKeyRecord {
  id: string;
  keyHash: string;
  keyPrefix: string;
  label: string;
  status: LicenseStatus;
  maxActivations: number;
  activatedDevices: string[];
  allowAnyDomain: boolean;
  allowedDomain: string | null;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  lastActivatedAt: string | null;
}

interface LocalStoreData {
  version: number;
  links: Record<string, ShareLinkRecord>;
  sessions: Record<string, WebSessionRecord>;
  licenses: Record<string, LicenseKeyRecord>;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function getActiveStorageDriver(): StorageDriver {
  const configured = process.env.STORAGE_DRIVER?.trim().toLowerCase();
  if (configured === 'firestore') return 'firestore';
  return 'file';
}

export function describeStorageError(err: unknown): {
  status: number;
  code: string;
  message: string;
} {
  const e = err as { code?: number | string; message?: string } | undefined;
  const rawCode = String(e?.code ?? '').toUpperCase();
  const rawMsg = String(e?.message ?? '').toLowerCase();

  if (
    rawCode === '7' ||
    rawCode === 'PERMISSION_DENIED' ||
    rawMsg.includes('permission_denied') ||
    rawMsg.includes('permission denied')
  ) {
    return {
      status: 503,
      code: 'firestore_permission_denied',
      message: 'تعذر الوصول إلى قاعدة بيانات Firestore بسبب نقص الصلاحيات (Cloud Datastore User).',
    };
  }

  if (
    rawCode === '5' ||
    rawCode === 'NOT_FOUND' ||
    rawMsg.includes('database') && rawMsg.includes('does not exist') ||
    rawMsg.includes('not_found')
  ) {
    return {
      status: 503,
      code: 'firestore_not_initialized',
      message: 'قاعدة بيانات Firestore غير مهيأة أو غير مفعّلة في هذا المشروع.',
    };
  }

  if (
    rawCode === '16' ||
    rawCode === 'UNAUTHENTICATED' ||
    rawMsg.includes('could not load the default credentials') ||
    rawMsg.includes('unauthenticated')
  ) {
    return {
      status: 503,
      code: 'firestore_unauthenticated',
      message: 'تعذر المصادقة مع قاعدة بيانات Firestore في بيئة التشغيل الحالية.',
    };
  }

  if (
    rawCode === '9' ||
    rawCode === 'FAILED_PRECONDITION' ||
    rawMsg.includes('requires an index')
  ) {
    return {
      status: 503,
      code: 'firestore_precondition_failed',
      message: 'تعذر تنفيذ الاستعلام في قاعدة بيانات Firestore.',
    };
  }

  if (
    rawCode === '14' ||
    rawCode === 'UNAVAILABLE' ||
    rawMsg.includes('deadline') ||
    rawMsg.includes('unavailable')
  ) {
    return {
      status: 503,
      code: 'firestore_unavailable',
      message: 'تعذر الاتصال بقاعدة بيانات Firestore مؤقتاً، يرجى المحاولة مجدداً.',
    };
  }

  if (rawCode === 'EACCES' || rawCode === 'EROFS' || rawCode === 'ENOSPC') {
    return {
      status: 503,
      code: 'storage_write_failed',
      message: 'تعذر الكتابة إلى مساحة التخزين على الخادم.',
    };
  }

  return {
    status: 500,
    code: 'storage_error',
    message: 'حدث خطأ في الاتصال بقاعدة البيانات.',
  };
}

function resolveStoreFilePath(): string {
  const rawDir = process.env.DATA_DIR?.trim();
  const baseDir = rawDir ? path.resolve(rawDir) : path.resolve(process.cwd(), '.data');
  const storePath = path.resolve(baseDir, 'baraem-store.json');
  if (!storePath.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid DATA_DIR path');
  }
  return storePath;
}

// ============================================================================
// 1. Standalone File Driver (Zero-Config / Mounted Persistent Volume on Cloud Run)
// ============================================================================

let fileLockPromise: Promise<void> = Promise.resolve();

function withFileLock<T>(fn: () => Promise<T> | T): Promise<T> {
  const run = fileLockPromise.then(() => fn());
  fileLockPromise = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function readLocalStore(nowMs: number = Date.now()): { store: LocalStoreData; dirty: boolean } {
  const storePath = resolveStoreFilePath();
  const storeDir = path.dirname(storePath);
  if (!fs.existsSync(storeDir)) {
    fs.mkdirSync(storeDir, { recursive: true });
  }

  let store: LocalStoreData = { version: 2, links: {}, sessions: {}, licenses: {} };
  let dirty = false;

  // Migrate legacy .data/web-share-store.json smoothly if present and main store not yet created
  const legacyPath = path.resolve(storeDir, 'web-share-store.json');
  const sourceToRead = fs.existsSync(storePath) ? storePath : fs.existsSync(legacyPath) ? legacyPath : null;

  if (sourceToRead) {
    try {
      const raw = fs.readFileSync(sourceToRead, 'utf8');
      const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
      store = {
        version: 2,
        links: parsed.links && typeof parsed.links === 'object' ? parsed.links : {},
        sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
        licenses: parsed.licenses && typeof parsed.licenses === 'object' ? parsed.licenses : {},
      };
      if (sourceToRead === legacyPath) {
        dirty = true;
      }
    } catch {
      store = { version: 2, links: {}, sessions: {}, licenses: {} };
    }
  }

  for (const [id, link] of Object.entries(store.links)) {
    const expMs = Date.parse(link.expiresAt);
    if (link.status === 'active' && Number.isFinite(expMs) && nowMs >= expMs) {
      link.status = 'expired';
      dirty = true;
    }
    const createdMs = Date.parse(link.createdAt);
    if (Number.isFinite(createdMs) && nowMs - createdMs > SEVEN_DAYS_MS) {
      delete store.links[id];
      dirty = true;
    }
  }

  for (const [id, sess] of Object.entries(store.sessions)) {
    const createdMs = Date.parse(sess.createdAt);
    if (Number.isFinite(createdMs) && nowMs - createdMs > SEVEN_DAYS_MS) {
      delete store.sessions[id];
      dirty = true;
    }
  }

  for (const license of Object.values(store.licenses)) {
    if (license.status === 'active' && license.expiresAt) {
      const expMs = Date.parse(license.expiresAt);
      if (Number.isFinite(expMs) && nowMs >= expMs) {
        license.status = 'expired';
        dirty = true;
      }
    }
  }

  return { store, dirty };
}

function writeLocalStoreAtomic(store: LocalStoreData): void {
  const storePath = resolveStoreFilePath();
  const storeDir = path.dirname(storePath);
  if (!fs.existsSync(storeDir)) {
    fs.mkdirSync(storeDir, { recursive: true });
  }
  const tmpPath = `${storePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, storePath);
}

// ============================================================================
// 2. Standalone Google Cloud Firestore Driver (Cloud Run Production)
// ============================================================================

let firestoreClient: Firestore | null = null;

function getFirestoreClient(): Firestore {
  if (firestoreClient) return firestoreClient;
  const projectId = process.env.FIRESTORE_PROJECT_ID?.trim() || process.env.GOOGLE_CLOUD_PROJECT?.trim() || undefined;
  const databaseId = process.env.FIRESTORE_DATABASE_ID?.trim() || undefined;
  firestoreClient = new Firestore({
    ...(projectId ? { projectId } : {}),
    ...(databaseId ? { databaseId } : {}),
    preferRest: true,
  });
  return firestoreClient;
}

const COL_LINKS = 'baraem_share_links';
const COL_LINK_TOKENS = 'baraem_share_link_tokens';
const COL_SESSIONS = 'baraem_web_sessions';
const COL_LICENSES = 'baraem_license_keys';

// ============================================================================
// Unified Storage Operations
// ============================================================================

export async function findLatestActiveLinkForCreator(creatorHash: string): Promise<ShareLinkRecord | null> {
  const nowMs = Date.now();
  if (getActiveStorageDriver() === 'firestore') {
    const db = getFirestoreClient();
    // Single-field query avoids requiring a manual Firestore composite index
    const snap = await db.collection(COL_LINKS).where('creatorHash', '==', creatorHash).get();

    const active: ShareLinkRecord[] = [];
    for (const doc of snap.docs) {
      const data = doc.data() as ShareLinkRecord;
      if (data.status !== 'active') continue;
      const expMs = Date.parse(data.expiresAt);
      if (Number.isFinite(expMs) && nowMs >= expMs) {
        await doc.ref.update({ status: 'expired' }).catch(() => {});
      } else {
        active.push(data);
      }
    }
    active.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return active[0] || null;
  }

  return withFileLock(() => {
    const { store, dirty } = readLocalStore(nowMs);
    if (dirty) writeLocalStoreAtomic(store);
    const active = Object.values(store.links)
      .filter((l) => l.creatorHash === creatorHash && l.status === 'active')
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return active[0] || null;
  });
}

export async function createShareLinkRecord(params: {
  record: ShareLinkRecord;
  revokePrevious: boolean;
}): Promise<void> {
  const { record, revokePrevious } = params;
  const nowIso = record.createdAt;

  if (getActiveStorageDriver() === 'firestore') {
    const db = getFirestoreClient();
    await db.runTransaction(async (tx) => {
      if (revokePrevious) {
        // Single-field query avoids requiring a manual Firestore composite index
        const prevQuery = db.collection(COL_LINKS).where('creatorHash', '==', record.creatorHash);
        const prevSnap = await tx.get(prevQuery);
        for (const doc of prevSnap.docs) {
          const existing = doc.data() as ShareLinkRecord;
          if (existing.status === 'active') {
            tx.update(doc.ref, { status: 'revoked', revokedAt: nowIso });
          }
        }
      }
      tx.set(db.collection(COL_LINKS).doc(record.id), record);
      tx.set(db.collection(COL_LINK_TOKENS).doc(record.tokenHash), {
        linkId: record.id,
        createdAt: record.createdAt,
      });
    });
    return;
  }

  await withFileLock(() => {
    const { store } = readLocalStore(Date.now());
    if (revokePrevious) {
      for (const link of Object.values(store.links)) {
        if (link.creatorHash === record.creatorHash && link.status === 'active') {
          link.status = 'revoked';
          link.revokedAt = nowIso;
        }
      }
    }
    store.links[record.id] = record;
    writeLocalStoreAtomic(store);
  });
}

export type ConsumeLinkOutcome =
  | {
      valid: false;
      httpStatus: 404 | 410;
      status: 'invalid' | 'revoked' | 'used' | 'expired';
      message: string;
    }
  | {
      valid: true;
      httpStatus: 200;
      status: 'used';
      sessionId: string;
      expiresAt: string;
    };

export async function consumeShareLinkAtomic(params: {
  tokenHash: string;
  webSessionId: string;
  sessionHash: string;
  sessionTtlMs: number;
}): Promise<ConsumeLinkOutcome> {
  const { tokenHash, webSessionId, sessionHash, sessionTtlMs } = params;
  const nowMs = Date.now();

  if (getActiveStorageDriver() === 'firestore') {
    const db = getFirestoreClient();
    return db.runTransaction(async (tx) => {
      const tokenRef = db.collection(COL_LINK_TOKENS).doc(tokenHash);
      const tokenSnap = await tx.get(tokenRef);
      if (!tokenSnap.exists) {
        return {
          valid: false as const,
          httpStatus: 404 as const,
          status: 'invalid' as const,
          message: 'الرابط غير صالح.',
        };
      }

      const linkId = String(tokenSnap.data()?.linkId || '');
      const linkRef = db.collection(COL_LINKS).doc(linkId);
      const linkSnap = await tx.get(linkRef);
      if (!linkSnap.exists) {
        return {
          valid: false as const,
          httpStatus: 404 as const,
          status: 'invalid' as const,
          message: 'الرابط غير صالح.',
        };
      }

      const link = linkSnap.data() as ShareLinkRecord;
      if (link.status === 'revoked') {
        return {
          valid: false as const,
          httpStatus: 410 as const,
          status: 'revoked' as const,
          message: 'الرابط ملغى.',
        };
      }
      if (link.status === 'used') {
        return {
          valid: false as const,
          httpStatus: 410 as const,
          status: 'used' as const,
          message: 'تم استعمال هذا الرابط مسبقاً.',
        };
      }

      const linkExpMs = Date.parse(link.expiresAt);
      if (link.status === 'expired' || !Number.isFinite(linkExpMs) || nowMs >= linkExpMs) {
        tx.update(linkRef, { status: 'expired' });
        return {
          valid: false as const,
          httpStatus: 410 as const,
          status: 'expired' as const,
          message: 'انتهت صلاحية الرابط.',
        };
      }

      const nowIso = new Date(nowMs).toISOString();
      const sessionExpiresAt = new Date(nowMs + sessionTtlMs).toISOString();
      const sessionRecord: WebSessionRecord = {
        id: webSessionId,
        sessionHash,
        linkId: link.id,
        createdAt: nowIso,
        expiresAt: sessionExpiresAt,
        revoked: false,
      };

      tx.update(linkRef, {
        status: 'used',
        usedAt: nowIso,
        webSessionId,
      });
      tx.set(db.collection(COL_SESSIONS).doc(sessionHash), sessionRecord);

      return {
        valid: true as const,
        httpStatus: 200 as const,
        status: 'used' as const,
        sessionId: webSessionId,
        expiresAt: sessionExpiresAt,
      };
    });
  }

  return withFileLock(() => {
    const { store, dirty } = readLocalStore(nowMs);
    const matchedLink = Object.values(store.links).find((link) => {
      if (link.tokenHash.length !== tokenHash.length) return false;
      return crypto.timingSafeEqual(Buffer.from(link.tokenHash, 'hex'), Buffer.from(tokenHash, 'hex'));
    });

    if (!matchedLink) {
      if (dirty) writeLocalStoreAtomic(store);
      return {
        valid: false as const,
        httpStatus: 404 as const,
        status: 'invalid' as const,
        message: 'الرابط غير صالح.',
      };
    }

    if (matchedLink.status === 'revoked') {
      if (dirty) writeLocalStoreAtomic(store);
      return {
        valid: false as const,
        httpStatus: 410 as const,
        status: 'revoked' as const,
        message: 'الرابط ملغى.',
      };
    }

    if (matchedLink.status === 'used') {
      if (dirty) writeLocalStoreAtomic(store);
      return {
        valid: false as const,
        httpStatus: 410 as const,
        status: 'used' as const,
        message: 'تم استعمال هذا الرابط مسبقاً.',
      };
    }

    const linkExpMs = Date.parse(matchedLink.expiresAt);
    if (matchedLink.status === 'expired' || !Number.isFinite(linkExpMs) || nowMs >= linkExpMs) {
      matchedLink.status = 'expired';
      writeLocalStoreAtomic(store);
      return {
        valid: false as const,
        httpStatus: 410 as const,
        status: 'expired' as const,
        message: 'انتهت صلاحية الرابط.',
      };
    }

    const nowIso = new Date(nowMs).toISOString();
    const sessionExpiresAt = new Date(nowMs + sessionTtlMs).toISOString();
    matchedLink.status = 'used';
    matchedLink.usedAt = nowIso;
    matchedLink.webSessionId = webSessionId;

    store.sessions[webSessionId] = {
      id: webSessionId,
      sessionHash,
      linkId: matchedLink.id,
      createdAt: nowIso,
      expiresAt: sessionExpiresAt,
      revoked: false,
    };

    writeLocalStoreAtomic(store);

    return {
      valid: true as const,
      httpStatus: 200 as const,
      status: 'used' as const,
      sessionId: webSessionId,
      expiresAt: sessionExpiresAt,
    };
  });
}

export async function getWebSessionByHash(sessionHash: string): Promise<WebSessionRecord | null> {
  if (getActiveStorageDriver() === 'firestore') {
    const db = getFirestoreClient();
    const snap = await db.collection(COL_SESSIONS).doc(sessionHash).get();
    if (!snap.exists) return null;
    return snap.data() as WebSessionRecord;
  }

  return withFileLock(() => {
    const { store, dirty } = readLocalStore(Date.now());
    if (dirty) writeLocalStoreAtomic(store);
    return Object.values(store.sessions).find((s) => s.sessionHash === sessionHash) || null;
  });
}

export async function getShareLinkById(linkId: string): Promise<ShareLinkRecord | null> {
  const nowMs = Date.now();
  if (getActiveStorageDriver() === 'firestore') {
    const db = getFirestoreClient();
    const ref = db.collection(COL_LINKS).doc(linkId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const link = snap.data() as ShareLinkRecord;
    const expMs = Date.parse(link.expiresAt);
    if (link.status === 'active' && Number.isFinite(expMs) && nowMs >= expMs) {
      link.status = 'expired';
      await ref.update({ status: 'expired' }).catch(() => {});
    }
    return link;
  }

  return withFileLock(() => {
    const { store, dirty } = readLocalStore(nowMs);
    if (dirty) writeLocalStoreAtomic(store);
    return store.links[linkId] || null;
  });
}

export async function revokeShareLinkById(
  linkId: string,
  creatorHash: string
): Promise<{ status: 'ok'; link: ShareLinkRecord } | { status: 'not_found' | 'forbidden' }> {
  const nowMs = Date.now();
  if (getActiveStorageDriver() === 'firestore') {
    const db = getFirestoreClient();
    return db.runTransaction(async (tx) => {
      const ref = db.collection(COL_LINKS).doc(linkId);
      const snap = await tx.get(ref);
      if (!snap.exists) return { status: 'not_found' as const };
      const link = snap.data() as ShareLinkRecord;
      if (link.creatorHash !== creatorHash) return { status: 'forbidden' as const };
      if (link.status === 'active') {
        const nowIso = new Date(nowMs).toISOString();
        link.status = 'revoked';
        link.revokedAt = nowIso;
        tx.update(ref, { status: 'revoked', revokedAt: nowIso });
      }
      return { status: 'ok' as const, link };
    });
  }

  return withFileLock(() => {
    const { store, dirty } = readLocalStore(nowMs);
    const link = store.links[linkId];
    if (!link) {
      if (dirty) writeLocalStoreAtomic(store);
      return { status: 'not_found' as const };
    }
    if (link.creatorHash !== creatorHash) {
      if (dirty) writeLocalStoreAtomic(store);
      return { status: 'forbidden' as const };
    }
    if (link.status === 'active') {
      link.status = 'revoked';
      link.revokedAt = new Date(nowMs).toISOString();
      writeLocalStoreAtomic(store);
    } else if (dirty) {
      writeLocalStoreAtomic(store);
    }
    return { status: 'ok' as const, link };
  });
}

// ============================================================================
// Independent License Keys Storage Operations (Zero AI Studio URL Dependency)
// ============================================================================

export async function createLicenseKeyRecord(record: LicenseKeyRecord): Promise<void> {
  if (getActiveStorageDriver() === 'firestore') {
    const db = getFirestoreClient();
    await db.collection(COL_LICENSES).doc(record.keyHash).set(record);
    return;
  }

  await withFileLock(() => {
    const { store } = readLocalStore(Date.now());
    store.licenses[record.keyHash] = record;
    writeLocalStoreAtomic(store);
  });
}

export async function listLicenseKeyRecords(): Promise<LicenseKeyRecord[]> {
  const nowMs = Date.now();
  if (getActiveStorageDriver() === 'firestore') {
    const db = getFirestoreClient();
    const snap = await db.collection(COL_LICENSES).get();
    const list: LicenseKeyRecord[] = [];
    for (const doc of snap.docs) {
      const lic = doc.data() as LicenseKeyRecord;
      if (lic.status === 'active' && lic.expiresAt && nowMs >= Date.parse(lic.expiresAt)) {
        lic.status = 'expired';
        await doc.ref.update({ status: 'expired' }).catch(() => {});
      }
      list.push(lic);
    }
    return list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  return withFileLock(() => {
    const { store, dirty } = readLocalStore(nowMs);
    if (dirty) writeLocalStoreAtomic(store);
    return Object.values(store.licenses).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  });
}

export async function revokeLicenseKeyById(licenseId: string): Promise<LicenseKeyRecord | null> {
  const nowIso = new Date().toISOString();
  if (getActiveStorageDriver() === 'firestore') {
    const db = getFirestoreClient();
    const snap = await db.collection(COL_LICENSES).where('id', '==', licenseId).limit(1).get();
    if (snap.empty) return null;
    const doc = snap.docs[0];
    const lic = doc.data() as LicenseKeyRecord;
    lic.status = 'revoked';
    lic.revokedAt = nowIso;
    await doc.ref.update({ status: 'revoked', revokedAt: nowIso });
    return lic;
  }

  return withFileLock(() => {
    const { store, dirty } = readLocalStore(Date.now());
    const found = Object.values(store.licenses).find((l) => l.id === licenseId);
    if (!found) {
      if (dirty) writeLocalStoreAtomic(store);
      return null;
    }
    found.status = 'revoked';
    found.revokedAt = nowIso;
    writeLocalStoreAtomic(store);
    return found;
  });
}

export async function getLicenseKeyByHash(keyHash: string): Promise<LicenseKeyRecord | null> {
  const nowMs = Date.now();
  if (getActiveStorageDriver() === 'firestore') {
    const db = getFirestoreClient();
    const doc = await db.collection(COL_LICENSES).doc(keyHash).get();
    if (!doc.exists) return null;
    const lic = doc.data() as LicenseKeyRecord;
    if (lic.status === 'active' && lic.expiresAt && nowMs >= Date.parse(lic.expiresAt)) {
      lic.status = 'expired';
      await doc.ref.update({ status: 'expired' }).catch(() => {});
    }
    return lic;
  }

  return withFileLock(() => {
    const { store, dirty } = readLocalStore(nowMs);
    if (dirty) writeLocalStoreAtomic(store);
    return store.licenses[keyHash] || null;
  });
}

export type VerifyLicenseOutcome =
  | { valid: false; status: 'invalid' | 'revoked' | 'expired' | 'limit_reached' | 'domain_mismatch'; message: string }
  | { valid: true; license: LicenseKeyRecord };

export async function verifyAndActivateLicenseAtomic(params: {
  keyHash: string;
  deviceId: string;
  requestHost: string;
}): Promise<VerifyLicenseOutcome> {
  const { keyHash, deviceId, requestHost } = params;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const validateAndMutate = (lic: LicenseKeyRecord | null | undefined): { outcome: VerifyLicenseOutcome; updated?: LicenseKeyRecord } => {
    if (!lic) {
      return {
        outcome: { valid: false, status: 'invalid', message: 'مفتاح الترخيص غير صالح.' },
      };
    }
    if (lic.status === 'revoked') {
      return {
        outcome: { valid: false, status: 'revoked', message: 'تم إلغاء مفتاح الترخيص هذا.' },
      };
    }
    if (lic.status === 'expired' || (lic.expiresAt && Number.isFinite(Date.parse(lic.expiresAt)) && nowMs >= Date.parse(lic.expiresAt))) {
      lic.status = 'expired';
      return {
        outcome: { valid: false, status: 'expired', message: 'انتهت صلاحية مفتاح الترخيص.' },
        updated: lic,
      };
    }

    // Domain binding is disabled by default (allowAnyDomain: true) and NEVER bound to AI Studio preview URLs
    if (!lic.allowAnyDomain && lic.allowedDomain) {
      const normalizedAllowed = lic.allowedDomain.trim().toLowerCase().replace(/:\d+$/, '');
      const normalizedHost = requestHost.trim().toLowerCase().replace(/:\d+$/, '');
      if (normalizedAllowed && normalizedHost && normalizedAllowed !== normalizedHost) {
        return {
          outcome: {
            valid: false,
            status: 'domain_mismatch',
            message: `هذا الترخيص مخصص للنطاق (${lic.allowedDomain}) فقط.`,
          },
        };
      }
    }

    const devices = Array.isArray(lic.activatedDevices) ? lic.activatedDevices : [];
    const alreadyActivated = devices.includes(deviceId);
    if (!alreadyActivated && lic.maxActivations > 0 && devices.length >= lic.maxActivations) {
      return {
        outcome: {
          valid: false,
          status: 'limit_reached',
          message: 'تم بلوغ الحد الأقصى للأجهزة المفعّلة بهذا المفتاح.',
        },
      };
    }

    if (!alreadyActivated) {
      devices.push(deviceId);
    }
    lic.activatedDevices = devices;
    lic.lastActivatedAt = nowIso;

    return {
      outcome: { valid: true, license: lic },
      updated: lic,
    };
  };

  if (getActiveStorageDriver() === 'firestore') {
    const db = getFirestoreClient();
    return db.runTransaction(async (tx) => {
      const ref = db.collection(COL_LICENSES).doc(keyHash);
      const snap = await tx.get(ref);
      const lic = snap.exists ? (snap.data() as LicenseKeyRecord) : null;
      const res = validateAndMutate(lic);
      if (res.updated) {
        tx.set(ref, res.updated);
      }
      return res.outcome;
    });
  }

  return withFileLock(() => {
    const { store, dirty } = readLocalStore(nowMs);
    const lic = store.licenses[keyHash];
    const res = validateAndMutate(lic);
    if (res.updated) {
      store.licenses[keyHash] = res.updated;
      writeLocalStoreAtomic(store);
    } else if (dirty) {
      writeLocalStoreAtomic(store);
    }
    return res.outcome;
  });
}

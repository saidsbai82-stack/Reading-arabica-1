// Netlify Function: one-time web links tied to a Google account (Firebase ID token).
// Storage: Netlify Blobs. No server secrets are required.
import { getStore } from "@netlify/blobs";
import { createRemoteJWKSet, jwtVerify } from "jose";

export const config = { path: "/api/*" };

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "gen-lang-client-0344612780";
const JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);

const LINK_TTL_MS = 10 * 60 * 1000; // link usable for 10 minutes, once
const SESSION_TTL_MS = 60 * 60 * 1000; // web session lasts 60 minutes
const COOKIE_MAX_AGE_SEC = 24 * 60 * 60; // cookie lives 24h so expired sessions are detected cleanly
const SESSION_COOKIE = "baraem_web_session";

const store = () => getStore({ name: "webshare", consistency: "strong" });

const json = (body, status = 200, extraHeaders = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

const randomToken = (bytes = 32) => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString("base64url");
const isValidToken = (t) => typeof t === "string" && /^[A-Za-z0-9_-]{20,128}$/.test(t.trim());
const isUuid = (s) =>
  typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s.trim());

function readCookie(req, name) {
  const header = req.headers.get("cookie") || "";
  for (const pair of header.split(";")) {
    const i = pair.indexOf("=");
    if (i <= 0) continue;
    if (pair.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(pair.slice(i + 1).trim());
      } catch {
        return pair.slice(i + 1).trim();
      }
    }
  }
  return "";
}

async function authenticate(req) {
  const header = req.headers.get("authorization") || "";
  if (!header.startsWith("Bearer ")) return null;
  try {
    const { payload } = await jwtVerify(header.slice(7).trim(), JWKS, {
      issuer: `https://securetoken.google.com/${PROJECT_ID}`,
      audience: PROJECT_ID,
    });
    if (!payload.sub || typeof payload.email !== "string" || payload.email_verified !== true) return null;
    return { uid: payload.sub, email: payload.email.trim().toLowerCase() };
  } catch {
    return null;
  }
}

function effectiveStatus(link) {
  if (link.status === "active" && Date.now() >= Date.parse(link.expiresAt)) return "expired";
  return link.status;
}

function summary(link) {
  return {
    id: link.id,
    status: effectiveStatus(link),
    createdAt: link.createdAt,
    expiresAt: link.expiresAt,
    usedAt: link.usedAt,
    revokedAt: link.revokedAt,
  };
}

async function readBody(req) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

export default async (req) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  const s = store();

  try {
    // 1) Current session: temporary web guest session, or the installed app
    if (req.method === "GET" && path === "/api/web-share/session") {
      const raw = readCookie(req, SESSION_COOKIE);
      if (raw && raw.length >= 20) {
        const session = await s.get(`session:${await sha256Hex(raw)}`, { type: "json" });
        const expired = {
          mode: "guest",
          active: false,
          expired: true,
          message: "انتهت جلسة الويب، يرجى إنشاء رابط جديد من التطبيق",
        };
        if (!session || session.revoked) return json(expired);
        const expMs = Date.parse(session.expiresAt);
        if (!Number.isFinite(expMs) || Date.now() >= expMs) return json({ ...expired, expiresAt: session.expiresAt });
        return json({
          mode: "guest",
          active: true,
          expired: false,
          sessionId: session.id,
          expiresAt: session.expiresAt,
          remainingSeconds: Math.max(0, Math.floor((expMs - Date.now()) / 1000)),
        });
      }
      return json({ mode: "app", active: true, activeLink: null });
    }

    // 2) Create a link bound to the signed-in Google account
    if (req.method === "POST" && path === "/api/web-share/create") {
      const user = await authenticate(req);
      if (!user) return json({ error: "يلزم تسجيل الدخول بحساب جوجل.", errorCode: "signin_required" }, 401);
      if (readCookie(req, SESSION_COOKIE)) {
        return json({ error: "لا يمكن إنشاء رابط جديد من داخل جلسة الويب المؤقتة.", errorCode: "guest_forbidden" }, 403);
      }

      const body = await readBody(req);
      if (body.revokePrevious !== false) {
        const prev = await s.get(`creator:${user.uid}`, { type: "json" });
        if (prev?.linkId) {
          const old = await s.get(`link:${prev.linkId}`, { type: "json" });
          if (old && old.status === "active") {
            old.status = "revoked";
            old.revokedAt = new Date().toISOString();
            await s.setJSON(`link:${old.id}`, old);
          }
        }
      }

      const now = Date.now();
      const rawToken = randomToken(32);
      const link = {
        id: crypto.randomUUID(),
        tokenHash: await sha256Hex(rawToken),
        uid: user.uid,
        email: user.email,
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + LINK_TTL_MS).toISOString(),
        status: "active",
        usedAt: null,
        revokedAt: null,
        webSessionId: null,
      };
      await s.setJSON(`link:${link.id}`, link);
      await s.setJSON(`token:${link.tokenHash}`, { linkId: link.id });
      await s.setJSON(`creator:${user.uid}`, { linkId: link.id });

      const base = (process.env.PUBLIC_APP_URL || "").trim().replace(/\/+$/, "") || url.origin;
      const sharePath = `/?access=${encodeURIComponent(rawToken)}`;
      return json(
        {
          link: summary(link),
          token: rawToken,
          sharePath,
          shareUrl: `${base}${sharePath}`,
          ttlSeconds: Math.floor(LINK_TTL_MS / 1000),
          email: user.email,
        },
        201
      );
    }

    // 3) Consume: only the same Google account may open it, once
    if (req.method === "POST" && path === "/api/web-share/consume") {
      const user = await authenticate(req);
      if (!user) {
        return json({ valid: false, status: "signin_required", message: "سجّل الدخول بحساب جوجل لفتح الرابط." }, 401);
      }
      const body = await readBody(req);
      if (!isValidToken(body.token)) return json({ valid: false, status: "invalid", message: "الرابط غير صالح." }, 400);

      const tokenHash = await sha256Hex(body.token.trim());
      const idx = await s.get(`token:${tokenHash}`, { type: "json" });
      const link = idx?.linkId ? await s.get(`link:${idx.linkId}`, { type: "json" }) : null;
      if (!link) return json({ valid: false, status: "invalid", message: "الرابط غير صالح." }, 404);

      const status = effectiveStatus(link);
      if (status === "revoked") return json({ valid: false, status: "revoked", message: "الرابط ملغى." }, 410);
      if (status === "used") return json({ valid: false, status: "used", message: "تم استعمال هذا الرابط مسبقاً." }, 410);
      if (status === "expired") return json({ valid: false, status: "expired", message: "انتهت صلاحية الرابط." }, 410);

      // A wrong account must NOT burn the link.
      if (link.email !== user.email) {
        return json(
          {
            valid: false,
            status: "wrong_account",
            message: "هذا الرابط مرتبط ببريد آخر. سجّل الدخول بالحساب الذي أُنشئ به الرابط.",
          },
          403
        );
      }

      const secret = randomToken(32);
      const sessionHash = await sha256Hex(secret);
      const now = Date.now();
      const session = {
        id: crypto.randomUUID(),
        sessionHash,
        linkId: link.id,
        uid: user.uid,
        email: user.email,
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
        revoked: false,
      };
      link.status = "used";
      link.usedAt = new Date(now).toISOString();
      link.webSessionId = session.id;
      await s.setJSON(`link:${link.id}`, link);
      await s.setJSON(`session:${sessionHash}`, session);

      return json(
        {
          valid: true,
          sessionId: session.id,
          expiresAt: session.expiresAt,
          remainingSeconds: Math.floor(SESSION_TTL_MS / 1000),
          message: "الرابط صالح، جارٍ فتح التطبيق...",
        },
        200,
        {
          "Set-Cookie": `${SESSION_COOKIE}=${encodeURIComponent(secret)}; Path=/; Max-Age=${COOKIE_MAX_AGE_SEC}; HttpOnly; Secure; SameSite=Lax`,
        }
      );
    }

    // 4) Revoke (owner of the link only)
    if (req.method === "POST" && path === "/api/web-share/revoke") {
      const user = await authenticate(req);
      if (!user) return json({ error: "يلزم تسجيل الدخول.", errorCode: "signin_required" }, 401);
      const body = await readBody(req);
      if (!isUuid(body.linkId)) return json({ error: "معرّف الرابط غير صالح." }, 400);
      const link = await s.get(`link:${body.linkId.trim()}`, { type: "json" });
      if (!link) return json({ error: "الرابط غير موجود." }, 404);
      if (link.uid !== user.uid) return json({ error: "غير مصرح بإلغاء هذا الرابط." }, 403);
      if (link.status === "active") {
        link.status = "revoked";
        link.revokedAt = new Date().toISOString();
        await s.setJSON(`link:${link.id}`, link);
      }
      return json({ link: summary(link), message: "الرابط ملغى." });
    }

    // 5) Status (owner of the link only)
    const m = path.match(/^\/api\/web-share\/status\/([0-9a-fA-F-]{36})$/);
    if (req.method === "GET" && m) {
      const user = await authenticate(req);
      if (!user) return json({ error: "غير مصرح." }, 401);
      const link = await s.get(`link:${m[1]}`, { type: "json" });
      if (!link) return json({ error: "الرابط غير موجود." }, 404);
      if (link.uid !== user.uid) return json({ error: "غير مصرح." }, 403);
      return json({ link: summary(link) });
    }

    return json({ error: "NOT_FOUND" }, 404);
  } catch (err) {
    console.error("API error:", err);
    return json({ error: "حدث خطأ في الخادم.", errorCode: "server_error" }, 500);
  }
};

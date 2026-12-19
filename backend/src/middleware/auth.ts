import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "../lib/env.js";
import { query } from "../db.js";

export type AdminRole = "BOSS" | "STAFF";

export interface AdminRequest extends Request {
  admin?: { id: string; email: string; role: AdminRole; sessionId: string; tokenVersion: number; mustChangePassword: boolean };
}

export async function requireAdmin(req: AdminRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: "Autenticação necessária." });

  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as {
      sub: string; email: string; role: AdminRole; sid: string; ver: number
    };
    if (!payload.sub || !payload.sid || !["BOSS", "STAFF"].includes(payload.role)) {
      return res.status(401).json({ message: "Sessão inválida ou expirada." });
    }

    const result = await query(`
      SELECT a.id,a.email,a.role,a."tokenVersion",a."mustChangePassword",s.id AS "sessionId"
      FROM admins a
      JOIN admin_sessions s ON s."adminId"=a.id
      WHERE a.id=$1 AND a.active=TRUE
        AND a."tokenVersion"=$2
        AND s.id=$3 AND s."tokenVersion"=$2
        AND s."revokedAt" IS NULL AND s."expiresAt">NOW()
      LIMIT 1
    `, [payload.sub, payload.ver, payload.sid]);

    const admin = result.rows[0];
    if (!admin) return res.status(401).json({ message: "Sessão encerrada ou conta desativada. Entre novamente." });

    req.admin = {
      id: admin.id,
      email: admin.email,
      role: admin.role,
      sessionId: admin.sessionId,
      tokenVersion: admin.tokenVersion,
      mustChangePassword: admin.mustChangePassword
    };
    if (admin.mustChangePassword && !["/me", "/me/password", "/logout"].includes(req.path)) {
      return res.status(403).json({ message: "Altere sua senha inicial antes de acessar o painel." });
    }
    // lastSeenAt é atualizado pelo heartbeat periódico do painel, não em toda
    // requisição autenticada. Isso evita uma escrita extra no PostgreSQL por API call.
    next();
  } catch (error: any) {
    if (error?.name === "JsonWebTokenError" || error?.name === "TokenExpiredError") {
      return res.status(401).json({ message: "Sessão inválida ou expirada." });
    }
    next(error);
  }
}

export function requireBoss(req: AdminRequest, res: Response, next: NextFunction) {
  if (req.admin?.role !== "BOSS") {
    return res.status(403).json({ message: "Apenas o usuário-chefe pode acessar esta área." });
  }
  next();
}

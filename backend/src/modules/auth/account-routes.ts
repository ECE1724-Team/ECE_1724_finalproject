import { Router } from "express";
import type { Database } from "../../db/transaction.js";
import { getAuthContext } from "../../http/authorization.js";

export function createAccountRouter(database: Database): Router {
  const router = Router();
  router.get("/password-status", async (_req, res) => {
    const { userId } = getAuthContext(res);
    const result = await database.query<{ hasPassword: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM public.auth_account
        WHERE "userId" = $1 AND "providerId" = 'credential' AND password IS NOT NULL AND password <> '') AS "hasPassword"`,
      [userId],
    );
    res.set("Cache-Control", "no-store").json({ hasPassword: result.rows[0]!.hasPassword });
  });
  return router;
}

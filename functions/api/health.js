import { runAccountLifecycleMaintenance } from "./auth.js";

export async function onRequestGet(context) {
  if (context.waitUntil) {
    context.waitUntil(runAccountLifecycleMaintenance(context.env));
  }
  let dbOk = false;
  try {
    if (context.env.DB) {
      await context.env.DB.prepare("SELECT 1").first();
      dbOk = true;
    }
  } catch {
    dbOk = false;
  }

  return Response.json({
    ok: true,
    service: "notepad",
    db: dbOk,
    timestamp: new Date().toISOString(),
  });
}

const apiBase = (import.meta.env.VITE_LIFESPLIT_API_URL || "").replace(/\/$/, "");
let pendingSync = null;

export async function syncWorld(snapshot) {
  if (!apiBase) return { status: "local-only", message: "Browser storage only" };
  if (pendingSync) return pendingSync;
  pendingSync = (async () => {
    try {
      const response = await fetch(`${apiBase}/api/world`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(snapshot),
        signal: AbortSignal.timeout(5000)
      });
      if (!response.ok) return { status: "unavailable", message: `API rejected save (${response.status})` };
      const health = await fetch(`${apiBase}/api/health`, { signal: AbortSignal.timeout(3000) }).then(result => result.ok ? result.json() : null).catch(() => null);
      return { status: health?.database === "connected" ? "postgresql" : "api-memory", message: health?.database === "connected" ? "PostgreSQL synced" : "API memory synced" };
    } catch {
      return { status: "unavailable", message: "API offline; browser save is current" };
    } finally { pendingSync = null; }
  })();
  return pendingSync;
}

export async function learnFromInternet(creatureId, topic) {
  if (!apiBase) throw new Error("Internet learning needs the local LifeSplit API. Start it with npm run server.");
  const response = await fetch(`${apiBase}/api/creatures/${encodeURIComponent(creatureId)}/learn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ topic }),
    signal: AbortSignal.timeout(12000)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Learning request failed (${response.status}).`);
  return result;
}

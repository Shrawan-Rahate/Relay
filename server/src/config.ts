export function validateProduction(env: NodeJS.ProcessEnv) {
  if (env.NODE_ENV !== "production") return;
  if (env.RELAY_AUTH_MODE !== "supabase") throw Error("Production requires RELAY_AUTH_MODE=supabase");
  for (const name of ["CLIENT_ORIGIN","SUPABASE_URL"]) {
    const value = env[name];
    if (!value || !URL.canParse(value) || new URL(value).protocol !== "https:" || new URL(value).origin !== value)
      throw Error(name+" must be an exact HTTPS origin");
  }
  const key = env.SUPABASE_PUBLISHABLE_KEY ?? "";
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
    let anon = false;
    try {
      const parts = key.split(".");
      anon = parts.length === 3 && JSON.parse(Buffer.from(parts[1]!, "base64url").toString()).role === "anon";
    } catch { /* Reject all other credentials without logging them. */ }
    if (!anon) throw Error("Production requires a public Supabase key");
  }
}

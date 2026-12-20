export const { host, publishableKey } = await (await fetch("/config")).json();
export type Profile = {
  mfa: boolean;
  phone: string;
  provider: string;
  method: string;
};
async function request(path: string, options: RequestInit) {
  const r = await fetch(path, options);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(data.code ?? "SESSION_ERROR");
  return data;
}
function clerk(path: string, form: Record<string, string> = {}) {
  const url = new URL("https://" + host + "/v1/" + path);
  if (path !== "dev_browser")
    url.searchParams.set("__dev_session", sessionStorage.dev);
  return request(url.href, {
    method: "POST",
    credentials: "include",
    body: new URLSearchParams(form),
  });
}
async function headers() {
  const { jwt } = await clerk(
    "client/sessions/" + encodeURIComponent(sessionStorage.sid) + "/tokens",
  );
  if (!jwt) throw Error("SESSION_ERROR");
  return { Authorization: "Bearer " + jwt };
}
export async function profile(): Promise<Profile> {
  return request("/api/me", { headers: await headers() });
}
export async function testAccess() {
  return request("/api/protected", { headers: await headers() });
}
export function clear() {
  delete sessionStorage.sid;
  delete sessionStorage.dev;
}
export async function logout() {
  try {
    await request("/logout", { method: "POST", headers: await headers() });
  } catch {
    await clerk(
      "client/sessions/" + encodeURIComponent(sessionStorage.sid) + "/remove",
    );
  } finally {
    clear();
  }
}
export async function finish() {
  sessionStorage.dev = (await clerk("dev_browser")).token;
  const { ticket } = await request("/api/magical-auth/ticket", {
    method: "POST",
  });
  const { response } = await clerk("client/sign_ins", {
    strategy: "ticket",
    ticket,
  });
  if (response?.status !== "complete" || !response.created_session_id)
    throw Error("INCOMPLETE");
  sessionStorage.sid = response.created_session_id;
  try {
    await request("/confirm", { method: "POST", headers: await headers() });
  } catch (e) {
    await logout();
    throw e;
  }
}

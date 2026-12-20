import {
  ClerkProvider,
  SignIn,
  SignUp,
  useAuth,
  useClerk,
  useUser,
} from "@clerk/react";
import { useEffect, useState } from "react";
import { Login, Dashboard } from "./main";
import { publishableKey } from "./session";
const checkpoint = "/email/checkpoint";
function EmailFlow() {
  const { isLoaded, isSignedIn, getToken, sessionId } = useAuth();
  const clerk = useClerk();
  const { user } = useUser();
  const [needsLogin, setNeedsLogin] = useState(false);
  const [masked, setMasked] = useState("");
  const [state, setState] = useState("loading");
  async function api(path: string, method = "GET") {
    const token = await getToken();
    if (!token) throw Error("SESSION_ERROR");
    const r = await fetch("/api/" + path, {
      method,
      headers: { Authorization: "Bearer " + token },
    });
    const data = await r.json().catch(() => ({}));
    if (data.code === "PASSWORD_REQUIRED") setNeedsLogin(true);
    if (!r.ok) throw Error(data.code || "SESSION_ERROR");
    return data;
  }
  useEffect(() => {
    if (!isSignedIn) return;
    setState("loading");
    let current = true;
    api("enroll/status")
      .then((d) => {
        if (current) {
          setMasked(d.masked);
          setState(d.state);
        }
      })
      .catch((error) => {
        if (current)
          setState(
            error.message === "BINDING_UNAVAILABLE" ? "blocked" : "error",
          );
      });
    return () => {
      current = false;
    };
  }, [sessionId, isSignedIn]);
  if (!isLoaded) return <p>Opening Clerk…</p>;
  if (!isSignedIn)
    return (
      <div className="clerkForm">
        {location.pathname === "/email/signup" ? (
          <SignUp
            routing="hash"
            signInUrl="/email"
            forceRedirectUrl={checkpoint}
          />
        ) : (
          <SignIn
            routing="hash"
            signUpUrl="/email/signup"
            forceRedirectUrl={checkpoint}
          />
        )}
        <a className="emailLink" href="/">
          Back to phone sign-in
        </a>
      </div>
    );
  const exit = async () => {
    await clerk.signOut({ redirectUrl: "/" });
  };
  if (needsLogin)
    return (
      <>
        <h1>Sign in again</h1>
        <p>Sign in with email and password to verify your phone.</p>
        <button onClick={exit}>Sign out</button>
      </>
    );
  if (state === "new" && user && !user.passwordEnabled)
    return (
      <>
        <h1>Set a password</h1>
        <p>
          Open Security in Clerk and add a password. Then sign out and sign in
          with your email and password to enroll your phone.
        </p>
        <button onClick={() => clerk.openUserProfile()}>
          Open Clerk settings
        </button>
        <button className="link" onClick={exit}>
          Sign out
        </button>
      </>
    );
  if (state === "active")
    return (
      <Dashboard
        email={{ load: () => api("me"), test: () => api("protected"), exit }}
      />
    );
  const challenge = state === "enrolled";
  const path = challenge ? "mfa" : "enroll";
  return (
    <>
      {state === "new" || challenge ? (
        <Login
          enrollment={{
            masked: challenge ? masked : undefined,
            start: () => api(path + "/start", "POST"),
            finish: async () => {
              await api(path + "/finish", "POST");
              setState("active");
            },
          }}
        />
      ) : state === "loading" ? (
        <p>Checking enrollment…</p>
      ) : (
        <p>
          {state === "blocked"
            ? "This account isn't eligible for phone enrollment. Use your existing sign-in method."
            : "We couldn't check enrollment. Refresh the page or sign in again."}
        </p>
      )}
      <button className="link" onClick={exit}>
        Sign out
      </button>
    </>
  );
}
export default function Email() {
  return (
    <ClerkProvider
      publishableKey={publishableKey}
      signInUrl="/email"
      signUpUrl="/email/signup"
      signInForceRedirectUrl={checkpoint}
      signUpForceRedirectUrl={checkpoint}
    >
      <EmailFlow />
    </ClerkProvider>
  );
}

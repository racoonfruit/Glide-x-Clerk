import { lazy, Suspense } from "react";
const Email = lazy(() => import("./email"));
import { useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { PhoneAuthClient, USE_CASE } from "@glideidentity/glide-fe-sdk-web";
import {
  ArrowRight,
  ShieldCheck,
  Signal,
  ChevronDown,
  FlaskConical,
  LogOut,
  Check,
  LoaderCircle,
  Smartphone,
  RotateCcw,
} from "lucide-react";
import {
  profile,
  finish,
  clear,
  testAccess,
  logout,
  type Profile,
} from "./session";
import "@fontsource-variable/manrope";
import "./style.css";
const client = new PhoneAuthClient({ timeout: 65000 });
const enrollmentClient = new PhoneAuthClient({
  timeout: 65000,
  endpoints: { prepare: "/api/enroll/prepare" },
});
const cases = [
  ["00", "Successful verification"],
  ["10", "Verification declined"],
  ["20", "High SIM swap risk"],
  ["44", "Unsupported carrier"],
  ["50", "Carrier unavailable"],
];
const messages: Record<string, string> = {
  PASSWORD_REQUIRED:
    "Sign out and sign back in with your password before enrolling.",
  CARRIER_NOT_ELIGIBLE:
    "This carrier doesn’t support verification. Choose a different test number.",
  CARRIER_TEMPORARILY_UNAVAILABLE:
    "The carrier is unavailable. Try again later.",
  BINDING_UNAVAILABLE: "Use your existing sign-in method for this account.",
  CANCELLED: "Verification canceled. You can start again.",
  TIMEOUT: "Verification timed out. Start a new attempt.",
  DECLINED: "We couldn’t verify this phone. Try a different test number.",
  INCOMPLETE: "Clerk requires an additional step for this account.",
};
function pretty(v: string) {
  const n = v.replace(/\D/g, "").replace(/^1/, "").slice(0, 10);
  return n.length < 4
    ? n
    : "(" +
        n.slice(0, 3) +
        ") " +
        n.slice(3, 6) +
        (n.length > 6 ? "-" + n.slice(6) : "");
}
export function Login({
  enrollment,
}: {
  enrollment?: {
    masked?: string;
    start: () => Promise<void>;
    finish: () => Promise<void>;
  };
}) {
  const masked = enrollment?.masked;
  const scenarios = enrollment
    ? [["01", "Successful verification"], ...cases.slice(1)]
    : cases;
  const sdk = enrollment ? enrollmentClient : client;
  const [value, setValue] = useState(
    enrollment ? "(212) 555-0101" : "(212) 555-0100",
  );
  const [error, setError] = useState("");
  const [stage, setStage] = useState("entry");
  const prepared = useRef<Awaited<ReturnType<typeof client.prepare>>>();
  const attempt = useRef(0);
  const cancelPrompt = useRef<() => void>();
  const phone = "+1" + value.replace(/\D/g, "");
  const scenario = scenarios.find(
    ([suffix]) => phone === "+121255501" + suffix,
  );
  const busy = !["entry", "ready"].includes(stage);
  function reset() {
    attempt.current++;
    cancelPrompt.current?.();
    prepared.current = undefined;
    setStage("reset");
    fetch("/api/magical-auth/cancel", { method: "POST" })
      .catch(() => {})
      .finally(() => setStage("entry"));
  }
  async function submit() {
    if (busy) return;
    if (!scenario) return setError("Choose a sandbox test number below.");
    const id = ++attempt.current;
    setError("");
    try {
      if (!prepared.current) {
        setStage("prepare");
        await enrollment?.start();
        const p = await sdk.prepare({
          phone_number: phone,
          use_case: USE_CASE.VERIFY_PHONE_NUMBER,
        });
        if (id !== attempt.current) return;
        prepared.current = p;
        setStage("ready");
        return;
      }
      setStage("verify");
      const invocation = await sdk.invokeSecurePrompt(prepared.current);
      cancelPrompt.current = () => invocation.cancel?.();
      const credential = await invocation.credential;
      if (id !== attempt.current) return;
      const result = await sdk.verifyPhoneNumber(
        credential,
        invocation.session,
      );
      if (id !== attempt.current) return;
      if (!("verified" in result) || !result.verified) throw Error("DECLINED");
      setStage("sign");
      if (enrollment) {
        await enrollment.finish();
        return;
      }
      await finish();
      location.replace("/dashboard");
    } catch (e) {
      if (id !== attempt.current) return;
      const err = e as { code?: string; message?: string };
      setError(
        (enrollment && err.message === "BINDING_UNAVAILABLE"
          ? "This number is unavailable for enrollment."
          : messages[err.code ?? err.message ?? ""]) ??
          "Sign-in didn’t finish. Please try again.",
      );
      prepared.current = undefined;
      setStage("entry");
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="icon">
        <Smartphone />
      </div>
      <h1>
        {stage === "entry"
          ? enrollment
            ? masked
              ? "Verify it’s you"
              : "Enroll your phone"
            : "Welcome"
          : "Verify your phone"}
      </h1>
      <p>
        {stage === "entry"
          ? enrollment
            ? masked
              ? "Confirm your enrolled phone to finish signing in."
              : "Verify a sandbox number to add Magic Auth as your second factor."
            : "Sign in or create an account with your mobile number. No password or SMS code needed."
          : "Confirm your number through your carrier to finish signing in."}
      </p>
      {masked ? (
        <div className="field" id="challenge">
          <span>{masked}</span>Enrolled phone
        </div>
      ) : (
        <>
          {" "}
          <label htmlFor="phone">Phone number</label>
          <div className="field">
            <span>🇺🇸 &nbsp;+1</span>
            <input
              id="phone"
              type="tel"
              autoComplete="off"
              disabled={stage !== "entry"}
              value={value}
              placeholder="(212) 555-0100"
              onChange={(e) => {
                setError("");
                setValue(pretty(e.target.value));
              }}
            />
          </div>
        </>
      )}{" "}
      {error && <p role="alert">{error}</p>}
      <button id="action" disabled={busy}>
        {busy ? (
          <>
            <LoaderCircle className="spin" />
            {stage === "sign"
              ? "Signing in…"
              : stage === "verify"
                ? "Verifying…"
                : "Preparing…"}
          </>
        ) : (
          <>
            {stage === "ready" ? "Verify phone" : "Continue with Magic Auth"}
            <ArrowRight size={19} />
          </>
        )}
      </button>
      {["ready", "verify"].includes(stage) && (
        <button type="button" className="link" onClick={reset}>
          Cancel
        </button>
      )}
      {!masked && stage === "entry" && (
        <div className="scenario">
          <FlaskConical size={17} />
          <span>Test case</span>
          <select
            aria-label="Test case"
            value={scenario?.[0] ?? ""}
            onChange={(e) => {
              setError("");
              setValue(pretty("21255501" + e.target.value));
            }}
          >
            <option value="" disabled>
              Select number
            </option>
            {scenarios.map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </div>
      )}
      {!enrollment && stage === "entry" && (
        <a className="emailLink" href="/email">
          Sign in with email <ArrowRight size={16} />
        </a>
      )}
    </form>
  );
}
export function Dashboard({
  email,
}: {
  email?: {
    load: () => Promise<Profile>;
    test: () => Promise<void>;
    exit: () => Promise<void>;
  };
}) {
  const [user, setUser] = useState<Profile>();
  const [status, setStatus] = useState("");
  function expire() {
    if (email) {
      location.replace("/email/checkpoint");
      return;
    }
    clear();
    location.replace("/");
  }
  useEffect(() => {
    if (!email && !sessionStorage.sid) {
      expire();
      return;
    }
    const load = () =>
      (email ? email.load() : profile()).then(setUser).catch(expire);
    void load();
    const timer = setInterval(load, 45000);
    return () => clearInterval(timer);
  }, []);
  if (!user) return <p>Checking session…</p>;
  return (
    <section>
      <div className="icon">
        <ShieldCheck />
      </div>
      <h1>Welcome back</h1>
      <p id="status">Your phone is verified and your session is active.</p>
      <dl>
        {Object.entries({
          Phone: user.phone,
          Identity: user.provider,
          Primary: user.method,
          ...(user.mfa ? { "Second factor": "Glide Magic Auth ✓" } : {}),
        }).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <button
        onClick={async () => {
          setStatus("Checking…");
          try {
            await (email ? email.test() : testAccess());
            setStatus("Access granted");
          } catch {
            expire();
          }
        }}
      >
        {status === "Access granted" ? <Check /> : <RotateCcw size={18} />}
        {status || "Test protected API access"}
      </button>
      <button
        className="link"
        id="action"
        onClick={async () => {
          try {
            await (email ? email.exit() : logout());
          } finally {
            location.replace("/");
          }
        }}
      >
        <LogOut size={16} />
        Sign out
      </button>
    </section>
  );
}
function App() {
  return (
    <>
      <header>
        <strong>
          <Signal strokeWidth={3.4} />
          Glide <i>×</i> Clerk
        </strong>
        <small>
          <b /> Sandbox
        </small>
      </header>
      <main>
        <article>
          <div className="content">
            {location.pathname.startsWith("/email") ? (
              <Suspense fallback={<p>Opening Clerk…</p>}>
                <Email />
              </Suspense>
            ) : location.pathname === "/dashboard" ? (
              <Dashboard />
            ) : (
              <Login />
            )}
          </div>
          <aside>
            <div>
              <ShieldCheck size={19} />
              Carrier verification
            </div>
          </aside>
        </article>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

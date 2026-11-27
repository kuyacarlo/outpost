// /login — sign in, reset by code, first-boot admin, locked-out state.

import { useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Logo } from "@outpost/ui";
import { useAuth } from "../auth/AuthContext";
import { api } from "../api/client";
import { common } from "@outpost/fixtures";
import { auth as authFx } from "@outpost/fixtures";

type Mode = "signin" | "reset" | "setup";

export function LoginPage() {
  const { signIn, firstBoot } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>(firstBoot ? "setup" : "signin");
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const onSignIn = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const res = await signIn(String(fd.get("username") ?? ""), String(fd.get("password") ?? ""));
    setBusy(false);
    if (res.ok) {
      // AuthGate redirects /login → overview once user is set; navigate now.
      navigate({ to: res.redirect ?? "/overview" });
    } else {
      setError(res.error ?? "Sign-in failed.");
      setLocked(res.locked === true);
    }
  };

  const onReset = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    try {
      await api.post("/api/auth/reset", {
        code: String(fd.get("code") ?? ""),
        password: String(fd.get("password") ?? ""),
      });
      setNotice(authFx.passwordResetByCode.success.message);
      setMode("signin");
    } catch (err) {
      setError((err as Error).message || authFx.passwordResetByCode.failure.message);
    } finally {
      setBusy(false);
    }
  };

  const onSetup = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    try {
      await api.post("/api/auth/first-boot", {
        username: String(fd.get("username") ?? ""),
        password: String(fd.get("password") ?? ""),
        confirm: String(fd.get("confirm") ?? ""),
      });
      navigate({ to: "/welcome" });
    } catch (err) {
      setError((err as Error).message ?? "Could not create the admin account.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="centerPage">
      <div className="centerCard">
        <div className="centerBrand">
          <Logo size={28} wordmark={false} />
          <span style={{ fontWeight: 600, fontSize: "1.25rem", letterSpacing: "-0.03em" }}>
            Outpost
          </span>
          <span className="centerNode">{common.common.nodeName}</span>
        </div>

        {mode === "signin" ? (
          <form className="centerForm" onSubmit={onSignIn}>
            {notice ? (
              <p className="toast toastOk" role="status">
                {notice}
              </p>
            ) : null}
            {locked ? (
              <p className="errorBox" role="alert">
                {authFx.loginLockedOut.message}
              </p>
            ) : null}
            {error && !locked ? (
              <p className="errorBox" role="alert">
                {error}
              </p>
            ) : null}
            <h1 className="centerTitle">Sign in</h1>
            <div className="field">
              <label className="fieldLabel" htmlFor="l-user">
                Username
              </label>
              <input id="l-user" name="username" type="text" required className="input" autoComplete="username" />
            </div>
            <div className="field">
              <label className="fieldLabel" htmlFor="l-pw">
                Password
              </label>
              <input id="l-pw" name="password" type="password" required className="input" autoComplete="current-password" />
            </div>
            <button type="submit" className="centerSubmit" disabled={busy || locked}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
            <button
              type="button"
              className="linkButton"
              onClick={() => {
                setMode("reset");
                setError(null);
                setLocked(false);
              }}
            >
              Use a reset code
            </button>
          </form>
        ) : null}

        {mode === "reset" ? (
          <form className="centerForm" onSubmit={onReset}>
            {error ? (
              <p className="errorBox" role="alert">
                {error}
              </p>
            ) : null}
            <h1 className="centerTitle">Reset your password</h1>
            <p className="centerCopy">
              Ask an admin for a reset code. Codes work once and expire after 24 hours.
            </p>
            <div className="field">
              <label className="fieldLabel" htmlFor="r-code">
                Reset code
              </label>
              <input
                id="r-code"
                name="code"
                type="text"
                required
                className="input"
                placeholder={authFx.passwordResetByCode.code}
              />
            </div>
            <div className="field">
              <label className="fieldLabel" htmlFor="r-pw">
                New password
              </label>
              <input id="r-pw" name="password" type="password" required className="input" autoComplete="new-password" />
            </div>
            <button type="submit" className="centerSubmit" disabled={busy}>
              {busy ? "Setting…" : "Set new password"}
            </button>
            <button
              type="button"
              className="linkButton"
              onClick={() => {
                setMode("signin");
                setError(null);
              }}
            >
              Back to sign in
            </button>
          </form>
        ) : null}

        {mode === "setup" ? (
          <form className="centerForm" onSubmit={onSetup}>
            {error ? (
              <p className="errorBox" role="alert">
                {error}
              </p>
            ) : null}
            <h1 className="centerTitle">Create the admin account</h1>
            <p className="centerCopy">{authFx.firstBootAdmin.copy}</p>
            <div className="field">
              <label className="fieldLabel" htmlFor="s-user">
                Username
              </label>
              <input id="s-user" name="username" type="text" required className="input" autoComplete="username" />
            </div>
            <div className="field">
              <label className="fieldLabel" htmlFor="s-pw">
                Password
              </label>
              <input id="s-pw" name="password" type="password" required className="input" autoComplete="new-password" />
            </div>
            <div className="field">
              <label className="fieldLabel" htmlFor="s-pw2">
                Repeat password
              </label>
              <input id="s-pw2" name="confirm" type="password" required className="input" autoComplete="new-password" />
            </div>
            <button type="submit" className="centerSubmit" disabled={busy}>
              {busy ? "Creating…" : "Create admin"}
            </button>
          </form>
        ) : null}

        <div className="previewRow">
          <span>Preview:</span>
          <button type="button" className="linkButton" onClick={() => { setMode("signin"); setLocked(true); setError(authFx.loginLockedOut.message); }}>
            locked out
          </button>
          <button type="button" className="linkButton" onClick={() => { setMode("setup"); setError(null); }}>
            first boot
          </button>
        </div>
      </div>
    </div>
  );
}

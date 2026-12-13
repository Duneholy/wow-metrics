import React, { useState, useEffect } from "react";
import { getApiToken, setApiToken, setSessionExpiredCallback, request } from "./api";
import { BankSection } from "./BankSection";
import { amountToCoins } from "./bankUtils";
import type { DashboardPayload, User } from "../../shared/types";
import { Clock } from "./Clock";

export default function App() {
  const [token, setToken] = useState<string | null>(getApiToken());
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);


  const totalMoneyCoins = amountToCoins(dashboard?.totalMoneyRub ?? 0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [confirmDialogOptions, setConfirmDialogOptions] = useState<any>(null);

  // Settings
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsForm, setSettingsForm] = useState<Partial<User>>({});
  const [settingsSaving, setSettingsSaving] = useState(false);

  // Login
  const [isSetupMode, setIsSetupMode] = useState<boolean | null>(null);
  const [loginStep, setLoginStep] = useState<"select" | "password" | "register" | "delete">("select");
  const [authUsers, setAuthUsers] = useState<string[]>([]);
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [deleteTarget, setDeleteTarget] = useState("");
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<string | null>(null);

  useEffect(() => {
    setSessionExpiredCallback(() => {
      setToken(null);
      setDashboard(null);
    });
  }, []);

  useEffect(() => {
    if (!token) {
      request<{hasUsers: boolean, users: string[]}>("/auth/status")
        .then((data) => {
          setAuthUsers(data.users || []);
          if (!data.hasUsers) {
            setIsSetupMode(true);
            setLoginStep("register");
          } else {
            setIsSetupMode(false);
            setLoginStep("select");
          }
        })
        .catch((err) => {
          console.error(err);
          setError(err.message || "Cannot connect to backend");
          setIsSetupMode(false);
          setLoginStep("select");
        });
    } else {
      loadDashboard();
    }
  }, [token]);

  async function loadDashboard(opts?: { silent?: boolean }) {
    try {
      if (!opts?.silent) setLoading(true);
      const data = await request<DashboardPayload>("/dashboard");
      setDashboard(data);
      setSettingsForm(data.user ?? {});
      return data;
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Failed to load dashboard");
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }

  async function onLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!login.trim() || !password.trim()) {
      setError("Username and password required");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const path = isSetupMode ? "/auth/register" : "/auth/login";
      const payload: any = { login: login.trim(), password: password.trim() };
      const data = await request<{ token: string }>(path, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setApiToken(data.token);
      setToken(data.token);
      setPassword("");
    } catch (err: any) {
      setError(err.message || "Failed to login");
    } finally {
      setLoading(false);
    }
  }

  function openConfirmDialog(message: string): Promise<boolean> {
    return new Promise((resolve) => {
      setConfirmDialogOptions({ message, resolve });
    });
  }
  function resolveConfirmDialog(confirm: boolean) {
    if (confirmDialogOptions && confirmDialogOptions.resolve) {
      confirmDialogOptions.resolve(confirm);
    }
    setConfirmDialogOptions(null);
  }

  async function confirmDeleteAccount() {
    if (!confirmDeleteTarget) return;
    setLoading(true);
    try {
      await request(`/auth/users/${confirmDeleteTarget}`, { method: "DELETE" });
      setConfirmDeleteTarget(null);
      setDeleteTarget("");
      setLoginStep("select");
      const data = await request<{hasUsers: boolean, users: string[]}>("/auth/status");
      setAuthUsers(data.users || []);
      if (!data.hasUsers) {
        setIsSetupMode(true);
        setLoginStep("register");
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSettingsSaving(true);
    setDashboard((prev) => prev ? { ...prev, user: { ...prev.user, ...settingsForm } as any } : prev);
    setSettingsOpen(false);
    try {
      await request("/settings", { method: "PATCH", body: JSON.stringify(settingsForm) });
      await loadDashboard();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSettingsSaving(false);
    }
  }

  function openSettings() {
    setSettingsForm(dashboard?.user ?? {});
    setSettingsOpen(true);
  }

  return (
    <>
      <main className={`app${!token ? " app--login-preview" : ""}`} aria-hidden={!token || undefined} inert={!token || undefined}>
        <header className="titan">
          <div className="blizz-corners" aria-hidden="true"><span /><span /><span /><span /></div>
          <div className="titan-brand">
            <img className="titan-brand-mark" src="/images/deco-seal.svg" alt="" />
            <span>Titan Portfolio</span>
          </div>
          <div className="titan-left">
            <span className="titan-cell"><img className="titan-icon" src="/images/titan-hourglass.svg" alt="" /><Clock /></span>
            <span className="titan-cell"><img className="titan-icon" src="/images/titan-bank-coin.svg" alt="" />Bank:
              <span className="coin-inline">{totalMoneyCoins.gold}<span className="coin-icon coin-gold" /></span>
              <span className="coin-inline">{totalMoneyCoins.silver}<span className="coin-icon coin-silver" /></span>
            </span>
          </div>
          <div className="titan-right">
            <button type="button" className="titan-settings" onClick={openSettings}>
              <img className="deco-control-icon" src="/images/deco-settings.svg" alt="" />Settings
            </button>
            <button type="button" className="titan-logout" onClick={() => { setToken(null); setApiToken(null); setDashboard(null); localStorage.removeItem("pm_token"); }}>
              <img className="deco-control-icon" src="/images/deco-logout.svg" alt="" />Log out
            </button>
          </div>
        </header>

        <BankSection dashboard={dashboard} request={request} loadDashboard={loadDashboard} token={token} setError={setError} openConfirmDialog={openConfirmDialog} />

        <footer className="site-footer">
          Titan Portfolio &copy; <a href="https://github.com/Duneholy">Yury Mikhno</a>
        </footer>
      </main>

      {confirmDialogOptions && (
        <div className="modal-backdrop modal-above-stack" onClick={() => resolveConfirmDialog(false)}>
          <div className="panel modal-card" style={{ maxWidth: 300, textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
            <div className="blizz-corners" aria-hidden="true"><span /><span /><span /><span /></div>
            <h3 style={{ marginBottom: "16px" }}>Confirmation</h3>
            <p style={{ marginBottom: "24px" }}>{confirmDialogOptions.message}</p>
            <div className="actions" style={{ display: "flex", justifyContent: "center", gap: "12px" }}>
              <button type="button" className="secondary" onClick={() => resolveConfirmDialog(false)}>Cancel</button>
              <button type="button" onClick={() => resolveConfirmDialog(true)}>Confirm</button>
            </div>
          </div>
        </div>
      )}

      {!token && isSetupMode !== null ? (
      <section className="modal-backdrop modal-above-stack" role="dialog" aria-modal="true" aria-labelledby="account-title">
        <div className="panel modal-card" style={{ maxWidth: 400, margin: "auto" }} onClick={(e) => e.stopPropagation()}>
          <div className="blizz-corners" aria-hidden="true"><span /><span /><span /><span /></div>
          <h2 className="modal-title account-title" id="account-title" style={{ textAlign: "center" }}>Titan Portfolio</h2>
          
          {loginStep === "select" && (
            <div className="login-select-step">
              <p style={{ textAlign: "center", marginBottom: "16px", color: "var(--text-dim)" }}>Select an account to log in</p>
              <div className="login-user-list" style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "8px" }}>
                {authUsers.map((u) => (
                  <button key={u} type="button" className="secondary" onClick={() => { setLogin(u); setLoginStep("password"); setIsSetupMode(false); setError(null); }}>
                    {u}
                  </button>
                ))}
                <button type="button" onClick={() => { setLogin(""); setPassword(""); setLoginStep("register"); setIsSetupMode(true); setError(null); }}>
                  + Create new account
                </button>
                {authUsers.length > 0 && (
                  <button type="button" className="btn-delete-account" style={{ marginTop: "16px" }} onClick={() => { setDeleteTarget(""); setLoginStep("delete"); setError(null); }}>
                    Delete account
                  </button>
                )}
              </div>
            </div>
          )}

          {loginStep === "password" && (
            <form onSubmit={onLogin}>
              <div className="crypto-tx-add" style={{ marginTop: "16px" }}>
                <h4 className="crypto-tx-add-title">Login: {login}</h4>
                <div className="crypto-tx-add-fields">
                  <label className="field-label">
                    Password
                    <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required autoFocus />
                  </label>
                </div>
              </div>
              {error && <p className="error" style={{ marginTop: "12px", color: "var(--accent-red)", textAlign: "center" }}>{error}</p>}
              <div className="actions crypto-tx-modal-footer" style={{ marginTop: "24px" }}>
                <button type="button" className="secondary" onClick={() => { setLoginStep("select"); setError(null); setPassword(""); }}>Back</button>
                <button type="submit" disabled={loading}>{loading ? "Logging in..." : "Login"}</button>
              </div>
            </form>
          )}

          {loginStep === "register" && (
            <form onSubmit={onLogin}>
              <div className="crypto-tx-add" style={{ marginTop: "16px" }}>
                <h4 className="crypto-tx-add-title">New account</h4>
                <div className="crypto-tx-add-fields">
                  <label className="field-label">
                    Username
                    <input type="text" value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" required autoFocus />
                  </label>
                  <label className="field-label">
                    Password
                    <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
                  </label>
                </div>
              </div>
              {error && <p className="error" style={{ marginTop: "12px", color: "var(--accent-red)", textAlign: "center" }}>{error}</p>}
              <div className="actions crypto-tx-modal-footer" style={{ marginTop: "24px" }}>
                {authUsers.length > 0 && (
                  <button type="button" className="secondary" onClick={() => { setLoginStep("select"); setError(null); setPassword(""); }}>Back</button>
                )}
                <button type="submit" disabled={loading}>{loading ? "Creating..." : "Register"}</button>
              </div>
            </form>
          )}

          {loginStep === "delete" && (
            <form onSubmit={(e) => { e.preventDefault(); setConfirmDeleteTarget(deleteTarget); }}>
              <div className="crypto-tx-add" style={{ marginTop: "16px" }}>
                <h4 className="crypto-tx-add-title" style={{ color: "var(--accent-red)" }}>Delete account</h4>
                <div className="crypto-tx-add-fields">
                  <label className="field-label">
                    Username to delete
                    <input type="text" value={deleteTarget} onChange={(e) => setDeleteTarget(e.target.value)} required autoFocus />
                  </label>
                </div>
              </div>
              {error && <p className="error" style={{ marginTop: "12px", color: "var(--accent-red)", textAlign: "center" }}>{error}</p>}
              <div className="actions crypto-tx-modal-footer" style={{ marginTop: "24px" }}>
                <button type="button" className="btn-delete-account" onClick={() => { setLoginStep("select"); setError(null); setDeleteTarget(""); }}>Back</button>
                <button type="submit" className="btn-delete-account" disabled={!authUsers.includes(deleteTarget)}>Delete</button>
              </div>
            </form>
          )}

          {confirmDeleteTarget && (
            <div className="modal-backdrop modal-above-stack" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
              <div className="panel modal-card" style={{ maxWidth: 300, textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
                <div className="blizz-corners" aria-hidden="true"><span /><span /><span /><span /></div>
                <h3 style={{ marginBottom: "16px", color: "var(--accent-red)" }}>Confirm Deletion</h3>
                <p style={{ marginBottom: "24px" }}>Are you sure you want to delete the account <strong>{confirmDeleteTarget}</strong>?</p>
                <div className="actions" style={{ display: "flex", justifyContent: "center", gap: "12px" }}>
                  <button type="button" className="secondary" onClick={() => setConfirmDeleteTarget(null)}>No</button>
                  <button type="button" className="danger" disabled={loading} onClick={() => void confirmDeleteAccount()}>{loading ? "Deleting..." : "Yes"}</button>
                </div>
              </div>
            </div>
          )}

        </div>
      </section>
    ) : null}
    {settingsOpen && (
      <section className="modal-backdrop modal-above-stack" onClick={() => setSettingsOpen(false)}>
        <div className="panel modal-card modal-card-wide" onClick={(e) => e.stopPropagation()}>
          <div className="blizz-corners" aria-hidden="true"><span /><span /><span /><span /></div>
          <h2 className="modal-title">Settings</h2>
          
          <form onSubmit={saveSettings}>
            <div className="crypto-tx-add">
              <h4 className="crypto-tx-add-title">General</h4>
              <div className="crypto-tx-add-fields">
                <label className="field-label">
                  CoinGecko API Key
                  <input type="text" value={settingsForm.coingeckoApiKey ?? ""} onChange={(e) => setSettingsForm({ ...settingsForm, coingeckoApiKey: e.target.value })} />
                </label>
              </div>
            </div>

            <div className="crypto-tx-add">
              <h4 className="crypto-tx-add-title">Asset Colors (Rubles)</h4>
              <div className="crypto-tx-add-fields">
                <label className="field-label">
                  <span className="asset-value-uncommon">Green Threshold (Min)</span>
                  <input type="number" min="0" required value={settingsForm.assetColorGreenThreshold ?? 50000} onChange={(e) => setSettingsForm({ ...settingsForm, assetColorGreenThreshold: Number(e.target.value) })} />
                </label>
                <label className="field-label">
                  <span className="asset-value-rare">Blue Threshold (Min)</span>
                  <input type="number" min="0" required value={settingsForm.assetColorBlueThreshold ?? 150000} onChange={(e) => setSettingsForm({ ...settingsForm, assetColorBlueThreshold: Number(e.target.value) })} />
                </label>
                <label className="field-label">
                  <span className="asset-value-epic">Purple Threshold (Min)</span>
                  <input type="number" min="0" required value={settingsForm.assetColorPurpleThreshold ?? 300000} onChange={(e) => setSettingsForm({ ...settingsForm, assetColorPurpleThreshold: Number(e.target.value) })} />
                </label>
              </div>
            </div>

            <div className="actions crypto-tx-modal-footer" style={{ marginTop: "24px" }}>
              <button type="button" onClick={() => setSettingsOpen(false)}>Cancel</button>
              <button type="submit" disabled={settingsSaving}>{settingsSaving ? "Saving..." : "Save Settings"}</button>
            </div>
          </form>
        </div>
      </section>
    )}
    </>
  );
}




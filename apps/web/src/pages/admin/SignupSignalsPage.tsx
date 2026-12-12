import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { AdminPageHeader } from "../../components/AdminPageHeader";
import { AdminDataTable } from "../../components/AdminDataTable";
import { getSignupSignals, type SignupSignalRow } from "../../api/signupAbuse.api";
import { getAppSetting, updateAppSetting } from "../../api/admin.api";
import { useToast } from "../../contexts/ToastContext";
import { usePageTitle } from "../../hooks/usePageTitle";
import { formatDateTime } from "../../utils/formatDateTime";

const REQUIRE_CARD_KEY = "platform.freeTrialRequireCard";
const DISPOSABLE_KEY = "platform.disposableEmailDomains";

export function SignupSignalsPage() {
  const { t } = useTranslation();
  const { lang: langParam } = useParams<{ lang?: string }>();
  const lang = langParam || "hu";
  const { showToast } = useToast();
  usePageTitle("admin.signupAbuse.title");

  const [rows, setRows] = useState<SignupSignalRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [requireCard, setRequireCard] = useState(false);
  const [disposableDraft, setDisposableDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [signals, cardSetting, disposable] = await Promise.all([
        getSignupSignals({ minScore: 0, limit: 200 }),
        getAppSetting(REQUIRE_CARD_KEY).catch(() => null),
        getAppSetting(DISPOSABLE_KEY).catch(() => null),
      ]);
      setRows(signals);
      const cardVal = String(cardSetting?.value || "")
        .trim()
        .toLowerCase();
      setRequireCard(cardVal === "true" || cardVal === "1" || cardVal === "yes");
      setDisposableDraft(disposable?.value || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const saveFlags = async () => {
    setSaving(true);
    try {
      await Promise.all([
        updateAppSetting(REQUIRE_CARD_KEY, {
          value: requireCard ? "true" : "false",
          type: "boolean",
          description: "Require Stripe SetupIntent card fingerprint for free trial",
        }),
        updateAppSetting(DISPOSABLE_KEY, {
          value: disposableDraft.trim(),
          type: "string",
          description: "Extra disposable email domains (JSON array or CSV)",
        }),
      ]);
      showToast(t("admin.signupAbuse.settingsSaved"), "success");
    } catch {
      showToast(t("common.error"), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <AdminPageHeader
        title={t("admin.signupAbuse.title")}
        subtitle={t("admin.signupAbuse.subtitle")}
      />

      <section
        style={{
          marginBottom: 24,
          padding: 20,
          borderRadius: 12,
          border: "1px solid var(--admin-border-subtle)",
          background: "var(--admin-surface)",
        }}
      >
        <h2 style={{ marginTop: 0, fontSize: 18 }}>{t("admin.signupAbuse.settings")}</h2>
        <p style={{ color: "var(--admin-muted)", marginTop: 0 }}>
          {t("admin.signupAbuse.settingsLead")}
        </p>
        <label style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <input
            type="checkbox"
            checked={requireCard}
            onChange={(e) => setRequireCard(e.target.checked)}
          />
          <span>{t("admin.signupAbuse.requireCard")}</span>
        </label>
        <label style={{ display: "block", marginBottom: 8, fontWeight: 600 }}>
          {t("admin.signupAbuse.disposableDomains")}
        </label>
        <textarea
          value={disposableDraft}
          onChange={(e) => setDisposableDraft(e.target.value)}
          rows={3}
          placeholder='["tempmail.com"] vagy tempmail.com, throwaway.email'
          style={{
            width: "100%",
            maxWidth: 560,
            padding: 10,
            borderRadius: 8,
            border: "1px solid var(--admin-border-subtle)",
            boxSizing: "border-box",
          }}
        />
        <div style={{ marginTop: 12 }}>
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveFlags()}
            style={{
              padding: "8px 16px",
              borderRadius: 8,
              border: "none",
              background: "var(--admin-primary)",
              color: "#fff",
              fontWeight: 600,
              cursor: saving ? "not-allowed" : "pointer",
            }}
          >
            {t("common.save")}
          </button>
        </div>
      </section>

      {error && (
        <p role="alert" style={{ color: "#991b1b" }}>
          {error}
        </p>
      )}
      {loading ? (
        <p>{t("common.loading")}</p>
      ) : (
        <AdminDataTable
          items={rows}
          getItemId={(row) => row.id}
          stateKey="signup-signals"
          emptyMessage={t("admin.signupAbuse.empty")}
          mobileCard={{
            title: (row) =>
              row.user ? (
                <Link to={`/${lang}/admin/users`}>{row.user.email}</Link>
              ) : (
                row.emailNormalized
              ),
            subtitle: (row) => formatDateTime(row.createdAt, lang),
            fields: [
              {
                key: "score",
                label: t("admin.signupAbuse.colScore"),
                render: (row) => <strong>{row.riskScore}</strong>,
              },
              {
                key: "flags",
                label: t("admin.signupAbuse.colFlags"),
                render: (row) => (
                  <span style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                    {(row.flags || []).map((flag) => (
                      <span
                        key={flag}
                        style={{
                          display: "inline-block",
                          padding: "2px 8px",
                          borderRadius: 6,
                          background: "var(--admin-border-subtle)",
                          fontSize: 12,
                        }}
                      >
                        {flag}
                      </span>
                    ))}
                  </span>
                ),
              },
              {
                key: "note",
                label: t("admin.signupAbuse.colNote"),
                render: (row) => row.note || "—",
              },
            ],
          }}
          columns={[
            {
              key: "when",
              label: t("admin.signupAbuse.colWhen"),
              getText: (row) => formatDateTime(row.createdAt, lang),
              render: (row) => formatDateTime(row.createdAt, lang),
            },
            {
              key: "user",
              label: t("admin.signupAbuse.colUser"),
              getText: (row) => row.user?.email || row.emailNormalized,
              render: (row) =>
                row.user ? (
                  <>
                    <Link to={`/${lang}/admin/users`}>{row.user.email}</Link>
                    <br />
                    <span style={{ color: "var(--admin-muted)", fontSize: 12 }}>
                      {row.emailNormalized}
                    </span>
                  </>
                ) : (
                  row.emailNormalized
                ),
            },
            {
              key: "score",
              label: t("admin.signupAbuse.colScore"),
              getText: (row) => String(row.riskScore),
              render: (row) => <strong>{row.riskScore}</strong>,
            },
            {
              key: "flags",
              label: t("admin.signupAbuse.colFlags"),
              getText: (row) => (row.flags || []).join(", "),
              render: (row) => (
                <>
                  {(row.flags || []).map((flag) => (
                    <span
                      key={flag}
                      style={{
                        display: "inline-block",
                        margin: "0 4px 4px 0",
                        padding: "2px 8px",
                        borderRadius: 6,
                        background: "var(--admin-border-subtle)",
                        fontSize: 12,
                      }}
                    >
                      {flag}
                    </span>
                  ))}
                </>
              ),
            },
            {
              key: "note",
              label: t("admin.signupAbuse.colNote"),
              getText: (row) => row.note || "",
              render: (row) => row.note || "—",
            },
          ]}
        />
      )}
    </div>
  );
}

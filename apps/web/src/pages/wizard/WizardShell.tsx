import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  wizardBodyFill,
  wizardFooter,
  wizardPage,
  wizardPageFill,
  wizardPrimaryBtn,
  wizardSecondaryBtn,
} from "./wizardStyles";

type WizardShellProps = {
  title: string;
  stepIndex: number;
  stepCount: number;
  children: ReactNode;
  onBack?: () => void;
  onNext?: () => void;
  nextLabel?: string;
  nextDisabled?: boolean;
  busy?: boolean;
  hideFooter?: boolean;
  /** Stretch the step body so text steps can fill the screen. */
  fillBody?: boolean;
};

export function WizardShell({
  title,
  stepIndex,
  stepCount,
  children,
  onBack,
  onNext,
  nextLabel,
  nextDisabled,
  busy,
  hideFooter,
  fillBody,
}: WizardShellProps) {
  const { t } = useTranslation();
  const progress = stepCount > 0 ? ((stepIndex + 1) / stepCount) * 100 : 0;

  return (
    <div
      className="admin-wizard-page"
      style={fillBody ? wizardPageFill : wizardPage}
    >
      <div style={{ marginBottom: 10, flexShrink: 0 }}>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            gap: 12,
            marginBottom: 8,
          }}
        >
          <h1
            style={{
              margin: 0,
              flex: "1 1 auto",
              minWidth: 0,
              fontSize: 20,
              lineHeight: 1.25,
              color: "#fff",
            }}
          >
            {title}
          </h1>
          <div
            style={{
              flex: "0 0 auto",
              fontSize: 17,
              fontWeight: 700,
              letterSpacing: "0.02em",
              color: "rgba(255,255,255,0.92)",
              whiteSpace: "nowrap",
              lineHeight: 1.2,
            }}
          >
            {t("admin.wizard.stepOf", { current: stepIndex + 1, total: stepCount })}
          </div>
        </div>
        <div
          style={{
            height: 4,
            borderRadius: 99,
            background: "rgba(255,255,255,0.28)",
            overflow: "hidden",
          }}
          role="progressbar"
          aria-valuenow={stepIndex + 1}
          aria-valuemin={1}
          aria-valuemax={stepCount}
        >
          <div
            style={{
              height: "100%",
              width: `${progress}%`,
              background: "#fff",
              transition: "width 0.2s ease",
            }}
          />
        </div>
      </div>

      {fillBody ? <div style={wizardBodyFill}>{children}</div> : children}

      {!hideFooter && (
        <div style={wizardFooter}>
          {onBack ? (
            <button type="button" style={wizardSecondaryBtn} onClick={onBack} disabled={busy}>
              {t("admin.wizard.previous")}
            </button>
          ) : (
            <div style={{ flex: 1 }} />
          )}
          {onNext && (
            <button
              type="button"
              style={{
                ...wizardPrimaryBtn,
                opacity: nextDisabled || busy ? 0.5 : 1,
              }}
              onClick={onNext}
              disabled={nextDisabled || busy}
            >
              {busy ? t("admin.wizard.saving") : nextLabel || t("admin.wizard.next")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

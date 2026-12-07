import { t } from "../i18n";
import { ProgressBar, formatMb } from "./ui";
import type { UpdateController, UpdateState } from "../services/updater";

interface Props {
  state: UpdateState;
  controller: UpdateController | null;
  onRestart: () => void;
  onOpenAbout: () => void;
}

/** Dezenter Hinweis oben im Inhaltsbereich; Prüfungsfehler (offline/Timeout) bleiben bewusst unsichtbar und stehen nur unter Einstellungen. */
export function UpdateBanner({ state, controller, onRestart, onOpenAbout }: Props) {
  if (!controller || state.dismissed) return null;
  const v = state.availableVersion ?? "";
  const total = state.progress?.total;
  const pct = total ? ((state.progress?.downloaded ?? 0) / total) * 100 : undefined;

  if (state.phase === "available")
    return (
      <div className="banner" role="status">
        <div className="banner-text"><strong>{t("ub.available", { v })}</strong><span>{t("ub.youUse", { cur: state.currentVersion })}</span></div>
        <div className="banner-actions">
          <button className="btn btn-primary" onClick={() => void controller.download()}>{t("ub.download")}</button>
          <button className="btn btn-secondary" onClick={onOpenAbout}>{t("ub.notes")}</button>
          <button className="btn btn-ghost" onClick={() => controller.dismiss()}>{t("common.later")}</button>
        </div>
      </div>
    );
  if (state.phase === "downloading")
    return (
      <div className="banner" role="status">
        <div className="banner-text"><strong>{t("ub.dlTitle", { v })}</strong><span>{total ? `${formatMb(state.progress?.downloaded ?? 0)} / ${formatMb(total)}` : formatMb(state.progress?.downloaded ?? 0)}</span></div>
        <ProgressBar value={pct} label={t("ub.dlAria")} />
      </div>
    );
  if (state.phase === "ready")
    return (
      <div className="banner banner-ok" role="status">
        <div className="banner-text"><strong>{t("ub.ready")}</strong><span>{t("ub.readySub", { v })}</span></div>
        <div className="banner-actions">
          <button className="btn btn-primary" onClick={onRestart}>{t("ub.restart")}</button>
          <button className="btn btn-ghost" onClick={() => controller.dismiss()}>{t("common.later")}</button>
        </div>
      </div>
    );
  if (state.phase === "installing")
    return (
      <div className="banner" role="status">
        <div className="banner-text"><strong>{t("ub.installing")}</strong><span>{t("ub.installingSub")}</span></div>
        <ProgressBar label={t("ub.installAria")} />
      </div>
    );
  if (state.phase === "error" && state.error && ["download", "signature", "install"].includes(state.error.kind))
    return (
      <div className="banner banner-err" role="alert">
        <div className="banner-text"><strong>{t("ub.failed")}</strong><span>{state.error.message}</span></div>
        <div className="banner-actions">
          <button className="btn btn-secondary" onClick={() => void controller.check()}>{t("ub.recheck")}</button>
          <button className="btn btn-ghost" onClick={() => controller.dismiss()}>{t("common.close")}</button>
        </div>
      </div>
    );
  return null;
}

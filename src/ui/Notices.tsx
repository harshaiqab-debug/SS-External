interface NoticesProps {
  showInstallHint: boolean;
  updateAvailable: boolean;
  onUpdate: () => void;
  onDismissInstallHint: () => void;
}

/** App news, at the top of the Dashboard and Workout sections. */
export function Notices(p: NoticesProps) {
  return (
    <>
      {p.updateAvailable && (
        <aside className="update-banner card" aria-live="polite">
          <p>A new version is ready.</p>
          <button className="primary-button small" onClick={p.onUpdate}>
            Update now
          </button>
        </aside>
      )}
      {p.showInstallHint && (
        <aside className="install-hint">
          <p>
            Install this app: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. It then opens full screen
            and works without signal in the gym.
          </p>
          <button className="text-button" onClick={p.onDismissInstallHint}>
            Got it
          </button>
        </aside>
      )}
    </>
  );
}

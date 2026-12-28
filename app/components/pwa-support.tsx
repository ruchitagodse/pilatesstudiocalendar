"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./pwa-support.module.css";
import { OpeningSound } from "./opening-sound";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISSED_INSTALL_KEY = "studioflow-install-dismissed";
let dismissedThisVisit = false;
function installDismissed() {
  try { return dismissedThisVisit || window.sessionStorage.getItem(DISMISSED_INSTALL_KEY) === "1"; }
  catch { return dismissedThisVisit; }
}
function dismissForVisit() {
  try { window.sessionStorage.setItem(DISMISSED_INSTALL_KEY, "1"); }
  catch { dismissedThisVisit = true; }
}
const THEME_PREFERENCE_COOKIE = "studioflow_theme_preference";

function isIosSafari() {
  const ua = window.navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Registers the privacy-safe asset cache and exposes non-blocking install/offline UI. */
export function PwaSupport({ persistTheme = false }: { persistTheme?: boolean }) {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [showIosInstall, setShowIosInstall] = useState(false);
  const banner = useRef<HTMLElement>(null);
  const [iosInstructionsOpen, setIosInstructionsOpen] = useState(false);

  useEffect(() => {
    if (persistTheme) {
      const theme = document.documentElement.dataset.theme;
      if (theme) document.cookie = `${THEME_PREFERENCE_COOKIE}=${encodeURIComponent(theme)}; Path=/; Max-Age=31536000; SameSite=Lax`;
    }
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // The application remains usable online when registration is unavailable.
      });
    }

    const iosTimer = window.setTimeout(() => setShowIosInstall(!installDismissed() && isIosSafari() && !isStandalone()), 0);
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      if (!installDismissed() && !isStandalone()) setInstallEvent(event as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    const onInstalled = () => {
      dismissForVisit();
      setInstallEvent(null);
      setShowIosInstall(false);
    };
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.clearTimeout(iosTimer);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [persistTheme]);

  const visible = Boolean(installEvent) || showIosInstall;
  useEffect(() => {
    if (!visible || !banner.current) return;
    const element = banner.current;
    let navigation: HTMLElement | null = null;
    const measure = () => {
      const next = document.querySelector<HTMLElement>("[data-bottom-navigation]");
      if (next !== navigation) {
        if (navigation) resize.unobserve(navigation);
        navigation = next;
        if (navigation) resize.observe(navigation);
      }
      const navHeight = navigation && getComputedStyle(navigation).position === "fixed" ? navigation.getBoundingClientRect().height : 0;
      document.body.style.setProperty("--pwa-nav-height", `${navHeight}px`);
      document.body.style.setProperty("--pwa-reserved-space", `${element.getBoundingClientRect().height + 32}px`);
    };
    const resize = new ResizeObserver(measure);
    resize.observe(element);
    const changes = new MutationObserver(measure);
    changes.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", measure);
    measure();
    return () => {
      resize.disconnect();
      changes.disconnect();
      window.removeEventListener("resize", measure);
      document.body.style.removeProperty("--pwa-nav-height");
      document.body.style.removeProperty("--pwa-reserved-space");
    };
  }, [visible]);

  const dismiss = () => {
    dismissForVisit();
    setInstallEvent(null);
    setShowIosInstall(false);
  };

  const install = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    dismissForVisit();
    setInstallEvent(null);
  };

  return <>
    <OpeningSound/>
    {installEvent && <aside ref={banner} className={styles.install} aria-label="Install Studio Calendar">
      <span>Install Studio Calendar for quicker access.</span><button onClick={install}>Install</button><button className={styles.dismiss} onClick={dismiss} aria-label="Dismiss install prompt">Not now</button>
    </aside>}
    {showIosInstall && <aside ref={banner} className={`${styles.install} ${styles.iosInstall}`} aria-label="Install Studio Calendar on iPhone">
      <span>Add Studio Calendar to your Home Screen for quick access.</span>
      <div className={styles.installActions}>
        <button type="button" aria-expanded={iosInstructionsOpen} aria-controls="iphone-install-instructions" onClick={() => setIosInstructionsOpen((open) => !open)}>Install on iPhone</button>
        <button type="button" className={styles.dismiss} onClick={dismiss}>Not now</button>
      </div>
      {iosInstructionsOpen && <div id="iphone-install-instructions" className={styles.instructions}>
        <p>Finish installation in Safari:</p>
        <ol>
          <li>Tap Safari’s Share button. You may need to open the More (…) menu first.</li>
          <li>Choose <strong>Add to Home Screen</strong>. If it is missing, look under <strong>Edit Actions</strong>.</li>
          <li>Keep <strong>Open as Web App</strong> on if shown, then tap <strong>Add</strong>.</li>
        </ol>
        <p>Open Studio Calendar from its new Home Screen icon.</p>
      </div>}
    </aside>}
  </>;
}

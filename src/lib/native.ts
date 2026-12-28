import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Network } from '@capacitor/network';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';

export async function initializeNativeExperience() {
  if (!Capacitor.isNativePlatform()) return;

  await StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  await StatusBar.setBackgroundColor({ color: '#050505' }).catch(() => {});
  await SplashScreen.hide().catch(() => {});

  App.addListener('appUrlOpen', async ({ url }) => {
    if (!url) return;
    const parsed = new URL(url);
    const target = parsed.pathname + parsed.search;
    if (target) window.location.assign(target);
  });

  App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else App.exitApp();
  });

  Network.addListener('networkStatusChange', ({ connected }) => {
    window.dispatchEvent(new CustomEvent('elu-network-status', { detail: { connected } }));
    let banner = document.getElementById('elu-network-banner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'elu-network-banner';
      banner.style.cssText = 'position:fixed;z-index:9999;left:12px;right:12px;bottom:12px;padding:12px;border-radius:12px;text-align:center;font-weight:700;';
      document.body.appendChild(banner);
    }
    banner.textContent = connected ? '' : 'You are offline. Reconnect to synchronize your store.';
    banner.style.display = connected ? 'none' : 'block';
    banner.style.background = connected ? '#050505' : '#7a1d1d';
    banner.style.color = '#fff';
  });

  if (Capacitor.getPlatform() !== 'web') {
    await PushNotifications.requestPermissions()
      .then(async (permission) => {
        if (permission.receive === 'granted') await PushNotifications.register();
      })
      .catch(() => {});
  }

  document.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement)?.closest<HTMLAnchorElement>('a[href^="https://"]');
    if (!target) return;
    event.preventDefault();
    Browser.open({ url: target.href, presentationStyle: 'popover' }).catch(() => {});
  }, true);
}

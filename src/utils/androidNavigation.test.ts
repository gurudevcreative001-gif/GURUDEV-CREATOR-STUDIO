import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRootHomeUrl,
  canNavigateBackInsideApp,
  consumePendingOAuthReturnView,
  getHashForAppView,
  getParentBackView,
  isInAppHistoryState,
  markPendingOAuthReturnView,
  normalizeAppBasePath,
  parseAppViewFromLocation,
  pushViewHistoryStack,
  readInAppHistoryDepth,
  resolveInitialBootView,
  resolveNavigationHistoryTransition,
  resolvePoppedAppView,
  resolveReopenResetView,
  resolveSafeHistoryView,
  resolveTopOverlayToClose,
  shouldSkipSplashAnimation,
  type StorageLike,
} from './androidNavigation.ts';

test('parseAppViewFromLocation maps hashes and paths accurately', () => {
  assert.equal(parseAppViewFromLocation('/', ''), 'home');
  assert.equal(parseAppViewFromLocation('/admin', ''), 'admin');
  assert.equal(parseAppViewFromLocation('/', '#admin'), 'admin');
  assert.equal(parseAppViewFromLocation('/', '#services'), 'services');
  assert.equal(parseAppViewFromLocation('/', '#order'), 'order-form');
  assert.equal(parseAppViewFromLocation('/', '#payment'), 'payment');
  assert.equal(parseAppViewFromLocation('/', '#my-orders'), 'my-orders');
  assert.equal(parseAppViewFromLocation('/', '#profile'), 'profile');
  assert.equal(parseAppViewFromLocation('/', '#privacy'), 'privacy');
});

test('getHashForAppView round-trips non-home routes', () => {
  assert.equal(getHashForAppView('home'), '');
  assert.equal(getHashForAppView('admin'), '#admin');
  assert.equal(getHashForAppView('services'), '#services');
  assert.equal(getHashForAppView('order-form'), '#order');
  assert.equal(getHashForAppView('my-orders'), '#my-orders');
});

test('resolveTopOverlayToClose obeys strict topmost-first Android Back priority', () => {
  assert.equal(
    resolveTopOverlayToClose({
      logoutConfirmOpen: true,
      logoEditorOpen: true,
      drawerOpen: true,
      serviceDetailOpen: true,
      notificationsOpen: true,
      whatsappPanelOpen: true,
    }),
    'logoutConfirm'
  );
  assert.equal(
    resolveTopOverlayToClose({
      logoEditorOpen: true,
      drawerOpen: true,
    }),
    'logoEditor'
  );
  assert.equal(
    resolveTopOverlayToClose({
      drawerOpen: true,
      notificationsOpen: true,
    }),
    'drawer'
  );
  assert.equal(
    resolveTopOverlayToClose({
      serviceDetailOpen: true,
      whatsappPanelOpen: true,
    }),
    'serviceDetail'
  );
  assert.equal(
    resolveTopOverlayToClose({
      notificationsOpen: true,
      whatsappPanelOpen: true,
    }),
    'notifications'
  );
  assert.equal(resolveTopOverlayToClose({ whatsappPanelOpen: true }), 'whatsappPanel');
  assert.equal(resolveTopOverlayToClose({}), null);
});

test('getParentBackView navigates step-by-step instead of exiting WebView early', () => {
  assert.equal(getParentBackView({ activeView: 'home' }), null);
  assert.equal(getParentBackView({ activeView: 'admin' }), 'home');
  assert.equal(getParentBackView({ activeView: 'payment' }), 'order-form');
  assert.equal(getParentBackView({ activeView: 'confirm' }), 'my-orders');
  assert.equal(
    getParentBackView({
      activeView: 'order-form',
      hasCategoryContext: true,
      viewStack: ['home', 'services', 'order-form'],
    }),
    'services'
  );
  assert.equal(
    getParentBackView({
      activeView: 'order-form',
      hasCategoryContext: false,
      viewStack: ['home', 'order-form'],
    }),
    'home'
  );
  assert.equal(
    getParentBackView({
      activeView: 'services',
      viewStack: ['home', 'services'],
    }),
    'home'
  );
  assert.equal(
    getParentBackView({
      activeView: 'profile',
      viewStack: ['home', 'profile'],
    }),
    'home'
  );
});

test('pushViewHistoryStack avoids loops and resets cleanly on home', () => {
  let stack = pushViewHistoryStack([], 'services');
  assert.deepEqual(stack, ['home', 'services']);
  stack = pushViewHistoryStack(stack, 'order-form');
  assert.deepEqual(stack, ['home', 'services', 'order-form']);
  stack = pushViewHistoryStack(stack, 'services');
  assert.deepEqual(stack, ['home', 'services']);
  stack = pushViewHistoryStack(stack, 'home');
  assert.deepEqual(stack, ['home']);
});

test('shouldSkipSplashAnimation honors explicit opt-out flags only', () => {
  assert.equal(shouldSkipSplashAnimation(''), false);
  assert.equal(shouldSkipSplashAnimation('?nosplash=1'), true);
  assert.equal(shouldSkipSplashAnimation('?autostart=1'), true);
});

test('readInAppHistoryDepth and canNavigateBackInsideApp prevent exiting app to external pages', () => {
  assert.equal(readInAppHistoryDepth(null), null);
  assert.equal(readInAppHistoryDepth({ external: true }), null);
  assert.equal(canNavigateBackInsideApp(0, null), false);
  assert.equal(canNavigateBackInsideApp(0, { gdApp: true, gdDepth: 0, gdView: 'services' }), false);

  assert.equal(readInAppHistoryDepth({ gdApp: true, gdDepth: 2 }), 2);
  assert.equal(canNavigateBackInsideApp(1, { gdApp: true, gdDepth: 1 }), true);
  assert.equal(canNavigateBackInsideApp(0, { gdApp: true, gdDepth: 2 }), true);
});

test('resolvePoppedAppView prefers exact gdView from popped browser history state', () => {
  assert.equal(
    resolvePoppedAppView({ gdApp: true, gdDepth: 1, gdView: 'profile' }, 'home'),
    'profile'
  );
  assert.equal(
    resolvePoppedAppView({ gdApp: true, gdDepth: 2, gdView: 'order-form' }, 'services'),
    'order-form'
  );
  assert.equal(resolvePoppedAppView(null, 'my-orders'), 'my-orders');
});

test('resolveNavigationHistoryTransition replaces overlay entry when navigating from open drawer or modal', () => {
  assert.deepEqual(resolveNavigationHistoryTransition(1, 'push'), {
    mode: 'replace',
    consumedOverlayDepth: 1,
  });
  assert.deepEqual(resolveNavigationHistoryTransition(0, 'push'), {
    mode: 'push',
    consumedOverlayDepth: 0,
  });
  assert.deepEqual(resolveNavigationHistoryTransition(1, 'none'), {
    mode: 'none',
    consumedOverlayDepth: 0,
  });
});

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test('buildRootHomeUrl resets path and hash while preserving query params', () => {
  assert.equal(buildRootHomeUrl(''), '/');
  assert.equal(buildRootHomeUrl('?autostart=1'), '/?autostart=1');
  assert.equal(buildRootHomeUrl('invalid'), '/');
  assert.equal(normalizeAppBasePath('./'), '/');
  assert.equal(normalizeAppBasePath('/GURUDEV-CREATOR-STUDIO/'), '/GURUDEV-CREATOR-STUDIO/');
  assert.equal(normalizeAppBasePath('/GURUDEV-CREATOR-STUDIO'), '/GURUDEV-CREATOR-STUDIO/');
  assert.equal(
    buildRootHomeUrl('?autostart=1', '/GURUDEV-CREATOR-STUDIO/'),
    '/GURUDEV-CREATOR-STUDIO/?autostart=1'
  );
});

test('resolveInitialBootView preserves GitHub Pages basePath on load and refresh', () => {
  const storage = createMemoryStorage();
  assert.deepEqual(
    resolveInitialBootView({
      pathname: '/GURUDEV-CREATOR-STUDIO/',
      hash: '',
      search: '',
      basePath: '/GURUDEV-CREATOR-STUDIO/',
      storage,
    }),
    {
      initialView: 'home',
      shouldNormalizeUrl: false,
      targetUrl: '/GURUDEV-CREATOR-STUDIO/',
    }
  );
  assert.deepEqual(
    resolveInitialBootView({
      pathname: '/GURUDEV-CREATOR-STUDIO/',
      hash: '#confirm',
      search: '',
      basePath: '/GURUDEV-CREATOR-STUDIO/',
      storage,
    }),
    {
      initialView: 'home',
      shouldNormalizeUrl: true,
      targetUrl: '/GURUDEV-CREATOR-STUDIO/',
    }
  );
});

test('resolveInitialBootView always lands on home (/) for direct internal URLs and page refreshes', () => {
  const storage = createMemoryStorage();

  assert.deepEqual(
    resolveInitialBootView({ pathname: '/', hash: '', search: '', storage }),
    { initialView: 'home', shouldNormalizeUrl: false, targetUrl: '/' }
  );

  for (const [pathname, hash] of [
    ['/admin', ''],
    ['/', '#admin'],
    ['/', '#order'],
    ['/', '#services'],
    ['/', '#payment'],
    ['/', '#my-orders'],
    ['/', '#profile'],
    ['/unknown-path', '#about'],
  ]) {
    assert.deepEqual(
      resolveInitialBootView({ pathname, hash, search: '?autostart=1', storage }),
      {
        initialView: 'home',
        shouldNormalizeUrl: true,
        targetUrl: '/?autostart=1',
      }
    );
  }
});

test('resolveInitialBootView opens my-orders only for explicit valid ?track=GD-... links', () => {
  const storage = createMemoryStorage();
  assert.deepEqual(
    resolveInitialBootView({ pathname: '/', hash: '', search: '?track=GD-261218-1234', storage }),
    { initialView: 'my-orders', shouldNormalizeUrl: true, targetUrl: '/?track=GD-261218-1234#my-orders' }
  );
  assert.deepEqual(
    resolveInitialBootView({ pathname: '/', hash: '', search: '?orderId=gd-261218-5678', storage }),
    { initialView: 'my-orders', shouldNormalizeUrl: true, targetUrl: '/?orderId=gd-261218-5678#my-orders' }
  );
  assert.deepEqual(
    resolveInitialBootView({ pathname: '/', hash: '', search: '?track=invalid', storage }),
    { initialView: 'home', shouldNormalizeUrl: false, targetUrl: '/?track=invalid' }
  );
});

test('pending OAuth redirect flag is one-time and expires safely so refreshes return to home', () => {
  const storage = createMemoryStorage();
  const t0 = 1_700_000_000_000;

  markPendingOAuthReturnView('admin', storage, t0);
  const firstBoot = resolveInitialBootView({
    pathname: '/',
    hash: '',
    search: '',
    storage,
    now: t0 + 15_000,
  });
  assert.deepEqual(firstBoot, {
    initialView: 'admin',
    shouldNormalizeUrl: true,
    targetUrl: '/#admin',
  });

  // Immediate refresh after consuming OAuth redirect must return to home
  const secondBoot = resolveInitialBootView({
    pathname: '/',
    hash: '#admin',
    search: '',
    storage,
    now: t0 + 16_000,
  });
  assert.deepEqual(secondBoot, {
    initialView: 'home',
    shouldNormalizeUrl: true,
    targetUrl: '/',
  });

  // Expired flag is ignored
  markPendingOAuthReturnView('profile', storage, t0);
  assert.equal(consumePendingOAuthReturnView(storage, t0 + 10 * 60 * 1000), null);
});

test('isInAppHistoryState validates gdApp history entries accurately', () => {
  assert.equal(isInAppHistoryState(null), false);
  assert.equal(isInAppHistoryState(undefined), false);
  assert.equal(isInAppHistoryState({}), false);
  assert.equal(isInAppHistoryState({ gdApp: false }), false);
  assert.equal(isInAppHistoryState({ gdApp: true, gdDepth: 0, gdView: 'home' }), true);
});

test('resolveSafeHistoryView blocks confirm and stale post-submission order/payment pages', () => {
  assert.equal(
    resolveSafeHistoryView({ targetView: 'confirm', stateOrderEpoch: 1, currentOrderEpoch: 1 }),
    'home'
  );
  assert.equal(
    resolveSafeHistoryView({ targetView: 'order-form', stateOrderEpoch: 0, currentOrderEpoch: 1 }),
    'home'
  );
  assert.equal(
    resolveSafeHistoryView({ targetView: 'payment', stateOrderEpoch: 0, currentOrderEpoch: 1 }),
    'home'
  );
  assert.equal(
    resolveSafeHistoryView({ targetView: 'order-form', stateOrderEpoch: 1, currentOrderEpoch: 1 }),
    'order-form'
  );
  assert.equal(
    resolveSafeHistoryView({ targetView: 'my-orders', stateOrderEpoch: 0, currentOrderEpoch: 2 }),
    'my-orders'
  );
});

test('resolveReopenResetView always returns home for customer views and preserves admin', () => {
  assert.equal(resolveReopenResetView('confirm'), 'home');
  assert.equal(resolveReopenResetView('order-form'), 'home');
  assert.equal(resolveReopenResetView('payment'), 'home');
  assert.equal(resolveReopenResetView('services'), 'home');
  assert.equal(resolveReopenResetView('my-orders'), 'home');
  assert.equal(resolveReopenResetView('admin'), 'admin');
});

test('service-detail hash and parent back flow work cleanly', () => {
  assert.equal(parseAppViewFromLocation('/', '#service/ig-reel-edit'), 'service-detail');
  assert.equal(getHashForAppView('service-detail'), '#service');
  assert.equal(
    getParentBackView({ activeView: 'service-detail', hasCategoryContext: true }),
    'services'
  );
  assert.equal(
    getParentBackView({ activeView: 'service-detail', hasCategoryContext: false }),
    'home'
  );
  assert.equal(
    getParentBackView({
      activeView: 'order-form',
      hasCategoryContext: true,
      viewStack: ['home', 'order-form'],
    }),
    'home'
  );
  assert.equal(
    getParentBackView({
      activeView: 'payment',
      viewStack: ['home', 'services', 'service-detail', 'order-form', 'payment'],
    }),
    'order-form'
  );
  assert.equal(
    getParentBackView({
      activeView: 'admin',
      viewStack: ['home', 'profile', 'admin'],
    }),
    'profile'
  );
  assert.equal(
    getParentBackView({
      activeView: 'gmail',
      viewStack: ['home', 'gmail'],
    }),
    'home'
  );
});

test('full multi-step forward and backward stack traversal never loops', () => {
  let stack = pushViewHistoryStack(['home'], 'services');
  stack = pushViewHistoryStack(stack, 'service-detail');
  stack = pushViewHistoryStack(stack, 'order-form');
  stack = pushViewHistoryStack(stack, 'payment');
  assert.deepEqual(stack, [
    'home',
    'services',
    'service-detail',
    'order-form',
    'payment',
  ]);
  // Stepping back from payment -> order-form -> service-detail -> services -> home
  stack = pushViewHistoryStack(stack, 'order-form');
  assert.deepEqual(stack, ['home', 'services', 'service-detail', 'order-form']);
  stack = pushViewHistoryStack(stack, 'service-detail');
  assert.deepEqual(stack, ['home', 'services', 'service-detail']);
  stack = pushViewHistoryStack(stack, 'services');
  assert.deepEqual(stack, ['home', 'services']);
  stack = pushViewHistoryStack(stack, 'home');
  assert.deepEqual(stack, ['home']);
});

test('legacy #packages hashes safely resolve to services or service-detail and order-form steps back to service-detail', () => {
  assert.equal(parseAppViewFromLocation('/', '#packages'), 'services');
  assert.equal(parseAppViewFromLocation('/', '#packages/ig-reel-edit'), 'service-detail');
  assert.equal(
    getParentBackView({
      activeView: 'order-form',
      hasCategoryContext: true,
      viewStack: ['home', 'services', 'service-detail', 'order-form'],
    }),
    'service-detail'
  );
});

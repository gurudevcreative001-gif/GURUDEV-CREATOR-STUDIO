import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canNavigateBackInsideApp,
  getHashForAppView,
  getParentBackView,
  parseAppViewFromLocation,
  pushViewHistoryStack,
  readInAppHistoryDepth,
  resolveNavigationHistoryTransition,
  resolvePoppedAppView,
  resolveTopOverlayToClose,
  shouldSkipSplashAnimation,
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
      drawerOpen: true,
      serviceDetailOpen: true,
      notificationsOpen: true,
      whatsappPanelOpen: true,
    }),
    'logoutConfirm'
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


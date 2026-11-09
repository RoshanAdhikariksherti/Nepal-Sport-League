import { routes } from './use-app-navigation';

describe('use-app-navigation routing table', () => {
  it('defines valid routes for all registered screen keys', () => {
    const keys = Object.keys(routes);
    expect(keys.length).toBeGreaterThanOrEqual(80);

    for (const [screenKey, route] of Object.entries(routes)) {
      expect(typeof route).toBe('string');
      expect(route.startsWith('/')).toBe(true);
      expect(screenKey.trim().length).toBeGreaterThan(0);
    }
  });

  it('includes key profile, player, and auth routes', () => {
    expect(routes.PlayerProfile).toBe('/playerprofilescreen');
    expect(routes.EditUserProfile).toBe('/edituserprofilescreen');
    expect(routes.SetupProfile).toBe('/setupprofilescreen');
    expect(routes.SinglePlayerProfile).toBe('/singleplayerprofilescreen');
    expect(routes.UserProfile).toBe('/(tabs)/profile');
    expect(routes.Login).toBe('/auth/login');
    expect(routes.SignUp).toBe('/auth/signup');
    expect(routes.Home).toBe('/(tabs)/home');
    expect(routes.AdminReports).toBe('/adminreportsscreen');
    expect(routes.ManageGrounds).toBe('/managegroundsscreen');
  });

  it('verifies that each route pattern adheres to standard Expo Router paths', () => {
    for (const route of Object.values(routes)) {
      expect(route).toMatch(/^\/(\([a-zA-Z0-9_-]+\)\/)?[a-zA-Z0-9_\-\/]+$/);
    }
  });
});

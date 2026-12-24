// Where LAP SSO (/sso) sends a user after they pick a Program + Role.
//
// Mirrors the in-app login routing (src/hooks/useAccountSwitch.ts), so a user
// lands on the same page whichever way they sign in.
//
// Routes are paths inside the admin app (pushed with the current locale).
//
// Keys are matched case-insensitively:
//   program -> tenantName
//   role    -> roleName; '*' is the route for any other role of that program.
// Lookup order: tenant params.uiConfig.ssoRoleRoutes -> program entry below
// -> DEFAULT_SSO_ROLE_ROUTES.
//
// To support a new program, add an entry here, or set the same shape on the
// tenant itself as params.uiConfig.ssoRoleRoutes (that takes precedence).
// Which roles appear at all is still decided per host by
// libs/shared-lib-v2/src/SwitchAccount/SwitchAccount.config.ts.

export type SsoRoleRoutes = Record<string, string>;

const SECOND_CHANCE_ROUTES: SsoRoleRoutes = {
  'Central Lead': '/programs',
  'State Lead': '/centers',
  'Content creator': '/course-planner',
  'Content reviewer': '/course-planner',
};

export const SSO_ROLE_ROUTES: Record<string, SsoRoleRoutes> = {
  'Second Chance Program': SECOND_CHANCE_ROUTES,
  Pathways: SECOND_CHANCE_ROUTES,
  'Vocational Training': {
    'State Lead': '/user-leader',
    'Central Lead': '/user-leader',
  },
  Pragyanpath: { 'Central Lead': '/youth' },
  'Camp to Club': { 'Central Lead': '/learners' },
};

// Any program/role not matched above (in-app sends content roles of other
// programs to /faqs).
export const DEFAULT_SSO_ROLE_ROUTES: SsoRoleRoutes = { '*': '/faqs' };

const findKey = (map: Record<string, any> | undefined, key?: string) => {
  const wanted = key?.trim().toLowerCase();
  if (!map || !wanted) return undefined;
  const match = Object.keys(map).find((k) => k.trim().toLowerCase() === wanted);
  return match ? map[match] : undefined;
};

const pickRoute = (routes: unknown, roleName: string): string | null => {
  if (!routes || typeof routes !== 'object') return null;
  const route =
    findKey(routes as SsoRoleRoutes, roleName) ?? (routes as SsoRoleRoutes)['*'];
  return typeof route === 'string' && route.startsWith('/') ? route : null;
};

export const resolveSsoRoute = (tenant: any, roleName?: string): string | null => {
  if (!tenant || !roleName) return null;
  return (
    pickRoute(tenant?.params?.uiConfig?.ssoRoleRoutes, roleName) ??
    pickRoute(findKey(SSO_ROLE_ROUTES, tenant?.tenantName), roleName) ??
    pickRoute(DEFAULT_SSO_ROLE_ROUTES, roleName)
  );
};

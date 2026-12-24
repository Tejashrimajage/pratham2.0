// Where SSO (/youthnet/sso) sends a user after they pick a Program + Role.
//
// Mirrors the in-app login routing (apps/teachers/src/pages/login.tsx), so a
// user lands on the same page whichever way they sign in.
//
// Routes are host-root paths (what the browser shows): '/teacher' is the SCP
// teacher app, '/youthnet/...' is this MFE.
//
// Keys are matched case-insensitively:
//   program -> tenantName (or tenantType in SSO_TENANT_TYPE_ROUTES)
//   role    -> roleName; '*' is the route for any other role of that program.
// A role with no route is not offered in the SSO role dialog.
//
// To support a new program, add an entry here, or set the same shape on the
// tenant itself as params.uiConfig.ssoRoleRoutes (that takes precedence).
// Which roles appear at all is still decided per host by
// libs/shared-lib-v2/src/SwitchAccount/SwitchAccount.config.ts.

export type SsoRoleRoutes = Record<string, string>;

export const SSO_ROLE_ROUTES: Record<string, SsoRoleRoutes> = {
  'Second Chance Program': { '*': '/teacher' },
  Pathways: { '*': '/teacher' },
  'Vocational Training': { '*': '/youthnet' },
  'Summer Camp': { '*': '/youthnet/individual-volunteer' },
  Pragyanpath: {
    Lead: '/youthnet/manager-dashboard',
    '*': '/youthnet',
  },
};

// Fallback by tenantType, for programs not listed above.
export const SSO_TENANT_TYPE_ROUTES: Record<string, SsoRoleRoutes> = {
  VolunteerOnboarding: { Lead: '/youthnet/individual-volunteer' },
};

const findKey = (map: Record<string, any> | undefined, key?: string) => {
  const wanted = key?.trim().toLowerCase();
  if (!map || !wanted) return undefined;
  const match = Object.keys(map).find((k) => k.trim().toLowerCase() === wanted);
  return match ? map[match] : undefined;
};

const pickRoute = (routes: unknown, roleName: string): string | null => {
  if (!routes || typeof routes !== 'object') return null;
  const route = findKey(routes as SsoRoleRoutes, roleName) ?? (routes as SsoRoleRoutes)['*'];
  return typeof route === 'string' && route.startsWith('/') ? route : null;
};

export const resolveSsoRoute = (tenant: any, roleName?: string): string | null => {
  if (!tenant || !roleName) return null;
  return (
    pickRoute(tenant?.params?.uiConfig?.ssoRoleRoutes, roleName) ??
    pickRoute(findKey(SSO_ROLE_ROUTES, tenant?.tenantName), roleName) ??
    pickRoute(findKey(SSO_TENANT_TYPE_ROUTES, tenant?.tenantType), roleName)
  );
};

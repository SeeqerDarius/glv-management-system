import type { NextAuthConfig } from "next-auth";

const privilegedRoutes = [
  { route: "/customers", permission: "MANAGE_CUSTOMERS" },
  { route: "/accounts", permission: "MANAGE_ACCOUNTS" },
  { route: "/payments", permission: "MANAGE_PAYMENTS" },
  { route: "/staff", permission: "VIEW_STAFF" },
  { route: "/products", permission: "MANAGE_PRODUCTS" },
  { route: "/inventory", permission: "MANAGE_PRODUCTS" },
  { route: "/credits", permission: "MANAGE_PAYMENTS" },
  { route: "/reports", permission: "VIEW_REPORTS" },
  { route: "/audit-logs", permission: "VIEW_AUDIT_LOGS" },
] as const;
const staffAllowedRoutes = [
  "/dashboard",
  "/activity",
  "/accounts",
  "/customers",
  "/payments",
  "/profile",
  "/settings",
  "/change-password",
];
const twoFactorSetupRoute = "/security/2fa";

export const authConfig = {
  pages: {
    signIn: "/login",
  },
  callbacks: {
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      const isLoggedIn = Boolean(auth?.user?.role);
      const mustChangePassword = auth?.user?.mustChangePassword === true;

      if (pathname === "/login" && isLoggedIn) {
        if (mustChangePassword) {
          return true;
        }

        return Response.redirect(new URL("/dashboard", request.nextUrl));
      }

      if (
        isLoggedIn &&
        mustChangePassword &&
        pathname !== "/change-password"
      ) {
        return Response.redirect(new URL("/change-password", request.nextUrl));
      }

      if (!isLoggedIn) {
        return false;
      }

      const role = auth?.user?.role;
      const isAdminUser = role === "ADMIN" || role === "SUPER_ADMIN";
      const twoFactorEnabled = auth?.user?.twoFactorEnabled === true;

      if (!mustChangePassword && pathname === "/change-password") {
        return Response.redirect(new URL("/dashboard", request.nextUrl));
      }

      if (
        !mustChangePassword &&
        isAdminUser &&
        !twoFactorEnabled &&
        !pathname.startsWith(twoFactorSetupRoute)
      ) {
        return Response.redirect(new URL(twoFactorSetupRoute, request.nextUrl));
      }

      const privilegedRoute = privilegedRoutes.find(({ route }) =>
        pathname.startsWith(route)
      );

      if (
        role !== "STAFF" &&
        role !== "ADMIN" &&
        role !== "SUPER_ADMIN"
      ) {
        return Response.redirect(new URL("/login", request.nextUrl));
      }

      if (
        role === "STAFF" &&
        !staffAllowedRoutes.some((route) => pathname.startsWith(route)) &&
        (!privilegedRoute || !auth?.user?.permissions?.includes(privilegedRoute.permission))
      ) {
        return Response.redirect(new URL("/dashboard", request.nextUrl));
      }

      if (
        role === "ADMIN" &&
        privilegedRoute &&
        !auth?.user?.permissions?.includes(privilegedRoute.permission)
      ) {
        return Response.redirect(new URL("/dashboard", request.nextUrl));
      }

      return true;
    },
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.permissions = user.permissions ?? [];
        token.staffId = user.staffId;
        token.mustChangePassword = user.mustChangePassword;
        token.twoFactorEnabled = user.twoFactorEnabled;
      }

      return token;
    },
    session({ session, token }) {
      if (session.user) {
        if (typeof token.id === "string") {
          session.user.id = token.id;
        }

        if (
          token.role === "ADMIN" ||
          token.role === "SUPER_ADMIN" ||
          token.role === "STAFF"
        ) {
          session.user.role = token.role;
        }

        session.user.permissions = Array.isArray(token.permissions)
          ? token.permissions
          : [];

        session.user.staffId =
          typeof token.staffId === "string" ? token.staffId : null;
        session.user.mustChangePassword =
          typeof token.mustChangePassword === "boolean"
            ? token.mustChangePassword
            : undefined;
        session.user.twoFactorEnabled =
          typeof token.twoFactorEnabled === "boolean"
            ? token.twoFactorEnabled
            : undefined;
      }

      return session;
    },
  },
  providers: [],
} satisfies NextAuthConfig;

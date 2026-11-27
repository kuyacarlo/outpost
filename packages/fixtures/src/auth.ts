import type { Session, User } from "./types.js";

export const users: User[] = [
  {
    id: "u-admin",
    username: "admin",
    displayName: "[USER NAME]",
    role: "admin",
    status: "active",
    createdAt: "2026-08-02T09:14:00Z",
    lastLoginAt: "2026-11-27T10:12:00Z",
  },
  {
    id: "u-owner",
    username: "pi.reyes",
    displayName: "[PI NAME]",
    role: "owner",
    status: "active",
    createdAt: "2026-08-05T14:30:00Z",
    lastLoginAt: "2026-11-26T16:45:00Z",
  },
  {
    id: "u-editor",
    username: "ana",
    displayName: "Ana [SURNAME]",
    role: "editor",
    status: "active",
    createdAt: "2026-09-11T08:02:00Z",
    lastLoginAt: "2026-11-27T09:58:00Z",
  },
  {
    id: "u-viewer",
    username: "research.assistant",
    displayName: "[RESEARCH ASSISTANT]",
    role: "viewer",
    status: "disabled",
    createdAt: "2026-10-01T11:20:00Z",
    lastLoginAt: "2026-11-10T13:05:00Z",
  },
];

export const sessions: Session[] = [
  {
    id: "sess-current",
    userId: "u-admin",
    createdAt: "2026-11-27T10:12:00Z",
    expiresAt: "2026-11-28T10:12:00Z",
    ip: "192.168.1.24",
    userAgent: "Firefox/144",
    current: true,
  },
  {
    id: "sess-laptop",
    userId: "u-editor",
    createdAt: "2026-11-26T18:40:00Z",
    expiresAt: "2026-11-27T18:40:00Z",
    ip: "192.168.1.57",
    userAgent: "Chromium/141",
    current: false,
  },
];

export const loginSuccess = {
  ok: true as const,
  user: users[0],
  session: sessions[0],
  redirect: "/overview",
};

export const loginFailure = {
  ok: false as const,
  error: "invalid_credentials" as const,
  message: "Wrong username or password.",
};

export const loginLockedOut = {
  ok: false as const,
  error: "locked_out" as const,
  message:
    "Too many attempts for this account. Try again in 15 minutes, or ask an admin for a reset code.",
  retryAfterSeconds: 900,
};

export const passwordResetByCode = {
  code: "Q7K-2M9",
  issuedBy: "u-admin",
  issuedAt: "2026-11-27T09:00:00Z",
  expiresAt: "2026-11-28T09:00:00Z",
  singleUse: true,
  request: { username: "research.assistant", newPassword: "[NEW PASSWORD]" },
  success: {
    ok: true as const,
    message: "Password updated. Sign in with the new password.",
  },
  failure: {
    ok: false as const,
    error: "invalid_code" as const,
    message: "That code is expired or already used.",
  },
};

export const firstBootAdmin = {
  hasUsers: false,
  copy: "This node has no users yet. The first account becomes the admin.",
  request: { username: "[USERNAME]", password: "[PASSWORD]", confirm: "[PASSWORD]" },
  success: {
    ok: true as const,
    user: { role: "admin" as const },
    redirect: "/welcome",
  },
};

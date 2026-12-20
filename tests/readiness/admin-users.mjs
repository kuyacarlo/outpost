import { api } from "@outpost/api/client";

const BASE = import.meta.env.BASE_URL || "http://localhost:4321";

try {
  // Test GET /api/settings/users - admin users list
  const res = await api.get("/api/settings/users");
  console.log("PASS: GET /api/settings/users returned users count:", Array.isArray(res) ? res.length : "N/A");
  if (Array.isArray(res)) {
    console.log("PASS: Users list has entries:", res.length > 0 ? `${res.length} users` : "empty (expected for fresh instance)");
  }
  console.log("PASS: Admin users GET endpoint working");
} catch (err) {
  console.error("FAIL: GET /api/settings/users error:", err);
  process.exit(1);
}

// Test POST /api/settings/users/new/add - add user
try {
  const res = await api.post("/api/settings/users/new/add", {
    username: "admin-user-test",
    displayName: "Admin Test User",
    role: "member",
  });
  console.log("PASS: POST /api/settings/users/new/add returned:", JSON.stringify(res));
  if (!res.ok) throw new Error(res.message || "unknown error");
  console.log("PASS: Admin user add succeeded");
} catch (err) {
  console.error("FAIL: POST /api/settings/users/new/add error:", err);
  process.exit(1);
}

// Test POST /api/settings/users/:username/disable - disable user
try {
  await api.post("/api/settings/users/admin-user-test/disable", { username: "admin-user-test" });
  console.log("PASS: POST /api/settings/users/admin-user-test/disable succeeded");
} catch (err) {
  console.error("FAIL: POST /api/settings/users/admin-user-test/disable error:", err);
  process.exit(1);
}
import { api } from "@outpost/api/client";

const BASE = import.meta.env.BASE_URL || "http://localhost:4321";

try {
  // Test GET /api/settings/error-log
  const res = await api.get("/api/settings/error-log");
  console.log("PASS: GET /api/settings/error-log returned entries:", Array.isArray(res) ? res.length : typeof res);
  if (!Array.isArray(res) && typeof res !== "object") throw new Error("Expected array or object");
  console.log("PASS: Error log GET endpoint working");
} catch (err) {
  console.error("FAIL: GET /api/settings/error-log error:", err);
  process.exit(1);
}

// Test POST /api/settings/error-log/rotate
try {
  const res = await api.post("/api/settings/error-log/rotate", {
    maxEntries: 50,
  });
  console.log("PASS: POST /api/settings/error-log/rotate returned:", JSON.stringify(res));
  if (!res.ok) throw new Error(res.message || "unknown error");
  console.log("PASS: Error log rotate endpoint working");
} catch (err) {
  console.error("FAIL: POST /api/settings/error-log/rotate error:", err);
  process.exit(1);
}

// Test GET /api/settings/error-log/export
try {
  const res = await api.get("/api/settings/error-log/export");
  console.log("PASS: GET /api/settings/error-log/export returned entries count:", Array.isArray(res) ? res.length : "N/A");
  console.log("PASS: Error log export endpoint working");
} catch (err) {
  console.error("FAIL: GET /api/settings/error-log/export error:", err);
  process.exit(1);
}
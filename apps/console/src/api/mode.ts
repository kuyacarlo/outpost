// Backend mode flag: true when the real Go backend answered /api/healthz at
// boot and MSW mocks are NOT active.

let real = false;

export function setBackendReal(value: boolean): void {
  real = value;
}

export function backendIsReal(): boolean {
  return real;
}

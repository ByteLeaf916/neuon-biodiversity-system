const codePattern = /^[A-Za-z0-9-]{1,40}$/;
const prefix = "neuon:demo:species:";

export function createDemoQrPayload(code: string): string {
  if (!codePattern.test(code)) throw new Error("Invalid demo species code");
  return `${prefix}${code}`;
}

export function parseDemoQrPayload(payload: string): string | null {
  if (!payload.startsWith(prefix)) return null;
  const code = payload.slice(prefix.length);
  return codePattern.test(code) ? code : null;
}

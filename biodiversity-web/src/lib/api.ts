export const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:3000/api";

export type Role = { key: string; name: string };
export type User = { id: number; email: string; displayName: string; role: Role };
export type Session = { accessToken: string; user: User };

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function requestJson<T>(path: string, accessToken?: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...init.headers,
    },
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : {};
  if (!response.ok) throw new ApiError(body.error?.message || "Request failed", response.status);
  return body as T;
}

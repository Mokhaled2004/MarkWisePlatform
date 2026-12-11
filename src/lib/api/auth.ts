export interface AuthUser {
  id: string;
  email?: string | null;
  full_name: string;
  role: "student" | "teacher" | "parent" | "admin";
  class_name?: string | null;
  teacher_code?: string | null;
  avatar_url?: string | null;
  credits: number;
  phone_number?: string | null;
  candidate_number?: string | null;
  school_id?: string | null;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: AuthUser;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterData {
  full_name: string;
  email?: string;
  password: string;
  role: "student" | "teacher" | "parent";
  phone_number?: string;
  class_name?: string;
  school_id?: string;
}

// Platform-native authentication endpoints (hosted directly in Next.js)
async function platformApiRequest<T>(endpoint: string, body: unknown): Promise<T> {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const errorMsg = data?.detail || `Authentication failed with status ${res.status}`;
    throw new Error(errorMsg);
  }

  return data as T;
}

export async function loginApi(credentials: LoginCredentials): Promise<AuthResponse> {
  const result = await platformApiRequest<AuthResponse>("/api/auth/login", credentials);
  saveSession(result);
  return result;
}

export async function registerApi(data: RegisterData): Promise<AuthResponse> {
  const result = await platformApiRequest<AuthResponse>("/api/auth/register", data);
  saveSession(result);
  return result;
}

export function saveSession(response: AuthResponse) {
  if (typeof window !== "undefined") {
    localStorage.setItem("access_token", response.access_token);
    localStorage.setItem("refresh_token", response.refresh_token);
    localStorage.setItem("markwise_user", JSON.stringify(response.user));
  }
}

export function clearSession() {
  if (typeof window !== "undefined") {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    localStorage.removeItem("markwise_user");
    localStorage.removeItem("markwise_active_cohort");
    localStorage.removeItem("markwise_stamp_config_v1");
    localStorage.removeItem("markwise_stamp_config_v2");
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith("markwise_active_cohort_")) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
      sessionStorage.clear();
    } catch {
      // ignore storage errors
    }
  }
}

export function getStoredUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  const user = localStorage.getItem("markwise_user");
  if (!user) return null;
  try {
    return JSON.parse(user);
  } catch {
    return null;
  }
}

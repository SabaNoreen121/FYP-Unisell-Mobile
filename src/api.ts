export type MobileUser = {
  email: string;
  role: string;
  tenant_name?: string;
};

export type Order = {
  id: string;
  order_number?: string | number;
  external_id?: string;
  company_name?: string | null;
  status?: string;
  total?: number;
  currency?: string;
  created_at?: string;
};

export type Dashboard = {
  summary: {
    total_orders: number;
    total_products: number;
    orders_last_30_days: number;
    revenue_this_month: number;
  };
  recent_orders: Order[];
};

type LoginResponse = {
  token?: string;
  user?: MobileUser;
  error?: string;
};

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ?? '';

async function request<T>(path: string, token?: string, body?: unknown): Promise<T> {
  if (!API_BASE_URL) {
    throw new Error(
      'Set EXPO_PUBLIC_API_URL to your UniSell backend URL. On a phone, use your server address—not localhost.'
    );
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not connect to UniSell at ${API_BASE_URL}: ${detail}`);
  }

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed (${response.status})`;
    throw new ApiError(message, response.status);
  }
  if (data === null) throw new Error('The UniSell server returned an invalid response.');
  return data as T;
}

export async function login(email: string, password: string): Promise<{ token: string; user: MobileUser }> {
  const result = await request<LoginResponse>('/api/auth/login', undefined, { email, password });
  if (!result.token || !result.user || !result.user.email || !result.user.role) {
    throw new Error('The sign-in response was incomplete. Please try again.');
  }
  return { token: result.token, user: result.user };
}

export function getDashboard(token: string): Promise<Dashboard> {
  return request<Dashboard>('/api/tenant/dashboard/analytics', token);
}

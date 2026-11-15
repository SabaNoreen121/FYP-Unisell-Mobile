export type MobileUser = {
  email: string;
  role: string;
  tenant_name?: string;
  name?: string;
  isSuperadmin?: boolean;
};

export type Order = {
  id: string;
  order_number?: string | number;
  external_id?: string;
  email?: string;
  company_name?: string | null;
  status?: string;
  total?: number;
  currency?: string;
  created_at?: string;
};

export type Dashboard = {
  orders_by_day?: { date: string; count: number }[];
  revenue_by_month?: { month: string; label: string; revenue: number }[];
  orders_in_range?: Order[];
  range_summary?: {
    total_orders: number;
    total_revenue: number;
    average_order_value: number;
  };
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

export type Company = {
  id: string;
  name: string;
  address?: { address1?: string; city?: string; postal_code?: string; country_code?: string };
};

export type Product = {
  id: string;
  company_id?: string | null;
  title: string;
  sku?: string | null;
  product_type?: string | null;
  price?: number | null;
  quantity?: number;
  status?: string;
  description?: string;
  company_name?: string | null;
  variants?: { id?: string; sku?: string; title?: string; inventory_quantity?: number }[];
};

export type InventoryRow = {
  product_id: string;
  title: string;
  sku?: string;
  quantity: number;
  allocated?: number;
};

export type TenantRow = {
  id: string;
  tenant_name: string;
  email: string;
  status: string;
  created_at?: string;
};

export type WorkspaceOrder = Order & {
  address?: { address1?: string; city?: string; postal_code?: string; country_code?: string };
};

export type Consignment = {
  id: string;
  order_id: string;
  tracking_number: string;
  carrier_name?: string;
  carrier_service_name?: string;
  status?: string;
  tracking_url?: string | null;
};

export type CompanyIntegration = {
  id: string;
  company_id: string;
  integration_id?: string;
  integration_slug?: string;
  company_name?: string;
  integration_name?: string;
  credentials?: Record<string, unknown>;
  status?: number;
  features?: string[];
};

export type IntegrationOption = {
  id: string;
  name: string;
  slug: string;
  credentials_schema: { key: string; label: string; type: string; required?: boolean; placeholder?: string }[];
};

export type CarrierIntegration = {
  id: string;
  carrier_id: string;
  carrier_name?: string;
  credentials?: Record<string, unknown>;
  credentials_schema?: { key: string; label: string; type: string; required?: boolean; placeholder?: string }[];
  status?: number;
};

export type CarrierOption = {
  id: string;
  name: string;
  slug: string;
  credentials_schema: { key: string; label: string; type: string; required?: boolean; placeholder?: string }[];
};

export type CarrierServiceOption = {
  id: string;
  carrier_id: string;
  name: string;
  code: string;
};

export type CarrierServiceLink = {
  id: string;
  carrier_integration_id: string;
  carrier_service_id: string;
  carrier_service_name?: string;
  carrier_service_code?: string;
};

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ||
  'https://fyp-backend-wm6v.onrender.com';

async function request<T>(
  path: string,
  token?: string,
  body?: unknown,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = body === undefined ? 'GET' : 'POST',
): Promise<T> {
  if (!API_BASE_URL) {
    throw new Error(
      'Set EXPO_PUBLIC_API_URL to your UniSell backend URL.'
    );
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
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

export function getDashboard(
  token: string,
  params?: { start_date?: string; end_date?: string; include_orders?: boolean },
): Promise<Dashboard> {
  const search = new URLSearchParams();
  if (params?.start_date) search.set('start_date', params.start_date);
  if (params?.end_date) search.set('end_date', params.end_date);
  if (params?.include_orders) search.set('include_orders', 'true');
  const query = search.toString();
  return request<Dashboard>(`/api/tenant/dashboard/analytics${query ? `?${query}` : ''}`, token);
}

export const mobileApi = {
  getOrders: (token: string) =>
    request<{ orders: WorkspaceOrder[] }>('/api/tenant/orders?sort=newest&limit=50&offset=0', token),
  dispatchOrder: (token: string, orderId: string) =>
    request<{ dispatched: number; errors: { order_id: string; error: string }[] }>(
      '/api/tenant/orders/dispatch',
      token,
      { order_ids: [orderId] },
    ),
  backfillOrderCompany: (token: string, company_id: string, source: string) =>
    request<{ updated: number }>('/api/tenant/orders/backfill-company', token, { company_id, source }),
  getProducts: (token: string) =>
    request<{ products: Product[] }>('/api/tenant/products?sort=newest&limit=50&offset=0', token),
  createProduct: (token: string, body: {
    title: string;
    sku?: string;
    price?: number;
    company_id?: string;
    product_type?: string;
    status?: string;
    description?: string;
  }) =>
    request<Product>('/api/tenant/products', token, body),
  updateProduct: (token: string, id: string, body: {
    title: string;
    sku?: string;
    price?: number;
    company_id?: string;
    product_type?: string;
    status?: string;
    description?: string;
  }) =>
    request<Product>(`/api/tenant/products/${encodeURIComponent(id)}`, token, body, 'PUT'),
  deleteProduct: (token: string, id: string) =>
    request<{ message: string }>(`/api/tenant/products/${encodeURIComponent(id)}`, token, undefined, 'DELETE'),
  pushProductToShopify: (token: string, id: string) =>
    request<Product>(`/api/tenant/products/${encodeURIComponent(id)}/push-to-shopify`, token, {}),
  getInventory: (token: string) =>
    request<{ inventory: InventoryRow[] }>('/api/tenant/inventory', token),
  updateInventory: (token: string, productId: string, quantity: number) =>
    request<{ quantity: number; allocated: number }>(
      `/api/tenant/inventory/${encodeURIComponent(productId)}`,
      token,
      { quantity },
      'PATCH',
    ),
  getCompanies: (token: string) =>
    request<{ companies: Company[] }>('/api/tenant/companies', token),
  createCompany: (token: string, body: {
    name: string;
    address1?: string;
    city?: string;
    postal_code?: string;
    country_code?: string;
  }) => request<Company>('/api/tenant/companies', token, body),
  updateCompany: (token: string, id: string, body: {
    name: string;
    address1?: string;
    city?: string;
    postal_code?: string;
    country_code?: string;
  }) => request<Company>(`/api/tenant/companies/${encodeURIComponent(id)}`, token, body, 'PUT'),
  deleteCompany: (token: string, id: string) =>
    request<{ message: string }>(`/api/tenant/companies/${encodeURIComponent(id)}`, token, undefined, 'DELETE'),
  getConsignments: (token: string) =>
    request<{ consignments: Consignment[] }>('/api/tenant/consignments?limit=50&offset=0', token),
  createConsignments: (token: string, order_ids: string[], carrier_integration_id: string, carrier_service_id: string) =>
    request<{ created: number; errors: { order_id: string; error: string }[] }>('/api/tenant/consignments', token, {
      order_ids, carrier_integration_id, carrier_service_id,
    }),
  getIntegrations: (token: string) =>
    request<{ integrations: IntegrationOption[] }>('/api/tenant/integrations', token),
  createCompanyIntegration: (
    token: string,
    body: { company_id: string; integration_id: string; credentials: Record<string, string>; status: number; features: string[] },
  ) => request<CompanyIntegration>('/api/tenant/company-integrations', token, body),
  getCompanyIntegrations: (token: string) =>
    request<{ company_integrations: CompanyIntegration[] }>('/api/tenant/company-integrations', token),
  updateCompanyIntegration: (token: string, id: string, status: number) =>
    request<CompanyIntegration>(`/api/tenant/company-integrations/${encodeURIComponent(id)}`, token, { status }, 'PUT'),
  deleteCompanyIntegration: (token: string, id: string) =>
    request<{ message: string }>(`/api/tenant/company-integrations/${encodeURIComponent(id)}`, token, undefined, 'DELETE'),
  getCarrierIntegrations: (token: string) =>
    request<{ carrier_integrations: CarrierIntegration[] }>('/api/tenant/carrier-integrations', token),
  getCarriers: (token: string) =>
    request<{ carriers: CarrierOption[] }>('/api/tenant/carriers', token),
  createCarrierIntegration: (
    token: string,
    body: { carrier_id: string; credentials: Record<string, string>; status: number },
  ) => request<CarrierIntegration>('/api/tenant/carrier-integrations', token, body),
  getCarrierServices: (token: string, carrierId?: string) =>
    request<{ carrier_services: CarrierServiceOption[] }>(
      `/api/tenant/carrier-services${carrierId ? `?carrier_id=${encodeURIComponent(carrierId)}` : ''}`,
      token,
    ),
  updateCarrierIntegration: (token: string, id: string, status: number) =>
    request<CarrierIntegration>(`/api/tenant/carrier-integrations/${encodeURIComponent(id)}`, token, { status }, 'PUT'),
  deleteCarrierIntegration: (token: string, id: string) =>
    request<{ message: string }>(`/api/tenant/carrier-integrations/${encodeURIComponent(id)}`, token, undefined, 'DELETE'),
  getCarrierIntegrationServices: (token: string) =>
    request<{ carrier_integration_services: CarrierServiceLink[] }>('/api/tenant/carrier-integration-services', token),
  deleteCarrierIntegrationService: (token: string, id: string) =>
    request<void>(`/api/tenant/carrier-integration-services/${encodeURIComponent(id)}`, token, undefined, 'DELETE'),
  createCarrierIntegrationService: (token: string, carrier_integration_id: string, carrier_service_id: string) =>
    request<CarrierServiceLink>('/api/tenant/carrier-integration-services', token, {
      carrier_integration_id, carrier_service_id,
    }),
  syncAll: (token: string) =>
    request<{
      products_imported: number;
      products_pushed?: number;
      orders_imported: number;
      inventory_synced: number;
      errors: { scope: string; error: string }[];
    }>('/api/tenant/sync', token, {}),
  getTenants: (token: string) =>
    request<TenantRow[]>('/api/auth/tenants', token),
  setTenantStatus: (token: string, id: string, action: 'approve' | 'reject') =>
    request<{ message: string }>(`/api/auth/tenants/${encodeURIComponent(id)}/${action}`, token, {}),
};

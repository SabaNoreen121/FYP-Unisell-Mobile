import { useCallback, useEffect, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SecureStore from 'expo-secure-store';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import {
  Outfit_400Regular,
  Outfit_500Medium,
  Outfit_600SemiBold,
  Outfit_700Bold,
  Outfit_800ExtraBold,
} from '@expo-google-fonts/outfit';
import {
  ApiError,
  type ActiveSession,
  type ProfileUpdate,
  type SupportContext,
  type SupportTicket,
  getDashboard,
  login,
  logout,
  mobileApi,
  type CarrierIntegration,
  type CarrierOption,
  type CarrierServiceLink,
  type CarrierServiceOption,
  type Company,
  type CompanyIntegration,
  type Consignment,
  type Dashboard,
  type DarazCategory,
  type DarazCategoryAttribute,
  type IntegrationOption,
  type InventoryRow,
  type MobileUser,
  type Product,
  type ProductVariant,
  type TenantRow,
  type WorkspaceOrder,
} from './src/api';
import { OrdersChartPanel, RevenueChartPanel } from './src/ReportCharts';

const TOKEN_KEY = 'unisell-token';
const USER_KEY = 'unisell-user';
const SESSION_EXPIRY_KEY = 'unisell-session-expires-at';
const THEME_KEY = 'unisell-theme';
const ACCENT_KEY = 'unisell-accent';
const TEXT_SCALE_KEY = 'unisell-text-scale';
const BRAND_COLOR = '#465fff';
const EXCEL_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
const MENU_ICONS: Partial<Record<Screen, { name: IconName; color: string }>> = {
  dashboard: { name: 'view-dashboard-outline', color: '#00b8a9' },
  reports: { name: 'chart-box-outline', color: '#00b8a9' },
  orders: { name: 'clipboard-list-outline', color: '#ff2d87' },
  consignments: { name: 'package-variant-closed', color: '#ff2d87' },
  products: { name: 'cube-outline', color: '#ff9800' },
  inventory: { name: 'warehouse', color: '#00a3d7' },
  companies: { name: 'office-building-outline', color: '#00a3d7' },
  'company-integrations': { name: 'connection', color: '#635bff' },
  'carrier-integrations': { name: 'connection', color: '#635bff' },
  'carrier-services': { name: 'power-plug-outline', color: '#635bff' },
  tenants: { name: 'account-multiple-outline', color: '#00b8a9' },
  profile: { name: 'account-circle-outline', color: BRAND_COLOR },
  settings: { name: 'cog-outline', color: '#635bff' },
  'help-support': { name: 'lifebuoy', color: '#635bff' },
};

const SECTION_ICONS: Record<string, Screen> = {
  Overview: 'dashboard',
  Orders: 'orders',
  Catalog: 'products',
  Setup: 'carrier-services',
  Administration: 'tenants',
};

function getStoredValue(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return Promise.resolve(window.sessionStorage.getItem(key));
  return SecureStore.getItemAsync(key);
}

function setStoredValue(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    window.sessionStorage.setItem(key, value);
    return Promise.resolve();
  }
  return SecureStore.setItemAsync(key, value);
}

function deleteStoredValue(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    window.sessionStorage.removeItem(key);
    return Promise.resolve();
  }
  return SecureStore.deleteItemAsync(key);
}

type Screen =
  | 'dashboard'
  | 'reports'
  | 'orders'
  | 'products'
  | 'inventory'
  | 'companies'
  | 'consignments'
  | 'company-integrations'
  | 'carrier-integrations'
  | 'carrier-services'
  | 'tenants'
  | 'profile'
  | 'settings'
  | 'help-support';

type MenuItem = { key: Screen; label: string };
type MenuSection = { title: string; items: MenuItem[] };

const tenantMenu: MenuSection[] = [
  { title: 'Overview', items: [{ key: 'dashboard', label: 'Dashboard' }, { key: 'reports', label: 'Reports' }] },
  { title: 'Orders', items: [{ key: 'orders', label: 'Order management' }, { key: 'consignments', label: 'Consignments' }] },
  { title: 'Catalog', items: [{ key: 'products', label: 'Products' }, { key: 'inventory', label: 'Inventory' }] },
  { title: 'Setup', items: [
    { key: 'companies', label: 'Companies' },
    { key: 'company-integrations', label: 'Store integrations' },
    { key: 'carrier-integrations', label: 'Carrier integrations' },
    { key: 'carrier-services', label: 'Carrier services' },
  ] },
];

const superadminMenu: MenuSection[] = [
  { title: 'Administration', items: [{ key: 'tenants', label: 'Tenant management' }] },
];

const accountMenuItems: MenuItem[] = [
  { key: 'profile', label: 'Profile' },
  { key: 'settings', label: 'Settings' },
  { key: 'help-support', label: 'Help & support' },
];

function isMobileUser(value: unknown): value is MobileUser {
  return (
    typeof value === 'object' &&
    value !== null &&
    'email' in value &&
    typeof value.email === 'string' &&
    'role' in value &&
    (value.role === 'tenant' || value.role === 'superadmin')
  );
}

function formatAmount(value: number | undefined): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString(undefined, { maximumFractionDigits: 2 })
    : '0';
}

function formatDate(value: string | undefined): string {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleDateString();
}

function getOrderAccentColor(status: string | undefined): string {
  if (status === 'dispatched') return '#059669';
  if (status === 'consigned') return '#2563eb';
  if (status === 'pending') return '#f97316';
  return BRAND_COLOR;
}

function isRequiredDarazAttribute(attribute: DarazCategoryAttribute): boolean {
  return (
    attribute.is_mandatory === true ||
    attribute.is_mandatory === 1 ||
    attribute.is_mandatory === '1' ||
    String(attribute.is_mandatory || '').toLowerCase() === 'true'
  );
}

function isDarazOuterIdAttribute(attribute: DarazCategoryAttribute): boolean {
  return [attribute.name, attribute.label, attribute.en_name, attribute.id].some(
    (value) => String(value || '').trim().toLowerCase().replace(/[\s_-]/g, '') === 'outerid',
  );
}

function validateDarazImageUrls(images: string[]): string | null {
  if (!images.length) return 'Add at least one product image before publishing to Daraz.';
  for (const image of images) {
    const url = image.trim();
    if (!/^https:\/\//i.test(url)) return 'Daraz image links must start with https://.';
    if (/\.html?(\?|#|$)/i.test(url)) return 'Use a direct image link, not a web page URL.';
    if (
      !/\.(jpe?g|png|webp)(\?|#|$)/i.test(url) &&
      !/slatic\.net|cdn\.shopify\.com|cloudinary\.com|i\.imgur\.com/i.test(url)
    ) {
      return 'Use a direct image link ending in .jpg, .png, or .webp.';
    }
  }
  return null;
}

function formatConsignmentError(value: string): string {
  const message = value.replace(/<\s*\/?\s*html[\s\S]*/i, '').trim();
  if (/No product available for this route/i.test(message)) {
    return 'DHL has no service for this route. For domestic Pakistan shipments, use Leopard Courier.';
  }
  if (/502|404|Bad Gateway|HTML error page|temporarily unavailable|down or unreachable|Cannot reach Leopard|fetch failed|timed out|ETIMEDOUT/i.test(message)) {
    return 'Could not reach the carrier right now. Retry in a minute.';
  }
  return message.slice(0, 200) || 'Consignment failed.';
}

function productTargetsPlatform(
  product: Product,
  integrations: CompanyIntegration[],
  platform: 'shopify' | 'daraz',
): boolean {
  if (!product.company_id) return false;
  const active = integrations.filter(
    (item) =>
      item.company_id === product.company_id &&
      item.status === 1 &&
      item.integration_slug === platform &&
      (platform !== 'daraz' || !Array.isArray(item.features) || item.features.includes('products')),
  );
  if (!active.length) return false;
  if (product.integration_scope !== 'selected') return true;
  return (product.integration_slugs ?? []).includes(platform);
}

function reportFileName(tenantName: string | undefined, startDate: string, endDate: string): string {
  const companyName = (tenantName || 'UniSell')
    .trim()
    .replace(/[<>:"/\\|?*]/g, '')
    .replace(/\s+/g, '-')
    .replace(/[. -]+$/g, '') || 'UniSell';
  return `${companyName}-report-${startDate}-to-${endDate}.xlsx`;
}

async function saveReportWorkbook(workbook: Uint8Array, filename: string): Promise<void> {
  if (Platform.OS === 'web') {
    const blob = new Blob([workbook.slice().buffer], { type: EXCEL_MIME_TYPE });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('File sharing is not available on this device.');
  }
  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  await file.write(workbook);
  await Sharing.shareAsync(file.uri, {
    dialogTitle: 'Share UniSell Excel report',
    mimeType: EXCEL_MIME_TYPE,
    UTI: 'org.openxmlformats.spreadsheetml.sheet',
  });
}

async function saveConsignmentLabel(bytes: Uint8Array, contentType: string, id: string): Promise<void> {
  const extension = contentType.includes('pdf')
    ? 'pdf'
    : contentType.includes('png')
      ? 'png'
      : contentType.includes('jpeg')
        ? 'jpg'
        : contentType.includes('webp')
          ? 'webp'
          : 'html';
  const filename = `unisell-shipping-label-${id.slice(-8)}.${extension}`;
  if (Platform.OS === 'web') {
    const blob = new Blob([bytes.slice().buffer], { type: contentType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('File sharing is not available on this device.');
  }
  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  await file.write(bytes);
  await Sharing.shareAsync(file.uri, {
    dialogTitle: 'Share shipping label',
    mimeType: contentType,
  });
}

function getId(value: { id?: string; product_id?: string }): string {
  return value.id ?? value.product_id ?? '';
}

function dateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDefaultChartDateRange() {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 364);
  return { startDate: dateInputValue(start), endDate: dateInputValue(end) };
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Outfit_400Regular,
    Outfit_500Medium,
    Outfit_600SemiBold,
    Outfit_700Bold,
    Outfit_800ExtraBold,
  });
  const systemColorScheme = useColorScheme();
  const [token, setToken] = useState<string | null>(null);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number | null>(null);
  const [user, setUser] = useState<MobileUser | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [report, setReport] = useState<Dashboard | null>(null);
  const [chartDefaultRange] = useState(getDefaultChartDateRange);
  const [reportEndDate, setReportEndDate] = useState(chartDefaultRange.endDate);
  const [reportStartDate, setReportStartDate] = useState(chartDefaultRange.startDate);
  const [ordersChartStartDate, setOrdersChartStartDate] = useState(chartDefaultRange.startDate);
  const [ordersChartEndDate, setOrdersChartEndDate] = useState(chartDefaultRange.endDate);
  const [revenueChartStartDate, setRevenueChartStartDate] = useState(chartDefaultRange.startDate);
  const [revenueChartEndDate, setRevenueChartEndDate] = useState(chartDefaultRange.endDate);
  const [orders, setOrders] = useState<WorkspaceOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [consignments, setConsignments] = useState<Consignment[]>([]);
  const [companyIntegrations, setCompanyIntegrations] = useState<CompanyIntegration[]>([]);
  const [carrierIntegrations, setCarrierIntegrations] = useState<CarrierIntegration[]>([]);
  const [carrierOptions, setCarrierOptions] = useState<CarrierOption[]>([]);
  const [carrierServices, setCarrierServices] = useState<CarrierServiceLink[]>([]);
  const [carrierServiceOptions, setCarrierServiceOptions] = useState<CarrierServiceOption[]>([]);
  const [integrationOptions, setIntegrationOptions] = useState<IntegrationOption[]>([]);
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [screen, setScreen] = useState<Screen>('dashboard');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [expandedMenuSections, setExpandedMenuSections] = useState<Record<string, boolean>>({});
  const [themePreference, setThemePreference] = useState<'system' | 'light' | 'dark'>('system');
  const darkMode = themePreference === 'system' ? systemColorScheme === 'dark' : themePreference === 'dark';
  const [accentColor, setAccentColor] = useState(BRAND_COLOR);
  const [textScale, setTextScale] = useState(1);
  const [accountRefreshKey, setAccountRefreshKey] = useState(0);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');
  const [companyCity, setCompanyCity] = useState('');
  const [companyPostalCode, setCompanyPostalCode] = useState('');
  const [companyCountry, setCompanyCountry] = useState('');
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
  const [productTitle, setProductTitle] = useState('');
  const [productSku, setProductSku] = useState('');
  const [productPrice, setProductPrice] = useState('');
  const [productPriceOld, setProductPriceOld] = useState('');
  const [productQuantity, setProductQuantity] = useState('0');
  const [productTags, setProductTags] = useState('');
  const [productVendor, setProductVendor] = useState('');
  const [productPageTitle, setProductPageTitle] = useState('');
  const [productMetaDescription, setProductMetaDescription] = useState('');
  const [productHandle, setProductHandle] = useState('');
  const [productType, setProductType] = useState('');
  const [productDescription, setProductDescription] = useState('');
  const [productStatus, setProductStatus] = useState('active');
  const [productCompanyId, setProductCompanyId] = useState('');
  const [productImages, setProductImages] = useState<string[]>([]);
  const [productImageUrl, setProductImageUrl] = useState('');
  const [productIntegrationScope, setProductIntegrationScope] = useState<'all' | 'selected'>('all');
  const [productIntegrationSlugs, setProductIntegrationSlugs] = useState<string[]>([]);
  const [darazCategoryId, setDarazCategoryId] = useState('');
  const [darazAttributes, setDarazAttributes] = useState<Record<string, string>>({});
  const [productVariants, setProductVariants] = useState<ProductVariant[]>([]);
  const [darazCategories, setDarazCategories] = useState<DarazCategory[]>([]);
  const [darazCategoryAttributes, setDarazCategoryAttributes] = useState<DarazCategoryAttribute[]>([]);
  const [darazCategoriesLoading, setDarazCategoriesLoading] = useState(false);
  const [darazAttributesLoading, setDarazAttributesLoading] = useState(false);
  const [darazMetadataError, setDarazMetadataError] = useState('');
  const [productImageUploading, setProductImageUploading] = useState(false);
  const [titleSuggestion, setTitleSuggestion] = useState('');
  const [titleSuggestionLoading, setTitleSuggestionLoading] = useState(false);
  const [aiListingOpen, setAiListingOpen] = useState(false);
  const [aiKeywords, setAiKeywords] = useState('');
  const [aiModel, setAiModel] = useState('');
  const [aiModels, setAiModels] = useState<string[]>([]);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [aiConfigLoading, setAiConfigLoading] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [inventorySearch, setInventorySearch] = useState('');
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productFormOpen, setProductFormOpen] = useState(false);
  const [consignmentFormOpen, setConsignmentFormOpen] = useState(false);
  const [inventoryEdits, setInventoryEdits] = useState<Record<string, string>>({});
  const [tenantActionId, setTenantActionId] = useState('');
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [orderSearch, setOrderSearch] = useState('');
  const [backfillCompanyId, setBackfillCompanyId] = useState('');
  const [backfillSource, setBackfillSource] = useState('');
  const [selectedCarrierIntegrationId, setSelectedCarrierIntegrationId] = useState('');
  const [selectedCarrierServiceId, setSelectedCarrierServiceId] = useState('');
  const [formCompanyId, setFormCompanyId] = useState('');
  const [formIntegrationId, setFormIntegrationId] = useState('');
  const [formCarrierId, setFormCarrierId] = useState('');
  const [credentialsJson, setCredentialsJson] = useState('{}');
  const [companyIntegrationFeatures, setCompanyIntegrationFeatures] = useState<string[]>(['orders', 'products', 'inventory']);
  const [darazOAuthConnecting, setDarazOAuthConnecting] = useState(false);
  const [darazOAuthConnected, setDarazOAuthConnected] = useState(false);
  const [serviceCarrierId, setServiceCarrierId] = useState('');
  const [serviceOptionId, setServiceOptionId] = useState('');

  const isSuperadmin = user?.role === 'superadmin';
  const menuSections: MenuSection[] = isSuperadmin ? superadminMenu : tenantMenu;
  const menuItems: MenuItem[] = [...menuSections.flatMap((section) => section.items), ...accountMenuItems];

  const loadScreen = useCallback(async (
    sessionToken: string,
    selected: Screen,
    sessionUser: MobileUser,
    reportRange?: { start_date: string; end_date: string },
  ) => {
    if (sessionUser.role === 'superadmin') {
      if (selected === 'tenants') {
        setTenants(await mobileApi.getTenants(sessionToken));
      }
      return;
    }

    switch (selected) {
      case 'dashboard':
        setDashboard(await getDashboard(sessionToken));
        break;
      case 'reports':
        setReport(await getDashboard(sessionToken, {
          ...reportRange,
          include_orders: true,
        }));
        break;
      case 'orders':
        {
          const [orderResult, carrierResult, serviceResult, companyResult] = await Promise.all([
            mobileApi.getOrders(sessionToken),
            mobileApi.getCarrierIntegrations(sessionToken),
            mobileApi.getCarrierIntegrationServices(sessionToken),
            mobileApi.getCompanies(sessionToken),
          ]);
          setOrders(orderResult.orders ?? []);
          setCarrierIntegrations(carrierResult.carrier_integrations ?? []);
          setCarrierServices(serviceResult.carrier_integration_services ?? []);
          setCompanies(companyResult.companies ?? []);
        }
        break;
      case 'products':
        {
          const [productResult, companyResult, integrationResult] = await Promise.all([
            mobileApi.getProducts(sessionToken),
            mobileApi.getCompanies(sessionToken),
            mobileApi.getCompanyIntegrations(sessionToken),
          ]);
          setProducts(productResult.products ?? []);
          setCompanies(companyResult.companies ?? []);
          setCompanyIntegrations(integrationResult.company_integrations ?? []);
        }
        break;
      case 'inventory':
        setInventory((await mobileApi.getInventory(sessionToken)).inventory ?? []);
        break;
      case 'companies':
        setCompanies((await mobileApi.getCompanies(sessionToken)).companies ?? []);
        break;
      case 'consignments':
        {
          const consignmentResult = await mobileApi.getConsignments(sessionToken);
          const items = consignmentResult.consignments ?? [];
          const orderIds = Array.from(new Set(items.map((item) => item.order_id).filter(Boolean)));
          const ordersResult = orderIds.length
            ? await mobileApi.getOrders(sessionToken, orderIds)
            : { orders: [] as WorkspaceOrder[] };
          const orderById = new Map(ordersResult.orders.map((order) => [order.id, order]));
          setConsignments(items.map((item) => {
            const order = orderById.get(item.order_id);
            return {
              ...item,
              order_status: order?.status,
              order_has_address: Boolean(
                order?.address?.address1 ||
                order?.address?.city ||
                order?.address?.postal_code ||
                order?.address?.country_code,
              ),
            };
          }));
        }
        break;
      case 'company-integrations':
        {
          const [connectionResult, companyResult, integrationResult] = await Promise.all([
            mobileApi.getCompanyIntegrations(sessionToken),
            mobileApi.getCompanies(sessionToken),
            mobileApi.getIntegrations(sessionToken),
          ]);
          setCompanyIntegrations(connectionResult.company_integrations ?? []);
          setCompanies(companyResult.companies ?? []);
          setIntegrationOptions(integrationResult.integrations ?? []);
        }
        break;
      case 'carrier-integrations':
        {
          const [integrationResult, carrierResult] = await Promise.all([
            mobileApi.getCarrierIntegrations(sessionToken),
            mobileApi.getCarriers(sessionToken),
          ]);
          setCarrierIntegrations(integrationResult.carrier_integrations ?? []);
          setCarrierOptions(carrierResult.carriers ?? []);
        }
        break;
      case 'carrier-services':
        {
          const [serviceResult, carrierResult, optionResult] = await Promise.all([
            mobileApi.getCarrierIntegrationServices(sessionToken),
            mobileApi.getCarrierIntegrations(sessionToken),
            mobileApi.getCarrierServices(sessionToken),
          ]);
          setCarrierServices(serviceResult.carrier_integration_services ?? []);
          setCarrierIntegrations(carrierResult.carrier_integrations ?? []);
          setCarrierServiceOptions(optionResult.carrier_services ?? []);
        }
        break;
      default:
        break;
    }
  }, []);

  const formTargetsDaraz = companyIntegrations.some(
    (integration) =>
      integration.company_id === productCompanyId &&
      integration.integration_slug === 'daraz' &&
      integration.status === 1 &&
      (!Array.isArray(integration.features) || integration.features.includes('products')) &&
      (productIntegrationScope === 'all' || productIntegrationSlugs.includes('daraz')),
  );
  const requiresDarazListing = formTargetsDaraz &&
    !products.find((product) => product.id === editingProductId)?.daraz_synced;

  useEffect(() => {
    let active = true;
    setDarazCategories([]);
    setDarazMetadataError('');
    if (!token || screen !== 'products' || !formTargetsDaraz || !productCompanyId) {
      setDarazCategoriesLoading(false);
      return () => {
        active = false;
      };
    }

    setDarazCategoriesLoading(true);
    mobileApi.getDarazCategories(token, productCompanyId)
      .then((result) => {
        if (active) setDarazCategories(result.categories ?? []);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setDarazMetadataError(
            loadError instanceof Error ? loadError.message : 'Could not load Daraz categories.',
          );
        }
      })
      .finally(() => {
        if (active) setDarazCategoriesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [formTargetsDaraz, productCompanyId, screen, token]);

  useEffect(() => {
    let active = true;
    setDarazCategoryAttributes([]);
    if (!token || screen !== 'products' || !formTargetsDaraz || !productCompanyId || !darazCategoryId) {
      setDarazAttributesLoading(false);
      return () => {
        active = false;
      };
    }

    setDarazMetadataError('');
    setDarazAttributesLoading(true);
    mobileApi.getDarazCategoryAttributes(token, productCompanyId, darazCategoryId)
      .then((result) => {
        if (active) setDarazCategoryAttributes(result.attributes ?? []);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setDarazMetadataError(
            loadError instanceof Error
              ? loadError.message
              : 'Could not load Daraz category fields.',
          );
        }
      })
      .finally(() => {
        if (active) setDarazAttributesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [darazCategoryId, formTargetsDaraz, productCompanyId, screen, token]);

  const clearSession = useCallback(async () => {
    await Promise.all([
      deleteStoredValue(TOKEN_KEY),
      deleteStoredValue(USER_KEY),
      deleteStoredValue(SESSION_EXPIRY_KEY),
    ]);
    setToken(null);
    setSessionExpiresAt(null);
    setUser(null);
    setDashboard(null);
    setScreen('dashboard');
  }, []);

  useEffect(() => {
    if (!token || sessionExpiresAt === null) return undefined;
    const remaining = sessionExpiresAt - Date.now();
    if (remaining <= 0) {
      void clearSession();
      setError('Your session expired. Please sign in again.');
      return undefined;
    }
    const timeout = setTimeout(() => {
      void clearSession();
      setError('Your session expired. Please sign in again.');
    }, remaining);
    return () => clearTimeout(timeout);
  }, [clearSession, sessionExpiresAt, token]);

  const updateTheme = async (preference: 'system' | 'light' | 'dark') => {
    setThemePreference(preference);
    try {
      await setStoredValue(THEME_KEY, preference);
    } catch (themeError) {
      setError(themeError instanceof Error ? themeError.message : 'Could not save appearance setting.');
    }
  };

  const updateAccentColor = async (color: string) => {
    setAccentColor(color);
    try {
      await setStoredValue(ACCENT_KEY, color);
    } catch (themeError) {
      setError(themeError instanceof Error ? themeError.message : 'Could not save accent color.');
    }
  };

  const updateTextScale = async (scale: number) => {
    setTextScale(scale);
    try {
      await setStoredValue(TEXT_SCALE_KEY, String(scale));
    } catch (themeError) {
      setError(themeError instanceof Error ? themeError.message : 'Could not save text size.');
    }
  };

  const persistProfileUpdate = async (result: ProfileUpdate) => {
    if (result.token) {
      if (!result.expires_at) throw new Error('The profile response omitted the session expiry. Please sign in again.');
      const expiry = Date.parse(result.expires_at);
      if (!Number.isFinite(expiry) || expiry <= Date.now()) {
        throw new Error('The profile response contains an invalid session expiry. Please sign in again.');
      }
      await Promise.all([
        setStoredValue(TOKEN_KEY, result.token),
        setStoredValue(USER_KEY, JSON.stringify(result.user)),
        setStoredValue(SESSION_EXPIRY_KEY, result.expires_at),
      ]);
      setToken(result.token);
      setSessionExpiresAt(expiry);
    } else {
      await setStoredValue(USER_KEY, JSON.stringify(result.user));
    }
    setUser(result.user);
  };

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      try {
        const [storedToken, storedUser, storedExpiry, storedTheme, storedAccent, storedTextScale] = await Promise.all([
          getStoredValue(TOKEN_KEY),
          getStoredValue(USER_KEY),
          getStoredValue(SESSION_EXPIRY_KEY),
          getStoredValue(THEME_KEY),
          getStoredValue(ACCENT_KEY),
          getStoredValue(TEXT_SCALE_KEY),
        ]);
        if (!active) return;
        setThemePreference(storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : 'system');
        if (storedAccent && /^#[0-9a-f]{6}$/i.test(storedAccent)) setAccentColor(storedAccent);
        const storedScaleValue = Number(storedTextScale);
        if (Number.isFinite(storedScaleValue) && storedScaleValue >= 0.9 && storedScaleValue <= 1.2) {
          setTextScale(storedScaleValue);
        }
        if (Platform.OS === 'web') {
          window.localStorage.removeItem(TOKEN_KEY);
          window.localStorage.removeItem(USER_KEY);
          window.localStorage.removeItem(SESSION_EXPIRY_KEY);
        }
        if (!storedToken || !storedUser || !storedExpiry) {
          if (storedToken || storedUser || storedExpiry) await clearSession();
          return;
        }
        const expiry = Date.parse(storedExpiry);
        if (!Number.isFinite(expiry) || expiry <= Date.now()) {
          await clearSession();
          return;
        }
        const parsedUser: unknown = JSON.parse(storedUser);
        if (!isMobileUser(parsedUser)) {
          await clearSession();
          return;
        }
        setToken(storedToken);
        setSessionExpiresAt(expiry);
        setUser(parsedUser);
        const initialScreen = parsedUser.role === 'superadmin' ? 'tenants' : 'dashboard';
        setScreen(initialScreen);
        await loadScreen(storedToken, initialScreen, parsedUser);
      } catch (loadError) {
        if (!active) return;
        if (loadError instanceof ApiError && loadError.status === 401) {
          await clearSession();
          setError('Your session expired. Please sign in again.');
        } else {
          setError(loadError instanceof Error ? loadError.message : 'Could not restore your session.');
        }
      } finally {
        if (active) setReady(true);
      }
    };
    void restoreSession();
    return () => {
      active = false;
    };
  }, [clearSession, loadScreen]);

  const handleSignIn = async () => {
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    try {
      const result = await login(email.trim().toLowerCase(), password);
      if (!isMobileUser(result.user)) throw new Error('The sign-in response contains an unsupported account role.');
      const expiry = Date.parse(result.expires_at);
      if (!Number.isFinite(expiry) || expiry <= Date.now()) throw new Error('The sign-in response contains an invalid session expiry.');
      await Promise.all([
        setStoredValue(TOKEN_KEY, result.token),
        setStoredValue(USER_KEY, JSON.stringify(result.user)),
        setStoredValue(SESSION_EXPIRY_KEY, result.expires_at),
      ]);
      const initialScreen = result.user.role === 'superadmin' ? 'tenants' : 'dashboard';
      setToken(result.token);
      setSessionExpiresAt(expiry);
      setUser(result.user);
      setScreen(initialScreen);
      setPassword('');
      await loadScreen(result.token, initialScreen, result.user);
    } catch (signInError) {
      setError(signInError instanceof Error ? signInError.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    if (!token || !user) return;
    setError('');
    setNotice('');
    if (screen === 'profile' || screen === 'help-support') {
      setAccountRefreshKey((current) => current + 1);
      return;
    }
    setRefreshing(true);
    try {
      await loadScreen(token, screen, user, { start_date: reportStartDate, end_date: reportEndDate });
    } catch (refreshError) {
      if (refreshError instanceof ApiError && refreshError.status === 401) {
        await clearSession();
        setError('Your session expired. Please sign in again.');
      } else {
        setError(refreshError instanceof Error ? refreshError.message : 'Could not refresh this screen.');
      }
    } finally {
      setRefreshing(false);
    }
  };

  const navigate = async (nextScreen: Screen) => {
    if (!token || !user) return;
    setScreen(nextScreen);
    setDrawerOpen(false);
    setError('');
    setNotice('');
    setRefreshing(true);
    try {
      await loadScreen(token, nextScreen, user, { start_date: reportStartDate, end_date: reportEndDate });
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load this screen.');
    } finally {
      setRefreshing(false);
    }
  };

  const handlePickProductImages = async () => {
    setError('');
    setProductImageUploading(true);
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          throw new Error('Photo library permission is required to add product images.');
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        base64: true,
        quality: 0.9,
      });
      if (result.canceled) return;
      const assets = result.assets ?? [];
      if (!assets.length) return;
      const oversized = assets.find((asset) => (asset.fileSize ?? 0) > 5 * 1024 * 1024);
      if (oversized) throw new Error(`${oversized.fileName || 'Selected image'} is larger than 5 MB.`);
      if (assets.some((asset) => asset.type && asset.type !== 'image')) {
        throw new Error('Please select image files only.');
      }
      if (assets.some((asset) => !asset.base64)) {
        throw new Error('Could not read one of the selected images. Please try again.');
      }
      if (!token) throw new Error('Sign in again before uploading product images.');

      const urls = await Promise.all(
        assets.map(async (asset) => {
          const uploaded = await mobileApi.uploadProductImage(token, `data:image/jpeg;base64,${asset.base64}`);
          return uploaded.url;
        }),
      );
      setProductImages((current) => [...current, ...urls]);
      setNotice(`${urls.length} product image${urls.length === 1 ? '' : 's'} uploaded.`);
    } catch (imageError) {
      setError(imageError instanceof Error ? imageError.message : 'Could not upload product images.');
    } finally {
      setProductImageUploading(false);
    }
  };

  const handleSuggestEnglishTitle = async () => {
    if (!token || !productTitle.trim()) return;
    setTitleSuggestion('');
    setError('');
    setTitleSuggestionLoading(true);
    try {
      const suggestion = await mobileApi.suggestEnglishProductName(token, productTitle.trim());
      setTitleSuggestion(suggestion.title);
    } catch (suggestionError) {
      setError(suggestionError instanceof Error ? suggestionError.message : 'Could not suggest an English name.');
    } finally {
      setTitleSuggestionLoading(false);
    }
  };

  const performAction = async (
    action: () => Promise<void>,
    successMessage: string,
    reloadScreen = true,
  ) => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await action();
      setNotice(successMessage);
      if (reloadScreen && token && user) await loadScreen(token, screen, user);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'The action failed.');
    } finally {
      setBusy(false);
    }
  };

  const confirmAction = (title: string, message: string, action: () => Promise<void>) => {
    if (Platform.OS === 'web') {
      if (window.confirm(`${title}\n\n${message}`)) {
        void performAction(action, 'Changes saved.');
      }
      return;
    }
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Continue',
        style: 'destructive',
        onPress: () => void performAction(action, 'Changes saved.'),
      },
    ]);
  };

  const handleConnectDaraz = async () => {
    if (!token) {
      setError('Sign in again before connecting Daraz.');
      return;
    }
    let credentials: Record<string, string>;
    try {
      const parsed: unknown = JSON.parse(credentialsJson);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error('Integration credentials must be a JSON object.');
      }
      credentials = {};
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value !== 'string') throw new Error('Integration credential values must be text.');
        credentials[key] = value;
      }
    } catch (credentialError) {
      setError(credentialError instanceof Error ? credentialError.message : 'Integration credentials must be valid JSON.');
      return;
    }
    const appKey = String(credentials.app_key || '').trim();
    const appSecret = String(credentials.app_secret || '').trim();
    if ((appKey && !appSecret) || (!appKey && appSecret)) {
      setError('Enter both the Daraz App Key and App Secret, or leave both blank to use the server default.');
      return;
    }

    setError('');
    setNotice('');
    setDarazOAuthConnecting(true);
    try {
      const authorization = await mobileApi.getDarazConnectUrl(token, appKey || undefined);
      const result = await WebBrowser.openAuthSessionAsync(authorization.url, 'unisell://daraz/oauth');
      if (result.type !== 'success' || !result.url) {
        throw new Error('Daraz connection was cancelled before authorization completed.');
      }
      const callback = new URL(result.url);
      const callbackError = callback.searchParams.get('error');
      if (callbackError) throw new Error(callbackError);
      const state = callback.searchParams.get('state');
      if (!state || state !== authorization.state) {
        throw new Error('Daraz authorization state did not match. Please try connecting again.');
      }
      const code = callback.searchParams.get('code');
      if (!code) throw new Error('Daraz did not return an authorization code. Try connecting again.');

      const exchanged = await mobileApi.exchangeDarazCode(token, appKey, appSecret, code, state);
      setCredentialsJson(JSON.stringify({
        ...credentials,
        ...exchanged.credentials,
        app_key: appKey,
        app_secret: appSecret,
        oauth_connected: 'true',
        authorization_code: '',
      }));
      setDarazOAuthConnected(true);
      setNotice('Daraz authorized. Save the integration to store the connection.');
    } catch (connectionError) {
      setDarazOAuthConnected(false);
      setError(connectionError instanceof Error ? connectionError.message : 'Could not connect Daraz.');
    } finally {
      setDarazOAuthConnecting(false);
    }
  };

  const handleSignOut = async () => {
    const activeToken = token;
    try {
      await clearSession();
      setError('');
      setNotice('');
      if (activeToken) {
        void logout(activeToken).catch((signOutError: unknown) => {
          console.error('Could not revoke sign-out session:', signOutError);
        });
      }
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : 'Could not sign out.');
    }
  };

  if (fontError) {
    return (
      <SafeAreaView style={styles.centered}>
        <Text style={styles.error}>Could not load the app font: {fontError.message}</Text>
      </SafeAreaView>
    );
  }

  if (!ready || !fontsLoaded) {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator size="large" color={BRAND_COLOR} />
        <Text style={styles.loadingText}>Opening UniSell…</Text>
      </SafeAreaView>
    );
  }

  if (!token || !user) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.signInContent} keyboardShouldPersistTaps="handled">
            <View style={styles.signInBrand}>
              <Image source={require('./assets/icon.png')} style={styles.signInLogo} resizeMode="contain" accessibilityLabel="UniSell logo" />
              <Text style={styles.brandWordmark}>UniSell</Text>
            </View>
            <Text style={styles.heading}>Welcome back</Text>
            <Text style={styles.subheading}>Sign in to manage your business.</Text>
            <Text style={styles.label}>Email</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="you@company.com"
              placeholderTextColor="#8b93a5"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="emailAddress"
              editable={!busy}
              returnKeyType="next"
            />
            <Text style={styles.label}>Password</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="Enter your password"
              placeholderTextColor="#8b93a5"
              secureTextEntry
              autoCapitalize="none"
              textContentType="password"
              editable={!busy}
              onSubmitEditing={() => void handleSignIn()}
              returnKeyType="go"
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable accessibilityRole="button" onPress={() => void handleSignIn()} disabled={busy} style={styles.primaryButton}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Sign in</Text>}
            </Pressable>
            <Text style={styles.footnote}>Tenant and superadmin accounts are supported.</Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  const summary = dashboard?.summary;
  const screenTitle = menuItems.find((item) => item.key === screen)?.label ?? 'UniSell';

  return (
    <SafeAreaView style={[styles.safeArea, darkMode && styles.darkSafeArea]}>
      <StatusBar style={darkMode ? 'light' : 'dark'} />
      <View style={[styles.header, darkMode && styles.darkHeader]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open navigation menu"
          onPress={() => {
            setExpandedMenuSections({});
            setDrawerOpen(true);
          }}
          style={styles.menuButton}
        >
          <MaterialCommunityIcons name="menu" color={accentColor} size={22} />
        </Pressable>
        <View style={styles.headerText}>
          <View style={styles.headerBrand}>
            <Image
              source={require('./assets/icon.png')}
              style={styles.headerLogo}
              resizeMode="contain"
              accessibilityLabel="UniSell logo"
            />
            <Text style={[styles.brandWordmark, darkMode && styles.darkText]}>UniSell</Text>
          </View>
          <Text style={[styles.welcome, darkMode && styles.darkMutedText]} numberOfLines={1}>{user.tenant_name || user.email}</Text>
        </View>
        <View style={styles.headerEndSpacer} />
      </View>
      <Modal visible={drawerOpen} transparent animationType="fade" onRequestClose={() => setDrawerOpen(false)}>
        <View style={styles.drawerLayer}>
          <View style={styles.drawer}>
            <View style={styles.drawerHeader}>
              <View>
                <View style={styles.drawerBrand}>
                  <Image
                    source={require('./assets/icon.png')}
                    style={styles.drawerLogo}
                    resizeMode="contain"
                    accessibilityLabel="UniSell logo"
                  />
                  <Text style={styles.brandWordmark}>UniSell</Text>
                </View>
                <Text style={styles.drawerCaption}>{user.tenant_name || user.email}</Text>
              </View>
              <Pressable accessibilityRole="button" onPress={() => setDrawerOpen(false)} style={styles.drawerClose}>
                <MaterialCommunityIcons name="close" color="#667085" size={20} />
              </Pressable>
            </View>
            <ScrollView
              style={styles.drawerScroll}
              contentContainerStyle={styles.drawerContent}
              showsVerticalScrollIndicator={false}
            >
              {menuSections.map((section) => (
                <View key={section.title} style={styles.drawerSection}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: expandedMenuSections[section.title] }}
                    onPress={() => setExpandedMenuSections((current) => ({
                      [section.title]: !current[section.title],
                    }))}
                    style={styles.drawerSectionToggle}
                  >
                    <View style={styles.drawerSectionLabel}>
                      <AppIcon screen={SECTION_ICONS[section.title]} size={20} accentColor={accentColor} />
                      <Text style={styles.drawerSectionTitle}>{section.title}</Text>
                    </View>
                    <MaterialCommunityIcons
                      name={expandedMenuSections[section.title] ? 'minus' : 'plus'}
                      color={expandedMenuSections[section.title] ? BRAND_COLOR : '#667085'}
                      size={16}
                    />
                  </Pressable>
                  {expandedMenuSections[section.title] ? section.items.map((item) => (
                    <Pressable
                      key={item.key}
                      accessibilityRole="button"
                      onPress={() => void navigate(item.key)}
                      style={[styles.drawerItem, screen === item.key && styles.drawerItemActive]}
                    >
                      <Text style={[styles.drawerItemText, screen === item.key && styles.drawerItemTextActive]}>{item.label}</Text>
                    </Pressable>
                  )) : null}
                </View>
              ))}
            </ScrollView>
            <View style={styles.drawerAccount}>
              {accountMenuItems.map((item) => (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  onPress={() => void navigate(item.key)}
                  style={[styles.drawerItem, screen === item.key && styles.drawerItemActive]}
                >
                  <AppIcon screen={item.key} size={18} accentColor={accentColor} />
                  <Text style={[styles.drawerItemText, screen === item.key && styles.drawerItemTextActive]}>{item.label}</Text>
                </Pressable>
              ))}
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setDrawerOpen(false);
                  void handleSignOut();
                }}
                style={styles.drawerSignOut}
              >
                <MaterialCommunityIcons name="logout" color={BRAND_COLOR} size={18} />
                <Text style={styles.drawerSignOutText}>Sign out</Text>
              </Pressable>
            </View>
          </View>
          <Pressable accessibilityLabel="Close navigation menu" style={styles.drawerBackdrop} onPress={() => setDrawerOpen(false)} />
        </View>
      </Modal>
      <ScrollView
        style={styles.content}
        contentContainerStyle={[styles.contentInner, darkMode && styles.darkContentInner]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} tintColor={BRAND_COLOR} />}
      >
        <View style={styles.screenTitleRow}>
          <AppIcon screen={screen} size={22} accentColor={accentColor} />
          <Text style={[styles.screenTitle, darkMode && styles.darkText, { fontSize: 22 * textScale }]}>{screenTitle}</Text>
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {renderScreen({
          screen, user, summary, dashboard, report, reportStartDate, reportEndDate, ordersChartStartDate, ordersChartEndDate,
          revenueChartStartDate, revenueChartEndDate, orders, products, inventory, consignments,
          companyIntegrations, carrierIntegrations, carrierServices, tenants, busy, companyName,
          productTitle, productSku, productPrice, productPriceOld, productQuantity, productTags,
          productVendor, productPageTitle, productMetaDescription, productHandle, inventoryEdits, tenantActionId,
          productType, productDescription, productStatus, productCompanyId, productSearch, inventorySearch,
          aiListingOpen, aiKeywords, aiModel, aiModels, aiConfigured, aiConfigLoading, aiGenerating,
          productFormOpen, consignmentFormOpen,
          companyAddress, companyCity, companyPostalCode, companyCountry,
          editingProductId, editingCompanyId,
          selectedOrderIds, orderSearch, backfillCompanyId, backfillSource, selectedCarrierIntegrationId, selectedCarrierServiceId,
          companies, integrationOptions, carrierOptions, carrierServiceOptions, formCompanyId,
          formIntegrationId, formCarrierId, credentialsJson, companyIntegrationFeatures,
          darazOAuthConnecting, darazOAuthConnected, handleConnectDaraz,
          serviceCarrierId, serviceOptionId,
          setCompanyName, setProductTitle, setProductSku, setProductPrice,
          setProductPriceOld, setProductQuantity, setProductTags, setProductVendor, setProductPageTitle,
          setProductMetaDescription, setProductHandle, setAiListingOpen, setAiKeywords, setAiModel,
          setAiModels, setAiConfigured, setAiConfigLoading, setAiGenerating,
          setBackfillCompanyId, setBackfillSource, setCompanyIntegrationFeatures, setDarazOAuthConnected,
          setInventoryEdits,
          setReportStartDate, setReportEndDate, setReport,
          setOrdersChartStartDate, setOrdersChartEndDate, setRevenueChartStartDate, setRevenueChartEndDate,
          setProductType, setProductDescription, setProductStatus, setProductCompanyId,
          productImages, productImageUrl, productIntegrationScope, productIntegrationSlugs,
          darazCategoryId, darazAttributes, productVariants, darazCategories, darazCategoryAttributes,
          darazCategoriesLoading, darazAttributesLoading, darazMetadataError,
          productImageUploading, titleSuggestion, titleSuggestionLoading, formTargetsDaraz,
          requiresDarazListing,
          setProductImages, setProductImageUrl, setProductIntegrationScope, setProductIntegrationSlugs,
          setDarazCategoryId, setDarazAttributes, setProductVariants, setTitleSuggestion,
          handlePickProductImages, handleSuggestEnglishTitle,
          setProductFormOpen, setConsignmentFormOpen,
          setProductSearch, setInventorySearch, setCompanyAddress, setCompanyCity,
          setCompanyPostalCode, setCompanyCountry,
          setEditingProductId, setEditingCompanyId,
          setSelectedOrderIds, setOrderSearch, setSelectedCarrierIntegrationId, setSelectedCarrierServiceId,
          setFormCompanyId, setFormIntegrationId, setFormCarrierId, setCredentialsJson,
          setServiceCarrierId, setServiceOptionId,
          setTenantActionId, performAction, confirmAction, token, darkMode, updateTheme,
          themePreference, accentColor, updateAccentColor, textScale, updateTextScale,
          accountRefreshKey, onProfileUpdated: persistProfileUpdate,
          onCurrentSessionRevoked: clearSession,
          refreshScreen: async () => {
            if (token && user) await loadScreen(token, screen, user);
          },
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

type RenderScreenProps = {
  screen: Screen;
  user: MobileUser;
  summary: Dashboard['summary'] | undefined;
  dashboard: Dashboard | null;
  report: Dashboard | null;
  reportStartDate: string;
  reportEndDate: string;
  ordersChartStartDate: string;
  ordersChartEndDate: string;
  revenueChartStartDate: string;
  revenueChartEndDate: string;
  setReportStartDate: (value: string) => void;
  setReportEndDate: (value: string) => void;
  setReport: (value: Dashboard) => void;
  setOrdersChartStartDate: (value: string) => void;
  setOrdersChartEndDate: (value: string) => void;
  setRevenueChartStartDate: (value: string) => void;
  setRevenueChartEndDate: (value: string) => void;
  orders: WorkspaceOrder[];
  products: Product[];
  inventory: InventoryRow[];
  companies: Company[];
  consignments: Consignment[];
  companyIntegrations: CompanyIntegration[];
  carrierIntegrations: CarrierIntegration[];
  carrierServices: CarrierServiceLink[];
  tenants: TenantRow[];
  busy: boolean;
  companyName: string;
  productTitle: string;
  productSku: string;
  productPrice: string;
  productPriceOld: string;
  productQuantity: string;
  productTags: string;
  productVendor: string;
  productPageTitle: string;
  productMetaDescription: string;
  productHandle: string;
  productType: string;
  productDescription: string;
  productStatus: string;
  productCompanyId: string;
  productImages: string[];
  productImageUrl: string;
  productIntegrationScope: 'all' | 'selected';
  productIntegrationSlugs: string[];
  darazCategoryId: string;
  darazAttributes: Record<string, string>;
  productVariants: ProductVariant[];
  darazCategories: DarazCategory[];
  darazCategoryAttributes: DarazCategoryAttribute[];
  darazCategoriesLoading: boolean;
  darazAttributesLoading: boolean;
  darazMetadataError: string;
  productImageUploading: boolean;
  titleSuggestion: string;
  titleSuggestionLoading: boolean;
  aiListingOpen: boolean;
  aiKeywords: string;
  aiModel: string;
  aiModels: string[];
  aiConfigured: boolean;
  aiConfigLoading: boolean;
  aiGenerating: boolean;
  formTargetsDaraz: boolean;
  requiresDarazListing: boolean;
  productSearch: string;
  productFormOpen: boolean;
  consignmentFormOpen: boolean;
  inventorySearch: string;
  companyAddress: string;
  companyCity: string;
  companyPostalCode: string;
  companyCountry: string;
  editingProductId: string | null;
  editingCompanyId: string | null;
  inventoryEdits: Record<string, string>;
  tenantActionId: string;
  selectedOrderIds: string[];
  orderSearch: string;
  backfillCompanyId: string;
  backfillSource: string;
  selectedCarrierIntegrationId: string;
  selectedCarrierServiceId: string;
  integrationOptions: IntegrationOption[];
  carrierOptions: CarrierOption[];
  carrierServiceOptions: CarrierServiceOption[];
  formCompanyId: string;
  formIntegrationId: string;
  formCarrierId: string;
  credentialsJson: string;
  companyIntegrationFeatures: string[];
  darazOAuthConnecting: boolean;
  darazOAuthConnected: boolean;
  handleConnectDaraz: () => Promise<void>;
  serviceCarrierId: string;
  serviceOptionId: string;
  setCompanyName: (value: string) => void;
  setProductTitle: (value: string) => void;
  setProductSku: (value: string) => void;
  setProductPrice: (value: string) => void;
  setProductPriceOld: (value: string) => void;
  setProductQuantity: (value: string) => void;
  setProductTags: (value: string) => void;
  setProductVendor: (value: string) => void;
  setProductPageTitle: (value: string) => void;
  setProductMetaDescription: (value: string) => void;
  setProductHandle: (value: string) => void;
  setProductType: (value: string) => void;
  setProductDescription: (value: string) => void;
  setProductStatus: (value: string) => void;
  setProductCompanyId: (value: string) => void;
  setProductImages: (value: string[]) => void;
  setProductImageUrl: (value: string) => void;
  setProductIntegrationScope: (value: 'all' | 'selected') => void;
  setProductIntegrationSlugs: (value: string[]) => void;
  setDarazCategoryId: (value: string) => void;
  setDarazAttributes: (value: Record<string, string>) => void;
  setProductVariants: (value: ProductVariant[]) => void;
  setTitleSuggestion: (value: string) => void;
  handlePickProductImages: () => Promise<void>;
  handleSuggestEnglishTitle: () => Promise<void>;
  setAiListingOpen: (value: boolean) => void;
  setAiKeywords: (value: string) => void;
  setAiModel: (value: string) => void;
  setAiModels: (value: string[]) => void;
  setAiConfigured: (value: boolean) => void;
  setAiConfigLoading: (value: boolean) => void;
  setAiGenerating: (value: boolean) => void;
  setProductFormOpen: (value: boolean) => void;
  setConsignmentFormOpen: (value: boolean) => void;
  setProductSearch: (value: string) => void;
  setInventorySearch: (value: string) => void;
  setCompanyAddress: (value: string) => void;
  setCompanyCity: (value: string) => void;
  setCompanyPostalCode: (value: string) => void;
  setCompanyCountry: (value: string) => void;
  setEditingProductId: (value: string | null) => void;
  setEditingCompanyId: (value: string | null) => void;
  setInventoryEdits: (update: (current: Record<string, string>) => Record<string, string>) => void;
  setTenantActionId: (value: string) => void;
  setSelectedOrderIds: (update: (current: string[]) => string[]) => void;
  setOrderSearch: (value: string) => void;
  setBackfillCompanyId: (value: string) => void;
  setBackfillSource: (value: string) => void;
  setSelectedCarrierIntegrationId: (value: string) => void;
  setSelectedCarrierServiceId: (value: string) => void;
  setFormCompanyId: (value: string) => void;
  setFormIntegrationId: (value: string) => void;
  setFormCarrierId: (value: string) => void;
  setCredentialsJson: (value: string) => void;
  setCompanyIntegrationFeatures: (value: string[] | ((current: string[]) => string[])) => void;
  setDarazOAuthConnected: (value: boolean) => void;
  setServiceCarrierId: (value: string) => void;
  setServiceOptionId: (value: string) => void;
  performAction: (action: () => Promise<void>, successMessage: string, reloadScreen?: boolean) => Promise<void>;
  confirmAction: (title: string, message: string, action: () => Promise<void>) => void;
  refreshScreen: () => Promise<void>;
  token: string;
  darkMode: boolean;
  themePreference: 'system' | 'light' | 'dark';
  updateTheme: (preference: 'system' | 'light' | 'dark') => Promise<void>;
  accentColor: string;
  updateAccentColor: (color: string) => Promise<void>;
  textScale: number;
  updateTextScale: (scale: number) => Promise<void>;
  accountRefreshKey: number;
  onProfileUpdated: (result: ProfileUpdate) => Promise<void>;
  onCurrentSessionRevoked: () => Promise<void>;
};

function renderScreen(props: RenderScreenProps) {
  const { screen, user, token, performAction, confirmAction } = props;
  if (screen === 'profile' || screen === 'settings' || screen === 'help-support') {
    return <AccountScreen
      screen={screen}
      token={token}
      user={user}
      themePreference={props.themePreference}
      updateTheme={props.updateTheme}
      accentColor={props.accentColor}
      updateAccentColor={props.updateAccentColor}
      textScale={props.textScale}
      updateTextScale={props.updateTextScale}
      refreshKey={props.accountRefreshKey}
      onProfileUpdated={props.onProfileUpdated}
      onCurrentSessionRevoked={props.onCurrentSessionRevoked}
      confirmAction={confirmAction}
    />;
  }
  if (screen === 'dashboard') {
    if (user.role === 'superadmin') {
      return <InfoCard title="Superadmin workspace" body="Use Tenant management to review registrations, approve accounts, or reject pending requests." />;
    }
    return (
      <>
        <View style={styles.statsGrid}>
          <StatCard label="Orders (30 days)" value={formatAmount(props.summary?.orders_last_30_days)} icon="calendar-month-outline" accentColor="#465fff" />
          <StatCard label="All orders" value={formatAmount(props.summary?.total_orders)} icon="clipboard-list-outline" accentColor="#7c3aed" />
          <StatCard label="Products" value={formatAmount(props.summary?.total_products)} icon="cube-outline" accentColor="#f97316" />
          <StatCard label="Revenue this month" value={formatAmount(props.summary?.revenue_this_month)} icon="cash-multiple" accentColor="#059669" />
        </View>
        <View style={styles.recentOrdersHeading}>
          <MaterialCommunityIcons name="history" color="#465fff" size={19} />
          <Text style={[styles.sectionHeading, styles.recentOrdersTitle]}>Recent orders</Text>
          <Text style={styles.ordersCount}>{props.dashboard?.recent_orders?.length ?? 0}</Text>
        </View>
        {props.dashboard?.recent_orders?.length
          ? props.dashboard.recent_orders.slice(0, 8).map((order) => (
            <InfoCard
              key={order.id}
              title={`Order ${order.order_number ?? order.external_id ?? order.id.slice(-8)}`}
              body={`${order.company_name || 'Store'} · ${formatDate(order.created_at)} · ${order.status || 'Unknown'}`}
              trailing={formatAmount(order.total)}
              accentColor={getOrderAccentColor(order.status)}
            />
          ))
          : <EmptyState text="No recent orders." />}
      </>
    );
  }

  if (screen === 'reports') {
    const reportSummary = props.report?.range_summary;
    const hasValidReportRange =
      /^\d{4}-\d{2}-\d{2}$/.test(props.reportStartDate) &&
      /^\d{4}-\d{2}-\d{2}$/.test(props.reportEndDate) &&
      props.reportStartDate <= props.reportEndDate;
    return (
      <>
        <View style={styles.formCard}>
          <Text style={styles.sectionHeading}>Report period</Text>
          <Text style={styles.label}>Start date (YYYY-MM-DD)</Text>
          <TextInput
            style={styles.input}
            value={props.reportStartDate}
            onChangeText={props.setReportStartDate}
            placeholder="2026-01-01"
            autoCapitalize="none"
          />
          <Text style={styles.label}>End date (YYYY-MM-DD)</Text>
          <TextInput
            style={styles.input}
            value={props.reportEndDate}
            onChangeText={props.setReportEndDate}
            placeholder="2026-01-31"
            autoCapitalize="none"
          />
          <ActionButton
            label="Run report"
            disabled={props.busy || !hasValidReportRange}
            onPress={() => void performAction(async () => {
              const nextReport = await getDashboard(token, {
                start_date: props.reportStartDate,
                end_date: props.reportEndDate,
                include_orders: true,
              });
              props.setReport(nextReport);
            }, 'Report updated.', false)}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: props.busy || !hasValidReportRange }}
            disabled={props.busy || !hasValidReportRange}
            style={[styles.reportDownloadButton, (props.busy || !hasValidReportRange) && styles.disabledButton]}
            onPress={() => void performAction(async () => {
              const nextReport = await getDashboard(token, {
                start_date: props.reportStartDate,
                end_date: props.reportEndDate,
                include_orders: true,
              });
              const { createDashboardReportWorkbook } = await import('./src/dashboardReportWorkbook');
              const workbook = await createDashboardReportWorkbook(
                nextReport,
                props.reportStartDate,
                props.reportEndDate,
              );
              await saveReportWorkbook(
                workbook,
                reportFileName(user.tenant_name, props.reportStartDate, props.reportEndDate),
              );
              props.setReport(nextReport);
            }, 'Excel report downloaded.', false)}
          >
            <MaterialCommunityIcons name="download-outline" size={18} color="#7c3aed" />
            <Text style={styles.reportDownloadText}>Download Excel</Text>
          </Pressable>
        </View>
        <View style={styles.statsGrid}>
          <StatCard label="Orders in period" value={formatAmount(reportSummary?.total_orders)} />
          <StatCard label="Revenue in period" value={formatAmount(reportSummary?.total_revenue)} />
          <StatCard label="Average order value" value={formatAmount(reportSummary?.average_order_value)} />
        </View>
        <OrdersChartPanel
          token={token}
          startDate={props.ordersChartStartDate}
          endDate={props.ordersChartEndDate}
          onStartDateChange={props.setOrdersChartStartDate}
          onEndDateChange={props.setOrdersChartEndDate}
          fallbackData={props.dashboard?.orders_by_day ?? []}
        />
        <RevenueChartPanel
          token={token}
          startDate={props.revenueChartStartDate}
          endDate={props.revenueChartEndDate}
          onStartDateChange={props.setRevenueChartStartDate}
          onEndDateChange={props.setRevenueChartEndDate}
          fallbackData={props.dashboard?.revenue_by_month ?? []}
        />
        <Text style={styles.sectionHeading}>Orders in period</Text>
        {props.report?.orders_in_range?.length
          ? props.report.orders_in_range.slice(0, 50).map((order) => (
            <InfoCard
              key={order.id}
              title={`Order ${order.order_number ?? order.external_id ?? order.id.slice(-8)}`}
              body={`${order.company_name || 'Store'} · ${formatDate(order.created_at)} · ${order.status || 'Unknown'}`}
              trailing={formatAmount(order.total)}
            />
          ))
          : <EmptyState text="No orders found in this report period." />}
      </>
    );
  }

  if (screen === 'orders') {
    const ordersWithoutCompany = props.orders.filter((order) => !order.company_id);
    const unassignedSources = Array.from(new Set(
      ordersWithoutCompany.map((order) => order.source).filter((source): source is string => Boolean(source)),
    ));
    const filteredOrders = props.orders.filter((order) => {
      const query = props.orderSearch.trim().toLowerCase();
      return !query || [
        String(order.order_number ?? ''),
        order.external_id ?? '',
        order.email ?? '',
        order.company_name ?? '',
        order.status ?? '',
      ].some((value) => value.toLowerCase().includes(query));
    });
    const serviceOptions = props.carrierServices.filter(
      (item) => item.carrier_integration_id === props.selectedCarrierIntegrationId,
    );
    return (
      <>
        <TextInput
          style={styles.input}
          value={props.orderSearch}
          onChangeText={props.setOrderSearch}
          placeholder="Search orders"
          placeholderTextColor="#8b93a5"
        />
        {ordersWithoutCompany.length ? (
          <View style={styles.formCard}>
            <Text style={styles.sectionHeading}>Assign unassigned orders</Text>
            <Text style={styles.cardBody}>
              {ordersWithoutCompany.length} loaded order(s) have no company assignment. Choose a company and source to assign matching orders.
            </Text>
            <Text style={styles.label}>Company</Text>
            {props.companies.map((company) => (
              <ChoiceButton
                key={company.id}
                label={company.name}
                selected={props.backfillCompanyId === company.id}
                onPress={() => props.setBackfillCompanyId(company.id)}
              />
            ))}
            <Text style={styles.label}>Order source</Text>
            {unassignedSources.map((source) => (
              <ChoiceButton
                key={source}
                label={source}
                selected={props.backfillSource === source}
                onPress={() => props.setBackfillSource(source)}
              />
            ))}
            <ActionButton
              label="Assign to company"
              disabled={props.busy || !props.backfillCompanyId || !props.backfillSource}
              onPress={() => void performAction(async () => {
                const result = await mobileApi.backfillOrderCompany(token, props.backfillCompanyId, props.backfillSource);
                props.setBackfillCompanyId('');
                props.setBackfillSource('');
                if (!result.updated) throw new Error('No matching unassigned orders were found for that source.');
              }, 'Orders assigned to the company.')}
            />
          </View>
        ) : null}
        {props.orders.filter((order) => order.status !== 'dispatched').length ? (
          <ActionButton
            label={`Dispatch selected (${props.selectedOrderIds.length})`}
            disabled={props.busy || !props.selectedOrderIds.length}
            onPress={() => void performAction(async () => {
              const results = await Promise.all(props.selectedOrderIds.map((id) => mobileApi.dispatchOrder(token, id)));
              const errors = results.flatMap((result) => result.errors);
              if (errors.length) throw new Error(errors.map((item) => item.error).join(', '));
              props.setSelectedOrderIds(() => []);
            }, 'Selected orders dispatched.')}
          />
        ) : null}
        {!props.consignmentFormOpen ? (
          <ActionButton
            label="Add consignment"
            disabled={props.busy}
            onPress={() => props.setConsignmentFormOpen(true)}
          />
        ) : null}
        {props.consignmentFormOpen ? (
          <View style={styles.formCard}>
            <View style={styles.formCardHeader}>
              <Text style={[styles.sectionHeading, styles.formCardHeading]}>Add consignment</Text>
              <Pressable accessibilityRole="button" onPress={() => props.setConsignmentFormOpen(false)}>
                <Text style={styles.formCardCancel}>Cancel</Text>
              </Pressable>
            </View>
            <Text style={styles.cardBody}>Select orders below, then choose a carrier and service.</Text>
            <Text style={styles.label}>Carrier integration</Text>
            {props.carrierIntegrations.map((carrier) => (
              <ChoiceButton
                key={carrier.id}
                label={carrier.carrier_name || 'Carrier'}
                selected={props.selectedCarrierIntegrationId === carrier.id}
                onPress={() => {
                  props.setSelectedCarrierIntegrationId(carrier.id);
                  props.setSelectedCarrierServiceId('');
                }}
              />
            ))}
            {props.selectedCarrierIntegrationId ? (
              <>
                <Text style={styles.label}>Carrier service</Text>
                {serviceOptions.length ? serviceOptions.map((service) => (
                  <ChoiceButton
                    key={service.id}
                    label={`${service.carrier_service_name || 'Service'} ${service.carrier_service_code ? `(${service.carrier_service_code})` : ''}`}
                    selected={props.selectedCarrierServiceId === service.carrier_service_id}
                    onPress={() => props.setSelectedCarrierServiceId(service.carrier_service_id)}
                  />
                )) : <Text style={styles.cardBody}>No services are linked to this carrier yet.</Text>}
              </>
            ) : null}
            <ActionButton
              label={`Create consignments (${props.selectedOrderIds.length})`}
              disabled={props.busy || !props.selectedOrderIds.length || !props.selectedCarrierIntegrationId || !props.selectedCarrierServiceId}
              onPress={() => void performAction(async () => {
                const selectedOrders = props.orders.filter((order) => props.selectedOrderIds.includes(order.id));
                const selectedWithAddress = selectedOrders.filter((order) =>
                  Boolean(order.address?.address1 || order.address?.city || order.address?.postal_code || order.address?.country_code),
                );
                const selectedWithoutAddress = selectedOrders.length - selectedWithAddress.length;
                const result = selectedWithAddress.length
                  ? await mobileApi.createConsignments(
                    token,
                    selectedWithAddress.map((order) => order.id),
                    props.selectedCarrierIntegrationId,
                    props.selectedCarrierServiceId,
                  )
                  : { created: 0, errors: [] };
                props.setSelectedOrderIds(() => []);
                props.setConsignmentFormOpen(false);
                if (result.created > 0) await props.refreshScreen();
                const errors = result.errors ?? [];
                const details = errors.map((item) => `${item.order_id.slice(-6)}: ${formatConsignmentError(item.error)}`);
                if (selectedWithoutAddress) {
                  details.push(`${selectedWithoutAddress} selected order(s) have no shipping address and were excluded.`);
                }
                if (details.length) throw new Error(`${result.created} created. ${details.join('; ')}`);
              }, 'Consignments created.', false)}
            />
          </View>
        ) : null}
        {filteredOrders.length ? filteredOrders.map((order) => {
          const selected = props.selectedOrderIds.includes(order.id);
          const address = order.address;
          const addressText = [address?.address1, address?.city, address?.postal_code, address?.country_code]
            .filter(Boolean)
            .join(', ');
          return (
      <InfoCard
        key={order.id}
        title={`Order ${order.order_number ?? order.external_id ?? order.id.slice(-8)}`}
        body={`${order.company_name || 'Store'} · ${formatDate(order.created_at)} · ${order.status || 'Unknown'}\n${order.email || ''}${order.address?.phone ? ` · ${order.address.phone}` : ''}${addressText ? `\n${addressText}` : ''}`}
        trailing={formatAmount(order.total)}
        action={{
          label: selected ? 'Unselect' : 'Select',
          disabled: props.busy,
          onPress: () => props.setSelectedOrderIds((current) => selected
            ? current.filter((id) => id !== order.id)
            : [...current, order.id]),
        }}
      />
          );
        }) : <EmptyState text="No orders found." />}
      </>
    );
  }

  if (screen === 'products') {
    const filteredProducts = props.products.filter((product) => {
      const query = props.productSearch.trim().toLowerCase();
      return !query || [product.title, product.sku ?? '', product.product_type ?? '', product.company_name ?? '']
        .some((value) => value.toLowerCase().includes(query));
    });
    const activeCompanyIntegrations = props.companyIntegrations.filter(
      (integration) => integration.company_id === props.productCompanyId && integration.status === 1,
    );
    const targetsDaraz = props.formTargetsDaraz;
    const targetSlugs = props.productIntegrationScope === 'all'
      ? activeCompanyIntegrations.map((integration) => integration.integration_slug).filter((slug): slug is string => Boolean(slug))
      : props.productIntegrationSlugs;
    const targetsAnyStore = activeCompanyIntegrations.some(
      (integration) =>
        integration.integration_slug != null && targetSlugs.includes(integration.integration_slug),
    );
    const resetProductForm = () => {
      props.setProductTitle('');
      props.setProductSku('');
      props.setProductPrice('');
      props.setProductPriceOld('');
      props.setProductQuantity('0');
      props.setProductTags('');
      props.setProductVendor('');
      props.setProductPageTitle('');
      props.setProductMetaDescription('');
      props.setProductHandle('');
      props.setProductType('');
      props.setProductDescription('');
      props.setProductStatus('active');
      props.setProductCompanyId('');
      props.setProductImages([]);
      props.setProductImageUrl('');
      props.setProductIntegrationScope('all');
      props.setProductIntegrationSlugs([]);
      props.setDarazCategoryId('');
      props.setDarazAttributes({});
      props.setProductVariants([]);
      props.setTitleSuggestion('');
      props.setEditingProductId(null);
      props.setProductFormOpen(false);
    };
    const productFormIsOpen = props.productFormOpen || Boolean(props.editingProductId);
    const missingDarazAttributes = props.darazCategoryAttributes
      .filter((attribute) => isRequiredDarazAttribute(attribute) && !isDarazOuterIdAttribute(attribute))
      .filter((attribute) => !props.darazAttributes[attribute.name]?.trim());
    const validTitle = props.productTitle.trim();
    const openAiListing = () => {
      props.setAiListingOpen(true);
      props.setAiConfigLoading(true);
      void performAction(async () => {
        const config = await mobileApi.getAiConfig(token);
        props.setAiConfigured(config.configured);
        props.setAiModels(config.models || []);
        props.setAiModel(config.model || config.models?.[0] || '');
      }, '', false).finally(() => props.setAiConfigLoading(false));
    };
    const generateAiListing = () => void performAction(async () => {
      const keywords = props.aiKeywords.trim();
      if (!keywords) throw new Error('Enter keywords describing your product.');
      if (!props.aiConfigured) throw new Error('AI listing is not configured. Ask your administrator to configure the backend AI service.');
      props.setAiGenerating(true);
      try {
        const { listing } = await mobileApi.generateProductListing(token, keywords, props.aiModel || undefined);
        props.setProductTitle(listing.title || '');
        props.setProductSku(listing.sku?.trim() || `US-${Date.now().toString(36).toUpperCase()}`);
        props.setProductPrice(listing.price == null ? '' : String(listing.price));
        props.setProductPriceOld(listing.price_old == null ? '' : String(listing.price_old));
        props.setProductQuantity('5');
        props.setProductType(listing.product_type?.trim() || 'Accessories');
        props.setProductDescription(listing.description || '');
        props.setProductVendor(listing.vendor || '');
        props.setProductTags((listing.tags || []).join(', '));
        props.setProductPageTitle(listing.page_title || '');
        props.setProductMetaDescription(listing.meta_description || '');
        props.setProductHandle(listing.handle || '');
        props.setProductStatus('active');
        props.setEditingProductId(null);
        props.setAiListingOpen(false);
        props.setProductFormOpen(true);
      } finally {
        props.setAiGenerating(false);
      }
    }, 'AI listing generated. Review the fields before saving.', false);
    return (
      <>
        <ActionButton
          label="Generate product listing with AI"
          disabled={props.busy || props.aiConfigLoading || props.aiGenerating}
          onPress={openAiListing}
        />
        {props.aiListingOpen ? (
          <View style={styles.formCard}>
            <View style={styles.formCardHeader}>
              <Text style={[styles.sectionHeading, styles.formCardHeading]}>AI product listing</Text>
              <Pressable accessibilityRole="button" onPress={() => props.setAiListingOpen(false)}>
                <Text style={styles.formCardCancel}>Cancel</Text>
              </Pressable>
            </View>
            <Text style={styles.cardBody}>Describe your product. UniSell will draft the title, SKU, category, description, pricing and search details for you to review.</Text>
            <TextInput
              style={[styles.input, styles.multilineInput]}
              value={props.aiKeywords}
              onChangeText={props.setAiKeywords}
              multiline
              maxLength={2000}
              placeholder="For example: handmade leather wallet, brown, slim, RFID protection"
              placeholderTextColor="#8b93a5"
              textAlignVertical="top"
            />
            {props.aiModels.length ? (
              <>
                <Text style={styles.label}>AI model</Text>
                <View style={styles.choiceWrap}>{props.aiModels.map((model) => (
                  <ChoiceButton key={model} label={model} selected={props.aiModel === model} onPress={() => props.setAiModel(model)} />
                ))}</View>
              </>
            ) : null}
            {props.aiConfigLoading ? <ActivityIndicator color={BRAND_COLOR} /> : null}
            {!props.aiConfigLoading && !props.aiConfigured
              ? <Text style={styles.error}>AI listing service is not configured for this workspace.</Text>
              : null}
            <ActionButton
              label={props.aiGenerating ? 'Generating…' : 'Generate listing'}
              disabled={props.busy || props.aiGenerating || props.aiConfigLoading || !props.aiConfigured}
              onPress={generateAiListing}
            />
          </View>
        ) : null}
        <ActionButton
          label="Sync products, orders and inventory"
          disabled={props.busy}
          onPress={() => void performAction(async () => {
            const result = await mobileApi.syncAll(token);
            if (result.errors.length) {
              throw new Error(result.errors.map((item) => `${item.scope}: ${item.error}`).join('\n'));
            }
          }, 'Sync completed.')}
        />
        {!productFormIsOpen ? (
          <ActionButton label="Add product" disabled={props.busy} onPress={() => props.setProductFormOpen(true)} />
        ) : (
        <View style={styles.formCard}>
          <View style={styles.formCardHeader}>
            <Text style={[styles.sectionHeading, styles.formCardHeading]}>{props.editingProductId ? 'Edit product' : 'Add product'}</Text>
            <Pressable accessibilityRole="button" onPress={resetProductForm}>
              <Text style={styles.formCardCancel}>Cancel</Text>
            </Pressable>
          </View>
          <TextInput
            style={styles.input}
            value={props.productTitle}
            onChangeText={(value) => {
              props.setProductTitle(value);
              props.setTitleSuggestion('');
            }}
            placeholder="Product title"
            placeholderTextColor="#8b93a5"
          />
          {/[؀-ۿݐ-ݿࢠ-ࣿ]/u.test(validTitle) ? (
            <View style={styles.inlineActions}>
              <ActionButton
                label={props.titleSuggestionLoading ? 'Suggesting…' : 'Suggest English name'}
                disabled={props.busy || props.titleSuggestionLoading || !validTitle}
                onPress={() => void props.handleSuggestEnglishTitle()}
              />
              {props.titleSuggestion ? (
                <ActionButton
                  label={`Use: ${props.titleSuggestion}`}
                  disabled={props.busy}
                  onPress={() => {
                    props.setProductTitle(props.titleSuggestion);
                    props.setTitleSuggestion('');
                  }}
                />
              ) : null}
            </View>
          ) : null}
          <TextInput style={styles.input} value={props.productSku} onChangeText={props.setProductSku} placeholder="SKU (optional)" placeholderTextColor="#8b93a5" autoCapitalize="characters" />
          <TextInput style={styles.input} value={props.productPrice} onChangeText={props.setProductPrice} placeholder="Price (optional)" placeholderTextColor="#8b93a5" keyboardType="decimal-pad" />
          <TextInput style={styles.input} value={props.productPriceOld} onChangeText={props.setProductPriceOld} placeholder="Compare-at price (optional)" placeholderTextColor="#8b93a5" keyboardType="decimal-pad" />
          <TextInput style={styles.input} value={props.productQuantity} onChangeText={props.setProductQuantity} placeholder="Stock quantity" placeholderTextColor="#8b93a5" keyboardType="number-pad" />
          <TextInput style={styles.input} value={props.productType} onChangeText={props.setProductType} placeholder="Product type" placeholderTextColor="#8b93a5" />
          <TextInput style={styles.input} value={props.productDescription} onChangeText={props.setProductDescription} placeholder="Description" placeholderTextColor="#8b93a5" multiline />
          <TextInput style={styles.input} value={props.productVendor} onChangeText={props.setProductVendor} placeholder="Vendor" placeholderTextColor="#8b93a5" />
          <TextInput style={styles.input} value={props.productTags} onChangeText={props.setProductTags} placeholder="Tags (comma separated)" placeholderTextColor="#8b93a5" />
          <TextInput style={styles.input} value={props.productPageTitle} onChangeText={props.setProductPageTitle} placeholder="Search page title (optional)" placeholderTextColor="#8b93a5" maxLength={70} />
          <TextInput style={styles.input} value={props.productMetaDescription} onChangeText={props.setProductMetaDescription} placeholder="Search description (optional)" placeholderTextColor="#8b93a5" multiline maxLength={320} />
          <TextInput style={styles.input} value={props.productHandle} onChangeText={props.setProductHandle} placeholder="Product page handle (optional)" placeholderTextColor="#8b93a5" autoCapitalize="none" />
          <Text style={styles.label}>Company</Text>
          <ChoiceButton label="No company" selected={!props.productCompanyId} onPress={() => props.setProductCompanyId('')} />
          {props.companies.map((company) => (
            <ChoiceButton key={company.id} label={company.name} selected={props.productCompanyId === company.id} onPress={() => props.setProductCompanyId(company.id)} />
          ))}
          {props.productCompanyId ? (
            <>
              <Text style={styles.label}>Publish to connected stores</Text>
              <ChoiceButton
                label="All active stores"
                selected={props.productIntegrationScope === 'all'}
                onPress={() => props.setProductIntegrationScope('all')}
              />
              <ChoiceButton
                label="Choose stores"
                selected={props.productIntegrationScope === 'selected'}
                onPress={() => props.setProductIntegrationScope('selected')}
              />
              {props.productIntegrationScope === 'selected' ? activeCompanyIntegrations.map((integration) => {
                const slug = integration.integration_slug;
                if (!slug) return null;
                const selected = props.productIntegrationSlugs.includes(slug);
                return (
                  <ChoiceButton
                    key={integration.id}
                    label={integration.integration_name || slug}
                    selected={selected}
                    onPress={() => props.setProductIntegrationSlugs(selected
                      ? props.productIntegrationSlugs.filter((item) => item !== slug)
                      : [...props.productIntegrationSlugs, slug])}
                  />
                );
              }) : null}
              {!activeCompanyIntegrations.length ? (
                <Text style={styles.cardBody}>No active store integrations are connected to this company.</Text>
              ) : null}
            </>
          ) : null}
          {targetsAnyStore && !props.productType.trim() ? (
            <Text style={styles.cardBody}>A product type is required when publishing to a connected store.</Text>
          ) : null}
          {targetsAnyStore && !props.productSku.trim() ? (
            <Text style={styles.cardBody}>Add an SKU before publishing to Shopify or Daraz.</Text>
          ) : null}
          {targetsDaraz ? (
            <>
              <Text style={styles.label}>Daraz category</Text>
              {props.darazCategoriesLoading ? <ActivityIndicator color={BRAND_COLOR} /> : null}
              <ScrollView
                style={styles.darazCategoriesScroll}
                nestedScrollEnabled
                showsVerticalScrollIndicator
                keyboardShouldPersistTaps="handled"
                accessibilityLabel="Daraz categories"
              >
                {props.darazCategories.map((category) => (
                  <ChoiceButton
                    key={category.id}
                    label={category.path}
                    selected={props.darazCategoryId === category.id}
                    onPress={() => {
                      props.setDarazCategoryId(category.id);
                      props.setDarazAttributes({});
                    }}
                  />
                ))}
              </ScrollView>
              {props.darazCategories.length > 5 ? (
                <Text style={styles.statusText}>Scroll to see more categories.</Text>
              ) : null}
              {props.darazMetadataError ? <Text style={styles.error}>{props.darazMetadataError}</Text> : null}
              {props.darazCategoryAttributes.length ? (
                <>
                  <Text style={styles.label}>Daraz listing details</Text>
                  {props.darazAttributesLoading ? <ActivityIndicator color={BRAND_COLOR} /> : null}
                  {props.darazCategoryAttributes
                    .filter((attribute) => !isDarazOuterIdAttribute(attribute))
                    .map((attribute) => {
                      const options = attribute.options ?? [];
                      return (
                        <View key={attribute.name}>
                          <Text style={styles.cardBody}>
                            {attribute.label || attribute.name}{isRequiredDarazAttribute(attribute) ? ' *' : ''}
                          </Text>
                          {options.length ? options.map((option) => (
                            <ChoiceButton
                              key={option.value || option.name}
                              label={option.label || option.name}
                              selected={props.darazAttributes[attribute.name] === option.value}
                              onPress={() => props.setDarazAttributes({
                                ...props.darazAttributes,
                                [attribute.name]: option.value,
                              })}
                            />
                          )) : (
                            <TextInput
                              style={styles.input}
                              value={props.darazAttributes[attribute.name] ?? ''}
                              onChangeText={(value) => props.setDarazAttributes({
                                ...props.darazAttributes,
                                [attribute.name]: value,
                              })}
                              placeholder={attribute.label || attribute.name}
                              placeholderTextColor="#8b93a5"
                            />
                          )}
                        </View>
                      );
                    })}
                  {missingDarazAttributes.length ? (
                    <Text style={styles.cardBody}>
                      Required: {missingDarazAttributes.map((attribute) => attribute.label || attribute.name).join(', ')}
                    </Text>
                  ) : null}
                </>
              ) : null}
            </>
          ) : null}
          <Text style={styles.label}>Product images</Text>
          <ActionButton
            label={props.productImageUploading ? 'Uploading images…' : 'Choose images'}
            disabled={props.busy || props.productImageUploading}
            onPress={() => void props.handlePickProductImages()}
          />
          <TextInput
            style={styles.input}
            value={props.productImageUrl}
            onChangeText={props.setProductImageUrl}
            placeholder="Or paste an image URL (https://)"
            placeholderTextColor="#8b93a5"
            autoCapitalize="none"
            keyboardType="url"
          />
          <ActionButton
            label="Add image URL"
            disabled={props.busy || !props.productImageUrl.trim()}
            onPress={() => {
              const imageUrl = props.productImageUrl.trim();
              if (!/^https:\/\//i.test(imageUrl)) {
                Alert.alert('Invalid image URL', 'Use a secure https:// image URL.');
                return;
              }
              props.setProductImages([...props.productImages, imageUrl]);
              props.setProductImageUrl('');
            }}
          />
          {props.productImages.map((image, index) => (
            <View key={`${image}-${index}`} style={styles.inlineActions}>
              <Text style={[styles.cardBody, styles.flexText]} numberOfLines={1}>{image}</Text>
              <ActionButton
                label="Remove"
                destructive
                disabled={props.busy}
                onPress={() => props.setProductImages(props.productImages.filter((_, current) => current !== index))}
              />
            </View>
          ))}
          <Text style={styles.label}>Variants</Text>
          {props.productVariants.map((variant, index) => (
            <View key={variant.id || `variant-${index}`} style={styles.formCard}>
              <Text style={styles.cardBody}>Variant {index + 1}</Text>
              <TextInput
                style={styles.input}
                value={variant.sku ?? ''}
                onChangeText={(value) => {
                  const next = [...props.productVariants];
                  next[index] = { ...variant, sku: value };
                  props.setProductVariants(next);
                }}
                placeholder="Variant SKU"
                placeholderTextColor="#8b93a5"
                autoCapitalize="characters"
              />
              <TextInput
                style={styles.input}
                value={variant.option1 ?? ''}
                onChangeText={(value) => {
                  const next = [...props.productVariants];
                  next[index] = { ...variant, option1: value };
                  props.setProductVariants(next);
                }}
                placeholder="Option (e.g. Size)"
                placeholderTextColor="#8b93a5"
              />
              <TextInput
                style={styles.input}
                value={variant.option2 ?? ''}
                onChangeText={(value) => {
                  const next = [...props.productVariants];
                  next[index] = { ...variant, option2: value };
                  props.setProductVariants(next);
                }}
                placeholder="Option 2 (optional)"
                placeholderTextColor="#8b93a5"
              />
              <TextInput
                style={styles.input}
                value={variant.price == null ? '' : String(variant.price)}
                onChangeText={(value) => {
                  const next = [...props.productVariants];
                  next[index] = { ...variant, price: value.trim() ? Number(value) : undefined };
                  props.setProductVariants(next);
                }}
                placeholder="Variant price (optional)"
                placeholderTextColor="#8b93a5"
                keyboardType="decimal-pad"
              />
              <ActionButton
                label="Remove variant"
                destructive
                disabled={props.busy}
                onPress={() => props.setProductVariants(props.productVariants.filter((_, current) => current !== index))}
              />
            </View>
          ))}
          <ActionButton
            label="Add variant"
            disabled={props.busy}
            onPress={() => props.setProductVariants([
              ...props.productVariants,
              { sku: '', option1: '', price: undefined },
            ])}
          />
          {targetsDaraz && props.requiresDarazListing ? (
            <Text style={styles.cardBody}>A Daraz category, all required category fields, and at least one direct HTTPS image are required for a new listing.</Text>
          ) : null}
          <Text style={styles.label}>Status</Text>
          {(['active', 'draft', 'archived'] as const).map((status) => (
            <ChoiceButton key={status} label={status} selected={props.productStatus === status} onPress={() => props.setProductStatus(status)} />
          ))}
          <ActionButton
            label={props.editingProductId ? 'Save product' : 'Create product'}
            disabled={
              props.busy ||
              props.productImageUploading ||
              !props.productTitle.trim() ||
              (!!props.productPrice && !Number.isFinite(Number(props.productPrice))) ||
              (!!props.productPriceOld && !Number.isFinite(Number(props.productPriceOld))) ||
              !/^\d+$/.test(props.productQuantity) ||
              props.productVariants.some((variant) => variant.price != null && (!Number.isFinite(variant.price) || variant.price < 0)) ||
              (targetsAnyStore && (!props.productType.trim() || !props.productSku.trim())) ||
              (targetsDaraz && props.requiresDarazListing && (
                !props.darazCategoryId ||
                props.darazCategoriesLoading ||
                props.darazAttributesLoading ||
                Boolean(props.darazMetadataError) ||
                missingDarazAttributes.length > 0
              )) ||
              (targetsDaraz && Boolean(validateDarazImageUrls(props.productImages)))
            }
            onPress={() => void performAction(async () => {
              if (targetsDaraz && props.requiresDarazListing) {
                if (props.darazCategoriesLoading || props.darazAttributesLoading) {
                  throw new Error('Wait for Daraz category details to finish loading.');
                }
                if (props.darazMetadataError) throw new Error(props.darazMetadataError);
                if (!props.darazCategoryId) throw new Error('Select a category from the connected Daraz account.');
                if (missingDarazAttributes.length) {
                  throw new Error(`Complete the required Daraz fields: ${missingDarazAttributes.map((attribute) => attribute.label || attribute.name).join(', ')}.`);
                }
              }
              if (targetsDaraz) {
                const imageError = validateDarazImageUrls(props.productImages);
                if (imageError) throw new Error(imageError);
              }
              const body = {
                title: props.productTitle.trim(),
                sku: props.productSku.trim() || undefined,
                price: props.productPrice ? Number(props.productPrice) : undefined,
                price_old: props.productPriceOld ? Number(props.productPriceOld) : undefined,
                quantity: Number(props.productQuantity),
                product_type: props.productType.trim() || undefined,
                description: props.productDescription.trim() || undefined,
                tags: props.productTags.split(',').map((tag) => tag.trim()).filter(Boolean),
                vendor: targetsDaraz ? props.productVendor.trim() || 'No Brand' : props.productVendor.trim() || undefined,
                page_title: props.productPageTitle.trim() || undefined,
                meta_description: props.productMetaDescription.trim() || undefined,
                handle: props.productHandle.trim() || undefined,
                status: props.productStatus,
                company_id: props.productCompanyId || undefined,
                images: props.productImages,
                integration_scope: props.productIntegrationScope,
                integration_slugs: props.productIntegrationScope === 'selected' ? props.productIntegrationSlugs : [],
                daraz_category_id: props.darazCategoryId || undefined,
                daraz_attributes: props.darazAttributes,
                variants: props.productVariants.length ? props.productVariants : undefined,
              };
              if (props.editingProductId) {
                await mobileApi.updateProduct(token, props.editingProductId, body);
              } else {
                await mobileApi.createProduct(token, body);
              }
              resetProductForm();
            }, props.editingProductId ? 'Product updated.' : 'Product created.')}
          />
        </View>
        )}
        <TextInput style={styles.input} value={props.productSearch} onChangeText={props.setProductSearch} placeholder="Search products" placeholderTextColor="#8b93a5" />
        {filteredProducts.length ? filteredProducts.map((product) => (
          <View key={product.id} style={styles.itemCard}>
            <Text style={styles.cardTitle}>{product.title}</Text>
            <Text style={styles.cardBody}>SKU: {product.sku || '—'} · {product.status || 'active'} · Qty {formatAmount(product.quantity)}</Text>
            <Text style={styles.cardBody}>
              Shopify: {product.shopify_synced ? 'Synced' : productTargetsPlatform(product, props.companyIntegrations, 'shopify') ? 'Ready to push' : 'Not selected'}
              {' · '}
              Daraz: {product.daraz_synced ? 'Synced' : productTargetsPlatform(product, props.companyIntegrations, 'daraz') ? 'Ready to push' : 'Not selected'}
            </Text>
            <Text style={styles.trailing}>{formatAmount(product.price ?? undefined)}</Text>
            <View style={styles.inlineActions}>
              <ActionButton
                label="Edit"
                disabled={props.busy}
                onPress={() => {
                  props.setEditingProductId(product.id);
                  props.setProductFormOpen(true);
                  props.setProductTitle(product.title);
                  props.setProductSku(product.sku || '');
                  props.setProductPrice(product.price == null ? '' : String(product.price));
                  props.setProductPriceOld(product.price_old == null ? '' : String(product.price_old));
                  props.setProductQuantity(String(product.quantity ?? 0));
                  props.setProductTags((product.tags ?? []).join(', '));
                  props.setProductVendor(product.vendor || '');
                  props.setProductPageTitle(product.page_title || '');
                  props.setProductMetaDescription(product.meta_description || '');
                  props.setProductHandle(product.handle || '');
                  props.setProductType(product.product_type || '');
                  props.setProductDescription(product.description || '');
                  props.setProductStatus(product.status || 'active');
                  props.setProductCompanyId(product.company_id || '');
                  props.setProductImages(product.images || []);
                  props.setProductIntegrationScope(product.integration_scope || (product.integration_slugs?.length ? 'selected' : 'all'));
                  props.setProductIntegrationSlugs(product.integration_slugs || []);
                  props.setDarazCategoryId(product.daraz_category_id || '');
                  props.setDarazAttributes(product.daraz_attributes || {});
                  props.setProductVariants(product.variants || []);
                }}
              />
              {!product.shopify_synced && productTargetsPlatform(product, props.companyIntegrations, 'shopify') ? (
                <ActionButton
                  label="Push to Shopify"
                  disabled={props.busy}
                  onPress={() => void performAction(async () => {
                    await mobileApi.pushProductToShopify(token, product.id);
                  }, 'Product pushed to Shopify.')}
                />
              ) : null}
              {!product.daraz_synced && productTargetsPlatform(product, props.companyIntegrations, 'daraz') ? (
                <ActionButton
                  label="Push to Daraz"
                  disabled={props.busy || Boolean(validateDarazImageUrls(product.images ?? []))}
                  onPress={() => void performAction(async () => {
                    await mobileApi.pushProductToDaraz(token, product.id);
                  }, 'Product pushed to Daraz.')}
                />
              ) : null}
              <ActionButton
                label="Delete"
                destructive
                disabled={props.busy}
                onPress={() => confirmAction('Delete product?', `Delete ${product.title}? This cannot be undone.`, async () => {
                  await mobileApi.deleteProduct(token, product.id);
                })}
              />
            </View>
          </View>
        )) : <EmptyState text="No products found." />}
      </>
    );
  }

  if (screen === 'inventory') {
    const filteredInventory = props.inventory.filter((item) => {
      const query = props.inventorySearch.trim().toLowerCase();
      return !query || `${item.title} ${item.sku ?? ''}`.toLowerCase().includes(query);
    });
    return (
      <>
        <ActionButton
          label="Sync products, orders and inventory"
          disabled={props.busy}
          onPress={() => void performAction(async () => {
            const result = await mobileApi.syncAll(token);
            if (result.errors.length) {
              throw new Error(result.errors.map((item) => `${item.scope}: ${item.error}`).join('\n'));
            }
          }, 'Sync completed.')}
        />
        <TextInput style={styles.input} value={props.inventorySearch} onChangeText={props.setInventorySearch} placeholder="Search inventory" placeholderTextColor="#8b93a5" />
        {filteredInventory.length ? filteredInventory.map((item) => {
      const id = getId(item);
      const value = props.inventoryEdits[id] ?? String(item.quantity ?? 0);
      return (
        <View key={id} style={styles.itemCard}>
          <Text style={styles.cardTitle}>{item.title}</Text>
          <Text style={styles.cardBody}>SKU: {item.sku || '—'} · Allocated: {formatAmount(item.allocated)}</Text>
          <View style={styles.inlineForm}>
            <TextInput
              style={[styles.input, styles.quantityInput]}
              value={value}
              onChangeText={(text) => props.setInventoryEdits((current) => ({ ...current, [id]: text }))}
              keyboardType="number-pad"
              accessibilityLabel={`Quantity for ${item.title}`}
            />
            <ActionButton
              label="Save"
              disabled={props.busy || !/^\d+$/.test(value)}
              onPress={() => void performAction(async () => {
                await mobileApi.updateInventory(token, id, Number(value));
              }, 'Inventory updated.')}
            />
          </View>
        </View>
      );
        }) : <EmptyState text="No inventory found." />}
      </>
    );
  }

  if (screen === 'companies') {
    return (
      <>
        <View style={styles.formCard}>
          <Text style={styles.sectionHeading}>{props.editingCompanyId ? 'Edit company' : 'Add company'}</Text>
          <TextInput style={styles.input} value={props.companyName} onChangeText={props.setCompanyName} placeholder="Company name" placeholderTextColor="#8b93a5" />
          <TextInput style={styles.input} value={props.companyAddress} onChangeText={props.setCompanyAddress} placeholder="Address" placeholderTextColor="#8b93a5" />
          <TextInput style={styles.input} value={props.companyCity} onChangeText={props.setCompanyCity} placeholder="City" placeholderTextColor="#8b93a5" />
          <TextInput style={styles.input} value={props.companyPostalCode} onChangeText={props.setCompanyPostalCode} placeholder="Postal code" placeholderTextColor="#8b93a5" />
          <TextInput style={styles.input} value={props.companyCountry} onChangeText={props.setCompanyCountry} placeholder="Country code (e.g. PK)" placeholderTextColor="#8b93a5" autoCapitalize="characters" maxLength={2} />
          <ActionButton
            label={props.editingCompanyId ? 'Save company' : 'Create company'}
            disabled={props.busy || !props.companyName.trim()}
            onPress={() => void performAction(async () => {
              if (props.editingCompanyId) {
                await mobileApi.updateCompany(token, props.editingCompanyId, {
                  name: props.companyName.trim(),
                  address1: props.companyAddress.trim(),
                  city: props.companyCity.trim(),
                  postal_code: props.companyPostalCode.trim(),
                  country_code: props.companyCountry.trim(),
                });
                props.setEditingCompanyId(null);
              } else {
                await mobileApi.createCompany(token, {
                  name: props.companyName.trim(),
                  address1: props.companyAddress.trim(),
                  city: props.companyCity.trim(),
                  postal_code: props.companyPostalCode.trim(),
                  country_code: props.companyCountry.trim(),
                });
              }
              props.setCompanyName('');
              props.setCompanyAddress('');
              props.setCompanyCity('');
              props.setCompanyPostalCode('');
              props.setCompanyCountry('');
            }, props.editingCompanyId ? 'Company updated.' : 'Company created.')}
          />
        </View>
        {props.companies.length ? props.companies.map((company) => (
          <View key={company.id} style={styles.itemCard}>
            <Text style={styles.cardTitle}>{company.name}</Text>
            <Text style={styles.cardBody}>{[company.address?.address1, company.address?.city, company.address?.country_code].filter(Boolean).join(', ') || 'No address'}</Text>
            <View style={styles.inlineActions}>
              <ActionButton
                label="Edit"
                disabled={props.busy}
                onPress={() => {
                  props.setEditingCompanyId(company.id);
                  props.setCompanyName(company.name);
                  props.setCompanyAddress(company.address?.address1 || '');
                  props.setCompanyCity(company.address?.city || '');
                  props.setCompanyPostalCode(company.address?.postal_code || '');
                  props.setCompanyCountry(company.address?.country_code || '');
                }}
              />
              <ActionButton
                label="Delete"
                destructive
                disabled={props.busy}
                onPress={() => confirmAction('Delete company?', `Delete ${company.name}?`, async () => {
                  await mobileApi.deleteCompany(token, company.id);
                })}
              />
            </View>
          </View>
        )) : <EmptyState text="No companies found." />}
        <View style={styles.formCard}>
          <Text style={styles.sectionHeading}>Data cleanup</Text>
          <Text style={styles.cardBody}>
            Remove orders, products, consignments, and store integrations that reference deleted companies or missing orders.
          </Text>
          <ActionButton
            label="Clean up orphaned data"
            destructive
            disabled={props.busy}
            onPress={() => confirmAction(
              'Clean up orphaned data?',
              'This permanently deletes records linked to companies or orders that no longer exist.',
              async () => {
                await mobileApi.cleanupOrphanedData(token);
              },
            )}
          />
        </View>
      </>
    );
  }

  if (screen === 'consignments') {
    return props.consignments.length ? props.consignments.map((item) => {
      const trackingUrl = item.tracking_url?.trim();
      return (
        <View style={styles.itemCard} key={item.id}>
          <Text style={styles.cardTitle}>{item.tracking_number || 'Consignment'}</Text>
          <Text style={styles.cardBody}>
            {item.carrier_name || 'Carrier'} · {item.carrier_service_name || 'Service'} · {item.status || 'Created'}
            {'\n'}Order {item.order_id}
          </Text>
          <View style={styles.inlineActions}>
            {item.order_has_address ? (
              <ActionButton
                label="Print label"
                disabled={props.busy}
                onPress={() => void performAction(async () => {
                  const label = await mobileApi.downloadConsignmentLabel(token, item.id);
                  await saveConsignmentLabel(label.bytes, label.contentType, item.id);
                }, 'Shipping label opened.', false)}
              />
            ) : <Text style={styles.statusText}>Add a shipping address to this order to print its label.</Text>}
            {item.order_status === 'dispatched' && trackingUrl ? (
              <ActionButton
                label="Track delivery"
                disabled={props.busy}
                onPress={() => void performAction(async () => {
                  await WebBrowser.openBrowserAsync(trackingUrl);
                }, 'Tracking page opened.', false)}
              />
            ) : null}
          </View>
        </View>
      );
    }) : <EmptyState text="No consignments found." />;
  }

  if (screen === 'company-integrations') {
    const selectedIntegration = props.integrationOptions.find((option) => option.id === props.formIntegrationId);
    const isDarazIntegration = selectedIntegration?.slug === 'daraz';
    const readCredentialValues = (): Record<string, string> => {
      try {
        const parsed: unknown = JSON.parse(props.credentialsJson);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
        const values: Record<string, string> = {};
        for (const [key, value] of Object.entries(parsed)) {
          if (typeof value === 'string') values[key] = value;
        }
        return values;
      } catch {
        return {};
      }
    };
    const clearDarazTokens = (credentials: Record<string, string>): Record<string, string> => {
      const next = { ...credentials };
      delete next.access_token;
      delete next.refresh_token;
      delete next.expires_in;
      delete next.refresh_expires_in;
      next.oauth_connected = '';
      next.authorization_code = '';
      return next;
    };
    const updateDarazCredential = (key: string, value: string) => {
      const current = readCredentialValues();
      const updated = props.darazOAuthConnected && current[key] !== value
        ? clearDarazTokens(current)
        : current;
      props.setCredentialsJson(JSON.stringify({ ...updated, [key]: value }));
      if (props.darazOAuthConnected && current[key] !== value) props.setDarazOAuthConnected(false);
    };
    return (
      <>
        <View style={styles.formCard}>
          <Text style={styles.sectionHeading}>Connect a store</Text>
          <Text style={styles.label}>Company</Text>
          {props.companies.map((company) => (
            <ChoiceButton key={company.id} label={company.name} selected={props.formCompanyId === company.id} onPress={() => {
              if (props.formCompanyId !== company.id && isDarazIntegration && props.darazOAuthConnected) {
                props.setCredentialsJson(JSON.stringify(clearDarazTokens(readCredentialValues())));
                props.setDarazOAuthConnected(false);
              }
              props.setFormCompanyId(company.id);
            }} />
          ))}
          <Text style={styles.label}>Platform</Text>
          {props.integrationOptions.map((option) => (
            <ChoiceButton key={option.id} label={option.name} selected={props.formIntegrationId === option.id} onPress={() => {
              props.setFormIntegrationId(option.id);
              props.setCredentialsJson('{}');
              props.setCompanyIntegrationFeatures(['orders', 'products', 'inventory']);
              props.setDarazOAuthConnected(false);
            }} />
          ))}
          {isDarazIntegration ? (
            <>
              <Text style={styles.label}>Daraz App Key</Text>
              <TextInput
                style={styles.input}
                value={readCredentialValues().app_key || ''}
                onChangeText={(value) => updateDarazCredential('app_key', value)}
                placeholder="App Key from Daraz Open Platform"
                placeholderTextColor="#8b93a5"
                autoCapitalize="none"
              />
              <Text style={styles.label}>Daraz App Secret</Text>
              <TextInput
                style={styles.input}
                value={readCredentialValues().app_secret || ''}
                onChangeText={(value) => updateDarazCredential('app_secret', value)}
                placeholder="App Secret"
                placeholderTextColor="#8b93a5"
                secureTextEntry
                autoCapitalize="none"
              />
              <Text style={styles.cardBody}>Use the Daraz app assigned to this seller account. The secret is stored by the backend and is not shown again after saving.</Text>
              <View style={styles.inlineActions}>
                {props.darazOAuthConnected
                  ? <Text style={styles.connectedText}>Daraz account authorized</Text>
                  : <ActionButton
                    label={props.darazOAuthConnecting ? 'Connecting…' : 'Connect Daraz account'}
                    disabled={props.busy || props.darazOAuthConnecting || !props.formCompanyId}
                    onPress={() => void props.handleConnectDaraz()}
                  />}
                {props.darazOAuthConnected ? (
                  <ActionButton
                    label="Connect again"
                    disabled={props.busy || props.darazOAuthConnecting}
                    onPress={() => {
                      props.setCredentialsJson(JSON.stringify(clearDarazTokens(readCredentialValues())));
                      props.setDarazOAuthConnected(false);
                    }}
                  />
                ) : null}
              </View>
              {!props.formCompanyId ? <Text style={styles.cardBody}>Select a company before connecting Daraz.</Text> : null}
              <Text style={styles.cardBody}>The Daraz app callback must be configured as your backend&apos;s /api/daraz/callback URL.</Text>
            </>
          ) : props.integrationOptions.find((option) => option.id === props.formIntegrationId)?.credentials_schema.map((field) => (
            <TextInput
              key={field.key}
              style={styles.input}
              placeholder={field.label}
              placeholderTextColor="#8b93a5"
              onChangeText={(value) => {
                try {
                  const current = JSON.parse(props.credentialsJson) as Record<string, string>;
                  props.setCredentialsJson(JSON.stringify({ ...current, [field.key]: value }));
                } catch {
                  props.setCredentialsJson(JSON.stringify({ [field.key]: value }));
                }
              }}
              secureTextEntry={field.type === 'password'}
            />
          ))}
          {!isDarazIntegration ? <TextInput style={styles.input} value={props.credentialsJson} onChangeText={props.setCredentialsJson} placeholder="Credentials JSON" placeholderTextColor="#8b93a5" autoCapitalize="none" /> : null}
          <Text style={styles.label}>Sync features</Text>
          <View style={styles.choiceWrap}>{(['orders', 'products', 'inventory'] as const).map((feature) => (
            <ChoiceButton
              key={feature}
              label={feature[0].toUpperCase() + feature.slice(1)}
              selected={props.companyIntegrationFeatures.includes(feature)}
              onPress={() => props.setCompanyIntegrationFeatures((current) =>
                current.includes(feature) ? current.filter((value) => value !== feature) : [...current, feature],
              )}
            />
          ))}</View>
          <ActionButton
            label="Connect store"
            disabled={props.busy || props.darazOAuthConnecting || !props.formCompanyId || !props.formIntegrationId}
            onPress={() => void performAction(async () => {
              if (isDarazIntegration && !props.darazOAuthConnected) {
                throw new Error('Connect and authorize the Daraz seller account before saving this integration.');
              }
              let credentials: Record<string, string>;
              try {
                credentials = JSON.parse(props.credentialsJson) as Record<string, string>;
              } catch {
                throw new Error('Credentials must be valid JSON.');
              }
              await mobileApi.createCompanyIntegration(token, {
                company_id: props.formCompanyId,
                integration_id: props.formIntegrationId,
                credentials,
                status: 1,
                features: props.companyIntegrationFeatures,
              });
              props.setFormCompanyId('');
              props.setFormIntegrationId('');
              props.setCredentialsJson('{}');
            }, 'Store connected.')}
          />
        </View>
        {props.companyIntegrations.length ? props.companyIntegrations.map((item) => (
      <View key={item.id} style={styles.itemCard}>
        <Text style={styles.cardTitle}>{item.integration_name || 'Store integration'}</Text>
        <Text style={styles.cardBody}>{item.company_name || 'Company'} · {item.status === 1 ? 'Active' : 'Inactive'}{item.features?.length ? ` · ${item.features.join(', ')}` : ''}</Text>
        <View style={styles.inlineActions}>
          <ActionButton
            label={item.status === 1 ? 'Deactivate' : 'Activate'}
            disabled={props.busy}
            onPress={() => void performAction(async () => {
              await mobileApi.updateCompanyIntegration(token, item.id, item.status === 1 ? 0 : 1);
            }, 'Integration updated.')}
          />
          <ActionButton
            label="Remove"
            destructive
            disabled={props.busy}
            onPress={() => confirmAction('Remove store integration?', `Remove ${item.integration_name || 'this integration'}?`, async () => {
              await mobileApi.deleteCompanyIntegration(token, item.id);
            })}
          />
        </View>
      </View>
        )) : <EmptyState text="No store connections found." />}
      </>
    );
  }

  if (screen === 'carrier-integrations') {
    return (
      <>
        <View style={styles.formCard}>
          <Text style={styles.sectionHeading}>Connect a carrier</Text>
          {props.carrierOptions.map((carrier) => (
            <ChoiceButton key={carrier.id} label={carrier.name} selected={props.formCarrierId === carrier.id} onPress={() => {
              props.setFormCarrierId(carrier.id);
              props.setCredentialsJson('{}');
            }} />
          ))}
          {props.carrierOptions.find((carrier) => carrier.id === props.formCarrierId)?.credentials_schema.map((field) => (
            <TextInput
              key={field.key}
              style={styles.input}
              placeholder={field.label}
              placeholderTextColor="#8b93a5"
              secureTextEntry={field.type === 'password'}
              onChangeText={(value) => {
                try {
                  const current = JSON.parse(props.credentialsJson) as Record<string, string>;
                  props.setCredentialsJson(JSON.stringify({ ...current, [field.key]: value }));
                } catch {
                  props.setCredentialsJson(JSON.stringify({ [field.key]: value }));
                }
              }}
            />
          ))}
          <TextInput style={styles.input} value={props.credentialsJson} onChangeText={props.setCredentialsJson} placeholder="Credentials JSON" placeholderTextColor="#8b93a5" autoCapitalize="none" />
          <ActionButton
            label="Connect carrier"
            disabled={props.busy || !props.formCarrierId}
            onPress={() => void performAction(async () => {
              let credentials: Record<string, string>;
              try {
                credentials = JSON.parse(props.credentialsJson) as Record<string, string>;
              } catch {
                throw new Error('Credentials must be valid JSON.');
              }
              await mobileApi.createCarrierIntegration(token, {
                carrier_id: props.formCarrierId,
                credentials,
                status: 1,
              });
              props.setFormCarrierId('');
              props.setCredentialsJson('{}');
            }, 'Carrier connected.')}
          />
        </View>
        {props.carrierIntegrations.length ? props.carrierIntegrations.map((item) => (
      <View key={item.id} style={styles.itemCard}>
        <Text style={styles.cardTitle}>{item.carrier_name || 'Carrier'}</Text>
        <Text style={styles.cardBody}>{item.status === 1 ? 'Active carrier account' : 'Inactive carrier account'}</Text>
        <View style={styles.inlineActions}>
          <ActionButton
            label={item.status === 1 ? 'Deactivate' : 'Activate'}
            disabled={props.busy}
            onPress={() => void performAction(async () => {
              await mobileApi.updateCarrierIntegration(token, item.id, item.status === 1 ? 0 : 1);
            }, 'Carrier updated.')}
          />
          <ActionButton
            label="Remove"
            destructive
            disabled={props.busy}
            onPress={() => confirmAction('Remove carrier?', `Remove ${item.carrier_name || 'this carrier'}?`, async () => {
              await mobileApi.deleteCarrierIntegration(token, item.id);
            })}
          />
        </View>
      </View>
        )) : <EmptyState text="No carrier integrations found." />}
      </>
    );
  }

  if (screen === 'carrier-services') {
    const activeCarrier = props.carrierIntegrations.find((item) => item.id === props.serviceCarrierId);
    const availableServices = props.carrierServiceOptions.filter((item) => item.carrier_id === activeCarrier?.carrier_id);
    return (
      <>
        <View style={styles.formCard}>
          <Text style={styles.sectionHeading}>Add carrier service</Text>
          {props.carrierIntegrations.map((integration) => (
            <ChoiceButton key={integration.id} label={integration.carrier_name || 'Carrier'} selected={props.serviceCarrierId === integration.id} onPress={() => {
              props.setServiceCarrierId(integration.id);
              props.setServiceOptionId('');
            }} />
          ))}
          {availableServices.map((service) => (
            <ChoiceButton key={service.id} label={`${service.name} (${service.code})`} selected={props.serviceOptionId === service.id} onPress={() => props.setServiceOptionId(service.id)} />
          ))}
          <ActionButton
            label="Add service"
            disabled={props.busy || !props.serviceCarrierId || !props.serviceOptionId}
            onPress={() => void performAction(async () => {
              await mobileApi.createCarrierIntegrationService(token, props.serviceCarrierId, props.serviceOptionId);
              props.setServiceOptionId('');
            }, 'Carrier service added.')}
          />
        </View>
        {props.carrierServices.length ? props.carrierServices.map((item) => (
      <InfoCard
        key={item.id}
        title={item.carrier_service_name || 'Carrier service'}
        body={item.carrier_service_code || 'Service enabled'}
        action={{
          label: 'Remove',
          destructive: true,
          disabled: props.busy,
          onPress: () => confirmAction('Remove carrier service?', `Remove ${item.carrier_service_name || 'this service'}?`, async () => {
            await mobileApi.deleteCarrierIntegrationService(token, item.id);
          }),
        }}
      />
        )) : <EmptyState text="No carrier services configured." />}
      </>
    );
  }

  if (screen === 'tenants') {
    return props.tenants.length ? props.tenants.map((tenant) => (
      <View key={tenant.id} style={styles.itemCard}>
        <Text style={styles.cardTitle}>{tenant.tenant_name}</Text>
        <Text style={styles.cardBody}>{tenant.email}</Text>
        <Text style={styles.statusText}>Status: {tenant.status} · {formatDate(tenant.created_at)}</Text>
        {tenant.status === 'pending' ? (
          <View style={styles.inlineActions}>
            <ActionButton
              label={props.tenantActionId === tenant.id ? 'Working…' : 'Approve'}
              disabled={props.busy || !!props.tenantActionId}
              onPress={() => {
                props.setTenantActionId(tenant.id);
                void performAction(async () => {
                  try {
                    await mobileApi.setTenantStatus(token, tenant.id, 'approve');
                  } finally {
                    props.setTenantActionId('');
                  }
                }, 'Tenant approved.');
              }}
            />
            <ActionButton
              label="Reject"
              destructive
              disabled={props.busy || !!props.tenantActionId}
              onPress={() => confirmAction('Reject tenant?', `Reject ${tenant.tenant_name}?`, async () => {
                props.setTenantActionId(tenant.id);
                try {
                  await mobileApi.setTenantStatus(token, tenant.id, 'reject');
                } finally {
                  props.setTenantActionId('');
                }
              })}
            />
          </View>
        ) : null}
      </View>
    )) : <EmptyState text="No tenant registrations found." />;
  }

  return null;
}

type AccountScreenProps = {
  screen: 'profile' | 'settings' | 'help-support';
  token: string;
  user: MobileUser;
  themePreference: 'system' | 'light' | 'dark';
  updateTheme: (preference: 'system' | 'light' | 'dark') => Promise<void>;
  accentColor: string;
  updateAccentColor: (color: string) => Promise<void>;
  textScale: number;
  updateTextScale: (scale: number) => Promise<void>;
  refreshKey: number;
  onProfileUpdated: (result: ProfileUpdate) => Promise<void>;
  onCurrentSessionRevoked: () => Promise<void>;
  confirmAction: (title: string, message: string, action: () => Promise<void>) => void;
};

const SUPPORT_CATEGORIES = ['Account', 'Product', 'Order', 'Integration', 'Other'];
const SUPPORT_PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'];
const ACCENT_OPTIONS = [
  { name: 'Blue', color: '#465fff' },
  { name: 'Slate', color: '#64748b' },
  { name: 'Sky', color: '#0ea5e9' },
  { name: 'Teal', color: '#14b8a6' },
  { name: 'Green', color: '#22c55e' },
  { name: 'Amber', color: '#eab308' },
  { name: 'Orange', color: '#f97316' },
  { name: 'Rose', color: '#f43f5e' },
  { name: 'Purple', color: '#a855f7' },
  { name: 'Indigo', color: '#6366f1' },
];
const SUPPORT_FAQS = [
  { category: 'Getting started', question: 'How do I get started?', answer: 'Add a company, connect a sales channel under Integrations, then sync your products and orders. Follow the setup guide below for a walkthrough.' },
  { category: 'Products', question: 'How do I add or edit a product?', answer: 'Open Products and use Add product, or select an existing product to edit. Review its SKU, company, channel, and listing details before saving.' },
  { category: 'Orders', question: 'How do I sync orders?', answer: 'Connect and configure a supported company integration, then use Sync from the dashboard or relevant orders page. Imported orders appear in Orders.' },
  { category: 'Integrations', question: 'How do I connect a sales channel?', answer: 'Create a company, open Company Integrations, select the channel, enter the required credentials or authorize the account, then activate it.' },
  { category: 'Products', question: 'Why are products or stock not syncing?', answer: 'Check the integration status and credentials, required SKU/category/image data, and the integration sync features. Then retry the sync.' },
  { category: 'Account & security', question: 'How do I change my password?', answer: 'Open Profile, enter your current password and a new password of at least 12 characters, then save.' },
  { category: 'Account & security', question: 'How can I secure my account?', answer: 'Use a unique strong password and review active sessions in Profile. Revoke sessions you do not recognize.' },
];
const SUPPORT_GUIDES = [
  {
    title: 'Set up a company and start using UniSell',
    category: 'Getting started',
    steps: [
      'Open Setup > Companies and add your business name and ship-from address.',
      'Open Company Integrations, choose the company and sales channel, enter credentials or authorize the account, enable sync features, then save.',
      'Review imported listings or create products. Check the company, SKU, price, category, variants, and channel selection.',
      'Review inventory and sync results. Configure courier accounts and carrier services before creating consignments.',
    ],
  },
  {
    title: 'Add, edit, publish, and remove products',
    category: 'Products',
    steps: [
      'Create a product with its name, unique SKU, price, stock, description, images, tags, and variants.',
      'Choose the company and target channels. Daraz listings may require a category, attributes, and direct HTTPS image URLs.',
      'Save and review sync status; saving locally does not guarantee a marketplace listing was created.',
      'Search and filter listings, then select Edit, Delete, Push to Shopify, or Push to Daraz for eligible products.',
      'Review the result and correct missing credentials or required listing data before retrying.',
    ],
  },
  {
    title: 'Manage inventory accurately',
    category: 'Inventory',
    steps: [
      'Available is on-hand stock, Allocated is reserved for orders, and Free is the remaining available stock.',
      'Search by product, SKU, or variant; filter by company, platform, or category; sort by newest, name, or free stock.',
      'Edit a product quantity to update local inventory and supported connected channels.',
      'Use Sync to import or update channel data and review any warnings.',
    ],
  },
  {
    title: 'Review and prepare orders for shipping',
    category: 'Orders',
    steps: [
      'Orders are imported from active company integrations with order sync enabled.',
      'Filter by company, include or hide dispatched orders, and select eligible orders with valid shipping addresses.',
      'Assign unassigned orders to a company when needed.',
      'Choose Create consignment, then select a carrier integration and service to book shipments.',
    ],
  },
  {
    title: 'Print labels, dispatch, and track shipments',
    category: 'Consignments',
    steps: [
      'Configure an active carrier integration, service mapping, and company ship-from address.',
      'Create consignments from eligible orders and review their addresses.',
      'Download or share the carrier label, dispatch the shipment, and use tracking details to follow delivery.',
      'If booking fails, verify credentials, service mapping, addresses, and the carrier response.',
    ],
  },
  {
    title: 'Connect marketplaces and manage sync',
    category: 'Integrations',
    steps: [
      'Create a company, add a company integration, and choose the channel.',
      'Enter the requested credentials. For Daraz, complete OAuth and save promptly.',
      'Enable the products, orders, and inventory features the connection should sync.',
      'Review sync status and warnings; check credentials, feature selection, SKU, category, and image requirements.',
    ],
  },
  {
    title: 'Connect courier accounts and service codes',
    category: 'Shipping setup',
    steps: [
      'Add a carrier integration, select the courier, enter credentials, and activate it.',
      'Add a carrier service and map the service code supplied by the courier.',
      'Create a consignment and select the active courier and mapped service.',
      'Update credentials or service mappings when the courier changes them; deactivate unused carriers.',
    ],
  },
  {
    title: 'Update account and protect access',
    category: 'Account & security',
    steps: [
      'Open Profile to update your name, avatar, or email.',
      'Change your password using your current password and a unique password of at least 12 characters.',
      'Review active sessions and revoke sessions you do not recognize or no longer use.',
      'Never include passwords or API secrets in support messages.',
    ],
  },
];

function AccountScreen(props: AccountScreenProps) {
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [profileName, setProfileName] = useState(props.user.name || props.user.tenant_name || '');
  const [profileEmail, setProfileEmail] = useState(props.user.email);
  const [profileAvatar, setProfileAvatar] = useState(props.user.avatar || '');
  const [initialProfile, setInitialProfile] = useState({
    name: props.user.name || props.user.tenant_name || '',
    email: props.user.email,
    avatar: props.user.avatar || '',
  });
  const [profileUser, setProfileUser] = useState(props.user);
  const [pendingEmail, setPendingEmail] = useState(props.user.pending_email || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [supportContext, setSupportContext] = useState<SupportContext | null>(null);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [adminTickets, setAdminTickets] = useState<SupportTicket[]>([]);
  const [supportQuery, setSupportQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Account');
  const [priority, setPriority] = useState('Normal');
  const [description, setDescription] = useState('');
  const [attachment, setAttachment] = useState<{ name: string; content_type: string; data: string; size: number } | null>(null);
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});
  const [supportLoaded, setSupportLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        if (props.screen === 'profile') {
          const [profileResult, currentSessions] = await Promise.all([
            mobileApi.getProfile(props.token),
            mobileApi.getActiveSessions(props.token),
          ]);
          if (!active) return;
          const profile = profileResult.user;
          setProfileUser(profile);
          const values = {
            name: profile.name || profile.tenant_name || '',
            email: profile.email,
            avatar: profile.avatar || '',
          };
          setProfileName(values.name);
          setProfileEmail(values.email);
          setProfileAvatar(values.avatar);
          setInitialProfile(values);
          setPendingEmail(profile.pending_email || '');
          setSessions(currentSessions);
          setProfileLoaded(true);
        } else if (props.screen === 'help-support') {
          const [context, ownTickets, staffTickets] = await Promise.all([
            mobileApi.getSupportContext(props.token),
            mobileApi.getSupportTickets(props.token),
            props.user.role === 'superadmin'
              ? mobileApi.getAdminSupportTickets(props.token)
              : Promise.resolve([] as SupportTicket[]),
          ]);
          if (!active) return;
          setSupportContext(context);
          setTickets(ownTickets);
          setAdminTickets(staffTickets);
          setSupportLoaded(true);
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load this account screen.');
      } finally {
        if (active) setLoading(false);
      }
    };
    if (props.screen === 'profile' || props.screen === 'help-support') void load();
    return () => {
      active = false;
    };
  }, [props.refreshKey, props.screen, props.token, props.user.role]);

  const profileDirty =
    profileName.trim() !== initialProfile.name ||
    profileEmail.trim() !== initialProfile.email ||
    profileAvatar !== initialProfile.avatar ||
    newPassword.length > 0;

  const runAction = async (action: () => Promise<void>, successMessage?: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      if (successMessage) setNotice(successMessage);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'The requested action failed.');
    } finally {
      setBusy(false);
    }
  };

  const selectImage = async (maximumBytes: number): Promise<{ name: string; content_type: string; data: string; size: number } | null> => {
    if (Platform.OS !== 'web') {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) throw new Error('Photo library permission is required to choose an image.');
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: false,
      base64: true,
      quality: 0.85,
    });
    if (result.canceled) return null;
    const asset = result.assets?.[0];
    if (!asset?.base64) throw new Error('Could not read the selected image. Please try again.');
    const mimeType = asset.mimeType || 'image/jpeg';
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(mimeType)) {
      throw new Error('Choose a PNG, JPEG, or WebP image.');
    }
    const size = asset.fileSize ?? 0;
    if (size > maximumBytes) throw new Error(`The selected image must be ${maximumBytes === 1048576 ? '1 MB' : '5 MB'} or smaller.`);
    return {
      name: asset.fileName || `image.${mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg'}`,
      content_type: mimeType,
      data: `data:${mimeType};base64,${asset.base64}`,
      size,
    };
  };

  const selectSupportAttachment = async (maximumBytes: number): Promise<{ name: string; content_type: string; data: string; size: number } | null> => {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled) return null;
    const asset = result.assets[0];
    const name = asset.name || 'attachment';
    const extension = name.split('.').pop()?.toLowerCase();
    const extensionType = extension === 'pdf'
      ? 'application/pdf'
      : extension === 'png'
        ? 'image/png'
        : extension === 'jpg' || extension === 'jpeg'
          ? 'image/jpeg'
          : extension === 'webp'
            ? 'image/webp'
            : '';
    const mimeType = asset.mimeType?.toLowerCase() || '';
    const supportedTypes = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
    const contentType = supportedTypes.includes(mimeType)
      ? mimeType
      : !mimeType || mimeType === 'application/octet-stream'
        ? extensionType
        : '';
    if (!supportedTypes.includes(contentType)) {
      throw new Error('Choose a PNG, JPEG, WebP, or PDF attachment.');
    }
    const file = new File(asset.uri);
    const size = asset.size ?? file.size;
    if (!Number.isFinite(size) || size > maximumBytes) {
      throw new Error('The selected attachment must be 5 MB or smaller.');
    }
    const base64 = await file.base64();
    return {
      name,
      content_type: contentType,
      data: `data:${contentType};base64,${base64}`,
      size,
    };
  };

  const saveProfile = () => runAction(async () => {
    const name = profileName.trim();
    const emailAddress = profileEmail.trim();
    if (!name || name.length > 100) throw new Error('Name must be between 1 and 100 characters.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAddress)) throw new Error('Enter a valid email address.');
    if (newPassword && newPassword.length < 12) throw new Error('New passwords must be at least 12 characters.');
    const emailChanged = emailAddress.toLowerCase() !== profileUser.email.toLowerCase();
    if ((emailChanged || newPassword) && !currentPassword) {
      throw new Error('Enter your current password to change your email or password.');
    }
    const result = await mobileApi.updateProfile(props.token, {
      name,
      email: emailAddress,
      avatar: profileAvatar,
      ...(currentPassword ? { current_password: currentPassword } : {}),
      ...(newPassword ? { password: newPassword } : {}),
    });
    await props.onProfileUpdated(result);
    setProfileUser(result.user);
    const updated = {
      name: result.user.name || result.user.tenant_name || '',
      email: result.user.email,
      avatar: result.user.avatar || '',
    };
    setProfileName(updated.name);
    setProfileEmail(updated.email);
    setProfileAvatar(updated.avatar);
    setInitialProfile(updated);
    setPendingEmail(result.pending_email || result.user.pending_email || '');
    setCurrentPassword('');
    setNewPassword('');
    setNotice(result.pending_email
      ? `A confirmation link was sent to ${result.pending_email}. Your current email remains active until you confirm it.`
      : result.password_notice_sent === false
        ? 'Profile updated, but the password-change notice email could not be sent.'
        : 'Your profile has been updated.');
    if (result.password_notice_sent === false) {
      setError('Password-change notice email could not be sent. Check the backend email configuration.');
    }
    setSessions(await mobileApi.getActiveSessions(result.token || props.token));
  });

  const sendVerification = () => runAction(async () => {
    const result = await mobileApi.sendEmailVerification(props.token);
    setNotice(result.message);
  });

  const revokeSession = (session: ActiveSession) => props.confirmAction(
    session.current ? 'Sign out this device?' : 'Sign out this session?',
    session.current ? 'You will need to sign in again on this device.' : 'This device will be signed out.',
    async () => {
      await mobileApi.revokeSession(props.token, session.id);
      if (session.current) {
        await props.onCurrentSessionRevoked();
      } else {
        setSessions((current) => current.filter((item) => item.id !== session.id));
        setNotice('That login has been signed out.');
      }
    },
  );

  const reloadSupport = async () => {
    const [ownTickets, staffTickets] = await Promise.all([
      mobileApi.getSupportTickets(props.token),
      props.user.role === 'superadmin'
        ? mobileApi.getAdminSupportTickets(props.token)
        : Promise.resolve([] as SupportTicket[]),
    ]);
    setTickets(ownTickets);
    setAdminTickets(staffTickets);
  };

  const submitTicket = () => runAction(async () => {
    if (!subject.trim() || subject.trim().length > 160) throw new Error('Enter a subject of up to 160 characters.');
    if (!description.trim() || description.trim().length > 10000) throw new Error('Enter a description of up to 10,000 characters.');
    const created = await mobileApi.createSupportTicket(props.token, {
      subject: subject.trim(),
      category,
      priority,
      description: description.trim(),
      ...(attachment ? { attachment } : {}),
    });
    setSubject('');
    setDescription('');
    setAttachment(null);
    await reloadSupport();
    setNotice(`Support request ${created.ticket_number} submitted.`);
  });

  const replyToTicket = (ticket: SupportTicket) => runAction(async () => {
    const message = (ticketReplies[ticket.id] || '').trim();
    if (!message) throw new Error('Enter a reply before sending.');
    await mobileApi.replyToSupportTicket(props.token, ticket.id, message);
    setTicketReplies((current) => ({ ...current, [ticket.id]: '' }));
    await reloadSupport();
    setNotice('Your reply was sent.');
  });

  const replyAsStaff = (ticket: SupportTicket) => runAction(async () => {
    const message = (ticketReplies[ticket.id] || '').trim();
    if (!message) throw new Error('Enter a reply before sending.');
    await mobileApi.replyToAdminSupportTicket(props.token, ticket.id, message);
    setTicketReplies((current) => ({ ...current, [ticket.id]: '' }));
    await reloadSupport();
    setNotice('Support reply sent.');
  });

  const updateTicketStatus = (ticket: SupportTicket, status: 'Open' | 'In progress' | 'Resolved') =>
    runAction(async () => {
      await mobileApi.updateSupportTicketStatus(props.token, ticket.id, status);
      await reloadSupport();
      setNotice(`Ticket status changed to ${status}.`);
    });

  if (props.screen === 'settings') {
    return (
      <>
        <View style={styles.formCard}>
          <Text style={styles.sectionHeading}>Overall appearance</Text>
          <Text style={styles.cardBody}>Choose whether UniSell follows your device or uses a fixed color mode.</Text>
          <View style={styles.inlineActions}>
            {(['system', 'light', 'dark'] as const).map((value) => (
              <ChoiceButton
                key={value}
                label={value === 'system' ? 'System' : value === 'light' ? 'Light' : 'Dark'}
                selected={props.themePreference === value}
                accentColor={props.accentColor}
                onPress={() => void props.updateTheme(value)}
              />
            ))}
          </View>
        </View>
        <View style={styles.formCard}>
          <Text style={styles.sectionHeading}>Accent color</Text>
          <Text style={styles.cardBody}>Choose the accent used by mobile navigation and account controls.</Text>
          <View style={styles.paletteGrid}>
            {ACCENT_OPTIONS.map((option) => (
              <Pressable
                key={option.name}
                accessibilityRole="button"
                accessibilityLabel={`${option.name} accent`}
                accessibilityState={{ selected: props.accentColor === option.color }}
                onPress={() => void props.updateAccentColor(option.color)}
                style={[
                  styles.paletteOption,
                  { borderColor: props.accentColor === option.color ? option.color : '#d0d5dd' },
                ]}
              >
                <View style={[styles.paletteSwatch, { backgroundColor: option.color }]} />
                <Text style={styles.choiceButtonText}>{option.name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={styles.formCard}>
          <Text style={styles.sectionHeading}>Text size</Text>
          <Text style={styles.cardBody}>Adjust the size of primary screen headings for comfortable reading.</Text>
          <View style={styles.choiceWrap}>
            {[0.9, 1, 1.1, 1.2].map((scale) => (
              <ChoiceButton
                key={scale}
                label={scale === 0.9 ? 'Small' : scale === 1 ? 'Default' : scale === 1.1 ? 'Large' : 'Largest'}
                selected={props.textScale === scale}
                accentColor={props.accentColor}
                onPress={() => void props.updateTextScale(scale)}
              />
            ))}
          </View>
        </View>
        <InfoCard title="Account and data" body="Your sign-in is securely saved on this device until the session expires or you sign out. UniSell data is loaded through the configured backend." />
      </>
    );
  }

  if (props.screen === 'profile') {
    const emailVerified = profileUser.email_verified === true;
    return (
      <>
        {loading && !profileLoaded ? <ActivityIndicator color={props.accentColor} /> : null}
        {profileLoaded ? (
          <>
            <View style={styles.formCard}>
              <Text style={styles.sectionHeading}>Account details</Text>
              <View style={styles.avatarRow}>
                {profileAvatar
                  ? <Image source={{ uri: profileAvatar }} style={styles.profileAvatar} accessibilityLabel="Profile avatar" />
                  : <View style={styles.profileAvatarFallback}><Text style={styles.profileAvatarInitial}>{(profileName.trim().charAt(0) || '?').toUpperCase()}</Text></View>}
                <View style={styles.avatarActions}>
                  <ActionButton
                    label="Choose avatar"
                    disabled={busy}
                    accentColor={props.accentColor}
                    onPress={() => void runAction(async () => {
                      const image = await selectImage(1024 * 1024);
                      if (image) setProfileAvatar(image.data);
                    })}
                  />
                  {profileAvatar ? (
                    <ActionButton label="Remove avatar" destructive accentColor={props.accentColor} onPress={() => setProfileAvatar('')} />
                  ) : null}
                  <Text style={styles.cardBody}>PNG, JPEG, or WebP; up to 1 MB.</Text>
                </View>
              </View>
              <Text style={styles.label}>Name</Text>
              <TextInput style={styles.input} value={profileName} onChangeText={setProfileName} maxLength={100} autoComplete="name" />
              <Text style={styles.label}>Email · {emailVerified ? 'Verified' : 'Not verified'}</Text>
              <TextInput
                style={styles.input}
                value={profileEmail}
                onChangeText={setProfileEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
              />
              {pendingEmail ? <Text style={styles.cardBody}>Confirmation pending for {pendingEmail}. Your current address remains active.</Text> : null}
              {!emailVerified ? <ActionButton label="Send verification link" disabled={busy} accentColor={props.accentColor} onPress={() => void sendVerification()} /> : null}
              <Text style={styles.label}>Current password</Text>
              <TextInput
                style={styles.input}
                value={currentPassword}
                onChangeText={setCurrentPassword}
                placeholder="Required to change email or password"
                placeholderTextColor="#8b93a5"
                secureTextEntry
                autoComplete="current-password"
              />
              <Text style={styles.label}>New password</Text>
              <TextInput
                style={styles.input}
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="Leave blank to keep current password"
                placeholderTextColor="#8b93a5"
                secureTextEntry
                autoComplete="new-password"
              />
              <Text style={styles.cardBody}>Use at least 12 characters and a unique password. Your other sessions are revoked after a password change.</Text>
              <ActionButton label={busy ? 'Saving…' : 'Save changes'} disabled={busy || !profileDirty} accentColor={props.accentColor} onPress={() => void saveProfile()} />
              <Text style={styles.statusText}>Account type: {profileUser.role} · Member since: {formatDate(profileUser.member_since || '')} · Last login: {formatDate(profileUser.last_login_at || '')}</Text>
            </View>
            <View style={styles.formCard}>
              <Text style={styles.sectionHeading}>Active sessions</Text>
              <Text style={styles.cardBody}>Devices currently signed in to your account.</Text>
              {sessions.length ? sessions.map((session) => (
                <View style={styles.sessionRow} key={session.id}>
                  <View style={styles.flexText}>
                    <Text style={styles.cardTitle}>{session.current ? 'This device' : session.user_agent || 'Unknown device'}</Text>
                    <Text style={styles.cardBody}>{session.ip_address || 'IP unavailable'} · Last active {formatDate(session.last_seen_at)}</Text>
                  </View>
                  <ActionButton
                    label={session.current ? 'Sign out' : 'Revoke'}
                    destructive
                    disabled={busy}
                    accentColor={props.accentColor}
                    onPress={() => revokeSession(session)}
                  />
                </View>
              )) : <EmptyState text="No active sessions found." />}
            </View>
          </>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      </>
    );
  }

  const matchingFaqs = SUPPORT_FAQS.filter((faq) =>
    `${faq.question} ${faq.answer}`.toLowerCase().includes(supportQuery.trim().toLowerCase()),
  );
  const matchingGuides = SUPPORT_GUIDES.filter((guide) =>
    `${guide.title} ${guide.category} ${guide.steps.join(' ')}`.toLowerCase().includes(supportQuery.trim().toLowerCase()),
  );
  return (
    <>
      {loading && !supportLoaded ? <ActivityIndicator color={props.accentColor} /> : null}
      <View style={styles.formCard}>
        <Text style={styles.sectionHeading}>Help & support</Text>
        <Text style={styles.cardBody}>Search FAQs and task guides, then submit and track a support request.</Text>
        <TextInput
          style={styles.input}
          value={supportQuery}
          onChangeText={setSupportQuery}
          placeholder="Search FAQs and task guides"
          placeholderTextColor="#8b93a5"
          accessibilityLabel="Search help articles"
        />
        {matchingFaqs.length ? matchingFaqs.map((faq) => (
          <View key={faq.question} style={styles.faqCard}>
            <Text style={styles.statusText}>{faq.category}</Text>
            <Text style={styles.cardTitle}>{faq.question}</Text>
            <Text style={styles.cardBody}>{faq.answer}</Text>
          </View>
        )) : <EmptyState text="No help articles match your search." />}
      </View>

      <View style={styles.formCard}>
        <Text style={styles.sectionHeading}>Task guides</Text>
        {matchingGuides.length ? matchingGuides.map((guide) => (
          <View style={styles.faqCard} key={guide.title}>
            <Text style={styles.statusText}>{guide.category}</Text>
            <Text style={styles.cardTitle}>{guide.title}</Text>
            {guide.steps.map((step, index) => (
              <Text style={styles.cardBody} key={`${guide.title}-${index}`}>{index + 1}. {step}</Text>
            ))}
          </View>
        )) : <EmptyState text="No task guides match your search." />}
      </View>

      <View style={styles.formCard}>
        <Text style={styles.sectionHeading}>Submit a support request</Text>
        {supportContext?.expected_response ? <Text style={styles.cardBody}>Expected response: {supportContext.expected_response}</Text> : null}
        <Text style={styles.label}>Subject</Text>
        <TextInput style={styles.input} value={subject} onChangeText={setSubject} maxLength={160} placeholder="Briefly describe the issue" placeholderTextColor="#8b93a5" />
        <Text style={styles.label}>Category</Text>
        <View style={styles.choiceWrap}>{SUPPORT_CATEGORIES.map((item) => (
          <ChoiceButton key={item} label={item} selected={category === item} accentColor={props.accentColor} onPress={() => setCategory(item)} />
        ))}</View>
        <Text style={styles.label}>Priority</Text>
        <View style={styles.choiceWrap}>{SUPPORT_PRIORITIES.map((item) => (
          <ChoiceButton key={item} label={item} selected={priority === item} accentColor={props.accentColor} onPress={() => setPriority(item)} />
        ))}</View>
        <Text style={styles.label}>Description</Text>
        <TextInput
          style={[styles.input, styles.multilineInput]}
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={10000}
          placeholder="Describe what happened and what you expected."
          placeholderTextColor="#8b93a5"
          textAlignVertical="top"
        />
        <ActionButton
          label={attachment ? `Attachment: ${attachment.name}` : 'Attach image or PDF (optional)'}
          disabled={busy}
          accentColor={props.accentColor}
          onPress={() => void runAction(async () => {
            const selectedAttachment = await selectSupportAttachment(5 * 1024 * 1024);
            if (selectedAttachment) setAttachment(selectedAttachment);
          })}
        />
        {attachment ? <ActionButton label="Remove attachment" destructive accentColor={props.accentColor} onPress={() => setAttachment(null)} /> : null}
        <ActionButton label={busy ? 'Submitting…' : 'Submit request'} disabled={busy} accentColor={props.accentColor} onPress={() => void submitTicket()} />
      </View>

      <View style={styles.formCard}>
        <Text style={styles.sectionHeading}>My tickets</Text>
        {tickets.length ? tickets.map((ticket) => (
          <View style={styles.ticketCard} key={ticket.id}>
            <Text style={styles.cardTitle}>{ticket.ticket_number} · {ticket.subject}</Text>
            <Text style={styles.cardBody}>{ticket.category} · {ticket.priority} · {ticket.status} · {formatDate(ticket.updated_at)}</Text>
            <Text style={styles.cardBody}>{ticket.description}</Text>
            {ticket.attachment ? <Text style={styles.cardBody}>Attachment: {ticket.attachment.name}</Text> : null}
            {ticket.replies.map((reply, index) => (
              <Text style={styles.ticketReply} key={`${ticket.id}-${index}`}>{reply.author}: {reply.message}</Text>
            ))}
            {ticket.status !== 'Resolved' ? (
              <>
                <TextInput
                  style={[styles.input, styles.multilineInput]}
                  value={ticketReplies[ticket.id] || ''}
                  onChangeText={(value) => setTicketReplies((current) => ({ ...current, [ticket.id]: value }))}
                  multiline
                  maxLength={5000}
                  placeholder="Reply to this request"
                  placeholderTextColor="#8b93a5"
                  textAlignVertical="top"
                />
                <ActionButton label="Send reply" disabled={busy} accentColor={props.accentColor} onPress={() => void replyToTicket(ticket)} />
              </>
            ) : null}
          </View>
        )) : <EmptyState text="You have not submitted any support requests yet." />}
      </View>

      {props.user.role === 'superadmin' ? (
        <View style={styles.formCard}>
          <Text style={styles.sectionHeading}>Support inbox</Text>
          {adminTickets.length ? adminTickets.map((ticket) => (
            <View style={styles.ticketCard} key={`admin-${ticket.id}`}>
              <Text style={styles.cardTitle}>{ticket.ticket_number} · {ticket.subject}</Text>
              <Text style={styles.cardBody}>{ticket.account_email} · {ticket.category} · {ticket.priority} · {ticket.status}</Text>
              <Text style={styles.cardBody}>{ticket.description}</Text>
              {ticket.replies.map((reply, index) => (
                <Text style={styles.ticketReply} key={`${ticket.id}-staff-${index}`}>{reply.author}: {reply.message}</Text>
              ))}
              <View style={styles.choiceWrap}>
                {(['Open', 'In progress', 'Resolved'] as const).map((status) => (
                  <ChoiceButton key={status} label={status} selected={ticket.status === status} onPress={() => void updateTicketStatus(ticket, status)} />
                ))}
              </View>
              <TextInput
                style={[styles.input, styles.multilineInput]}
                value={ticketReplies[ticket.id] || ''}
                onChangeText={(value) => setTicketReplies((current) => ({ ...current, [ticket.id]: value }))}
                multiline
                maxLength={5000}
                placeholder="Reply to this customer"
                placeholderTextColor="#8b93a5"
                textAlignVertical="top"
              />
              <ActionButton label="Send support reply" disabled={busy} accentColor={props.accentColor} onPress={() => void replyAsStaff(ticket)} />
            </View>
          )) : <EmptyState text="No support requests to display." />}
        </View>
      ) : null}

      <View style={styles.formCard}>
        <Text style={styles.sectionHeading}>Direct contact</Text>
        {supportContext?.contact.email ? <Text style={styles.cardBody}>Email: {supportContext.contact.email}</Text> : null}
        {supportContext?.contact.phone ? <Text style={styles.cardBody}>Phone: {supportContext.contact.phone}</Text> : null}
        {supportContext?.contact.whatsapp ? <Text style={styles.cardBody}>WhatsApp: {supportContext.contact.whatsapp}</Text> : null}
        {supportContext?.contact.hours ? <Text style={styles.cardBody}>Support hours: {supportContext.contact.hours}</Text> : null}
        {!supportContext?.contact.email && !supportContext?.contact.phone && !supportContext?.contact.whatsapp
          ? <Text style={styles.cardBody}>No direct support contact is configured. Submit a request above to create a ticket.</Text>
          : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    </>
  );
}

function StatCard({ label, value, icon, accentColor }: {
  label: string;
  value: string;
  icon?: IconName;
  accentColor?: string;
}) {
  if (!icon || !accentColor) {
    return (
      <View style={styles.statCardPlain}>
        <Text style={styles.statValuePlain}>{value}</Text>
        <Text style={styles.statLabelPlain}>{label}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.statCard, { backgroundColor: accentColor }]}>
      <View pointerEvents="none" style={styles.statCardGlow} />
      <View style={styles.statCardHeader}>
        <Text style={styles.statLabel}>{label}</Text>
        <View style={styles.statIcon}>
          <MaterialCommunityIcons name={icon} size={18} color="#fff" />
        </View>
      </View>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{value}</Text>
    </View>
  );
}

function InfoCard({ title, body, trailing, accentColor, action }: {
  title: string;
  body: string;
  trailing?: string;
  accentColor?: string;
  action?: { label: string; disabled?: boolean; destructive?: boolean; onPress: () => void };
}) {
  return (
    <View style={[styles.itemCard, accentColor ? { borderLeftWidth: 3, borderLeftColor: accentColor } : null]}>
      <View style={styles.cardTop}>
        <View style={styles.cardText}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={styles.cardBody}>{body}</Text>
        </View>
        {trailing ? <Text style={[styles.trailing, accentColor ? { color: accentColor } : null]}>{trailing}</Text> : null}
      </View>
      {action ? <ActionButton label={action.label} disabled={action.disabled} destructive={action.destructive} onPress={action.onPress} /> : null}
    </View>
  );
}

function ActionButton({ label, onPress, disabled = false, destructive = false, accentColor }: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
  accentColor?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.actionButton,
        !destructive && accentColor ? { backgroundColor: accentColor } : null,
        destructive && styles.destructiveButton,
        disabled && styles.disabledButton,
      ]}
    >
      <Text style={[styles.actionButtonText, destructive && styles.destructiveButtonText]}>{label}</Text>
    </Pressable>
  );
}

function ChoiceButton({ label, selected, onPress, accentColor }: {
  label: string;
  selected: boolean;
  onPress: () => void;
  accentColor?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.choiceButton,
        selected && styles.choiceButtonSelected,
        selected && accentColor ? { borderColor: accentColor } : null,
      ]}
    >
      <Text style={[styles.choiceButtonText, selected && styles.choiceButtonTextSelected, selected && accentColor ? { color: accentColor } : null]}>{label}</Text>
    </Pressable>
  );
}

function EmptyState({ text }: { text: string }) {
  return <View style={styles.emptyState}><Text style={styles.mutedText}>{text}</Text></View>;
}

function AppIcon({ screen, size = 20, accentColor }: { screen: Screen; size?: number; accentColor?: string }) {
  const icon = MENU_ICONS[screen];
  if (!icon) return null;
  return <MaterialCommunityIcons name={icon.name} size={size} color={accentColor || icon.color} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: '#f9fafb' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f9fafb' },
  loadingText: { marginTop: 12, color: '#667085', fontSize: 15, fontFamily: 'Outfit_500Medium' },
  signInContent: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 26, paddingVertical: 36 },
  signInBrand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 10 },
  headerBrand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  drawerBrand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  signInLogo: { width: 48, height: 48 },
  headerLogo: { width: 30, height: 30 },
  drawerLogo: { width: 30, height: 30 },
  brandWordmark: { color: '#101828', fontSize: 21, fontFamily: 'Outfit_700Bold' },
  heading: { color: '#101828', fontSize: 30, fontFamily: 'Outfit_800ExtraBold', marginTop: 34 },
  subheading: { color: '#667085', fontSize: 15, fontFamily: 'Outfit_400Regular', marginTop: 8, marginBottom: 30 },
  label: { color: '#344054', fontSize: 14, fontFamily: 'Outfit_600SemiBold', marginBottom: 8, marginTop: 16 },
  input: { minHeight: 48, backgroundColor: '#fff', borderColor: '#d0d5dd', borderWidth: 1, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, color: '#101828', fontFamily: 'Outfit_400Regular', marginBottom: 10 },
  error: { color: '#b42318', fontSize: 14, lineHeight: 20, fontFamily: 'Outfit_400Regular', marginVertical: 12 },
  notice: { color: '#067647', fontSize: 14, lineHeight: 20, fontFamily: 'Outfit_400Regular', marginVertical: 12 },
  primaryButton: { height: 48, borderRadius: 8, backgroundColor: BRAND_COLOR, alignItems: 'center', justifyContent: 'center', marginTop: 24 },
  primaryButtonText: { color: '#fff', fontSize: 16, fontFamily: 'Outfit_600SemiBold' },
  footnote: { color: '#667085', fontSize: 13, fontFamily: 'Outfit_400Regular', textAlign: 'center', marginTop: 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingTop: 12, paddingBottom: 10 },
  darkSafeArea: { backgroundColor: '#111827' },
  darkHeader: { backgroundColor: '#111827' },
  darkContentInner: { backgroundColor: '#111827' },
  darkText: { color: '#f9fafb' },
  darkMutedText: { color: '#cbd5e1' },
  menuButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: '#eaecf0' },
  drawerLayer: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(16, 24, 40, 0.45)' },
  drawerBackdrop: { flex: 1 },
  drawer: { width: '82%', maxWidth: 340, height: '100%', backgroundColor: '#fff', paddingTop: Platform.OS === 'web' ? 16 : 52, paddingHorizontal: 18 },
  drawerScroll: { flex: 1 },
  drawerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 20, borderBottomWidth: 1, borderBottomColor: '#eaecf0' },
  drawerCaption: { color: '#667085', fontSize: 12, fontFamily: 'Outfit_400Regular', marginTop: 4 },
  drawerClose: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#f2f4f7' },
  drawerContent: { paddingVertical: 16 },
  drawerSection: { marginBottom: 12 },
  drawerSectionToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: 10, marginBottom: 3 },
  drawerSectionLabel: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  drawerSectionTitle: { color: '#475467', fontSize: 14, fontFamily: 'Outfit_600SemiBold' },
  drawerAccount: { paddingTop: 12, paddingBottom: 20, borderTopWidth: 1, borderTopColor: '#eaecf0' },
  drawerSignOut: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 8, marginTop: 6, backgroundColor: '#eef2ff' },
  drawerSignOutText: { color: BRAND_COLOR, fontSize: 14, fontFamily: 'Outfit_600SemiBold' },
  drawerItem: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 8, marginBottom: 3 },
  drawerItemActive: { backgroundColor: '#eef2ff' },
  drawerItemText: { color: '#344054', fontSize: 14, fontFamily: 'Outfit_500Medium' },
  drawerItemTextActive: { color: BRAND_COLOR, fontFamily: 'Outfit_600SemiBold' },
  headerText: { flex: 1, alignItems: 'center' },
  headerEndSpacer: { width: 40 },
  welcome: { color: '#667085', fontSize: 13, fontFamily: 'Outfit_400Regular', marginTop: 3, textAlign: 'center' },
  navigationScroll: { height: 48, flexGrow: 0, flexShrink: 0 },
  navigation: { alignItems: 'center', paddingHorizontal: 14, gap: 8 },
  navButton: { paddingVertical: 9, paddingHorizontal: 13, borderRadius: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: '#eaecf0' },
  navButtonActive: { backgroundColor: BRAND_COLOR, borderColor: BRAND_COLOR },
  navButtonText: { color: '#475467', fontSize: 13, fontFamily: 'Outfit_600SemiBold' },
  navButtonTextActive: { color: '#fff', fontFamily: 'Outfit_600SemiBold' },
  content: { flex: 1 },
  contentInner: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 32 },
  screenTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  screenTitle: { color: '#101828', fontSize: 22, fontFamily: 'Outfit_700Bold' },
  sectionHeading: { color: '#101828', fontSize: 17, fontFamily: 'Outfit_600SemiBold', marginBottom: 12 },
  recentOrdersHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  recentOrdersTitle: { marginBottom: 0 },
  ordersCount: { minWidth: 24, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 12, overflow: 'hidden', backgroundColor: '#eef2ff', color: BRAND_COLOR, fontSize: 12, fontFamily: 'Outfit_600SemiBold', textAlign: 'center', marginLeft: 'auto' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 22 },
  statCardPlain: { width: '48%', minHeight: 92, flexGrow: 1, backgroundColor: '#fff', borderRadius: 12, padding: 14, justifyContent: 'center', borderWidth: 1, borderColor: '#eaecf0' },
  statValuePlain: { color: '#101828', fontSize: 23, fontFamily: 'Outfit_700Bold' },
  statLabelPlain: { color: '#667085', fontSize: 12, fontFamily: 'Outfit_400Regular', marginTop: 7 },
  statCard: { width: '48%', minHeight: 104, flexGrow: 1, borderRadius: 16, padding: 13, justifyContent: 'space-between', overflow: 'hidden', shadowColor: '#101828', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.14, shadowRadius: 8, elevation: 3 },
  statCardGlow: { position: 'absolute', top: -34, right: -18, width: 86, height: 86, borderRadius: 43, backgroundColor: 'rgba(255,255,255,0.12)' },
  statCardHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 },
  statIcon: { width: 32, height: 32, flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.2)' },
  statValue: { color: '#fff', fontSize: 25, fontFamily: 'Outfit_700Bold', marginTop: 10 },
  statLabel: { color: '#fff', flex: 1, fontSize: 12, lineHeight: 16, fontFamily: 'Outfit_500Medium', opacity: 0.92 },
  itemCard: { backgroundColor: '#fff', padding: 14, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: '#eaecf0' },
  formCard: { backgroundColor: '#fff', padding: 14, borderRadius: 12, marginBottom: 14, borderWidth: 1, borderColor: '#eaecf0' },
  formCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  formCardHeading: { marginBottom: 0 },
  formCardCancel: { color: BRAND_COLOR, fontSize: 13, fontFamily: 'Outfit_600SemiBold' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  cardText: { flex: 1, paddingRight: 8 },
  cardTitle: { color: '#101828', fontSize: 15, fontFamily: 'Outfit_600SemiBold' },
  cardBody: { color: '#667085', fontSize: 12, lineHeight: 18, fontFamily: 'Outfit_400Regular', marginTop: 5 },
  flexText: { flex: 1, minWidth: 0 },
  trailing: { color: '#101828', fontSize: 13, fontFamily: 'Outfit_600SemiBold' },
  statusText: { color: '#667085', fontSize: 12, fontFamily: 'Outfit_400Regular', marginTop: 8 },
  inlineForm: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  quantityInput: { flex: 1, marginBottom: 0 },
  inlineActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  actionButton: { alignSelf: 'flex-start', backgroundColor: BRAND_COLOR, paddingVertical: 9, paddingHorizontal: 14, borderRadius: 8, marginTop: 6 },
  reportDownloadButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14, marginTop: 8, borderRadius: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: '#ddd6fe' },
  reportDownloadText: { color: '#7c3aed', fontSize: 14, fontFamily: 'Outfit_600SemiBold' },
  destructiveButton: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#fecdca' },
  disabledButton: { opacity: 0.5 },
  actionButtonText: { color: '#fff', fontSize: 13, fontFamily: 'Outfit_600SemiBold' },
  destructiveButtonText: { color: '#b42318' },
  connectedText: { color: '#067647', fontSize: 13, fontFamily: 'Outfit_600SemiBold', marginVertical: 10 },
  choiceButton: { backgroundColor: '#fff', borderColor: '#d0d5dd', borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 7 },
  choiceButtonSelected: { backgroundColor: '#eef2ff', borderColor: BRAND_COLOR },
  choiceButtonText: { color: '#475467', fontSize: 13, fontFamily: 'Outfit_500Medium' },
  choiceButtonTextSelected: { color: BRAND_COLOR, fontFamily: 'Outfit_600SemiBold' },
  darazCategoriesScroll: { maxHeight: 235, marginTop: 8 },
  choiceWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 8 },
  paletteGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  paletteOption: { minWidth: 88, alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 10, borderWidth: 1, borderRadius: 9 },
  paletteSwatch: { width: 24, height: 24, borderRadius: 12 },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 8 },
  avatarActions: { flex: 1 },
  profileAvatar: { width: 68, height: 68, borderRadius: 34, backgroundColor: '#f2f4f7' },
  profileAvatarFallback: { width: 68, height: 68, alignItems: 'center', justifyContent: 'center', borderRadius: 34, backgroundColor: '#eef2ff' },
  profileAvatarInitial: { color: BRAND_COLOR, fontSize: 25, fontFamily: 'Outfit_700Bold' },
  sessionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#eaecf0' },
  faqCard: { paddingVertical: 9, borderTopWidth: 1, borderTopColor: '#eaecf0' },
  ticketCard: { padding: 11, marginBottom: 10, borderWidth: 1, borderColor: '#eaecf0', borderRadius: 10 },
  ticketReply: { color: '#475467', fontSize: 12, lineHeight: 18, fontFamily: 'Outfit_400Regular', marginTop: 8, padding: 8, backgroundColor: '#f9fafb', borderRadius: 7 },
  multilineInput: { minHeight: 110, paddingTop: 12 },
  emptyState: { backgroundColor: '#fff', borderRadius: 12, padding: 20, alignItems: 'center', borderWidth: 1, borderColor: '#eaecf0' },
  mutedText: { color: '#667085', fontSize: 13, lineHeight: 19, fontFamily: 'Outfit_400Regular', textAlign: 'center' },
});

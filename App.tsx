import { useCallback, useEffect, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SecureStore from 'expo-secure-store';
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
  getDashboard,
  login,
  mobileApi,
  type CarrierIntegration,
  type CarrierOption,
  type CarrierServiceLink,
  type CarrierServiceOption,
  type Company,
  type CompanyIntegration,
  type Consignment,
  type Dashboard,
  type IntegrationOption,
  type InventoryRow,
  type MobileUser,
  type Product,
  type TenantRow,
  type WorkspaceOrder,
} from './src/api';

const TOKEN_KEY = 'unisell-token';
const USER_KEY = 'unisell-user';
const THEME_KEY = 'unisell-theme';
const BRAND_COLOR = '#465fff';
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
};

const SECTION_ICONS: Record<string, Screen> = {
  Overview: 'dashboard',
  Orders: 'orders',
  Catalog: 'products',
  Setup: 'carrier-services',
  Administration: 'tenants',
};

function getStoredValue(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return Promise.resolve(window.localStorage.getItem(key));
  return SecureStore.getItemAsync(key);
}

function setStoredValue(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    window.localStorage.setItem(key, value);
    return Promise.resolve();
  }
  return SecureStore.setItemAsync(key, value);
}

function deleteStoredValue(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    window.localStorage.removeItem(key);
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
  | 'settings';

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

function getId(value: { id?: string; product_id?: string }): string {
  return value.id ?? value.product_id ?? '';
}

function dateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Outfit_400Regular,
    Outfit_500Medium,
    Outfit_600SemiBold,
    Outfit_700Bold,
    Outfit_800ExtraBold,
  });
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<MobileUser | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [report, setReport] = useState<Dashboard | null>(null);
  const [reportEndDate, setReportEndDate] = useState(() => dateInputValue(new Date()));
  const [reportStartDate, setReportStartDate] = useState(() => {
    const start = new Date();
    start.setDate(start.getDate() - 29);
    return dateInputValue(start);
  });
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
  const [expandedMenuSections, setExpandedMenuSections] = useState<Record<string, boolean>>({
    Overview: true,
  });
  const [darkMode, setDarkMode] = useState(false);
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
  const [productType, setProductType] = useState('');
  const [productDescription, setProductDescription] = useState('');
  const [productStatus, setProductStatus] = useState('active');
  const [productCompanyId, setProductCompanyId] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [inventorySearch, setInventorySearch] = useState('');
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [inventoryEdits, setInventoryEdits] = useState<Record<string, string>>({});
  const [tenantActionId, setTenantActionId] = useState('');
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [orderSearch, setOrderSearch] = useState('');
  const [selectedCarrierIntegrationId, setSelectedCarrierIntegrationId] = useState('');
  const [selectedCarrierServiceId, setSelectedCarrierServiceId] = useState('');
  const [formCompanyId, setFormCompanyId] = useState('');
  const [formIntegrationId, setFormIntegrationId] = useState('');
  const [formCarrierId, setFormCarrierId] = useState('');
  const [credentialsJson, setCredentialsJson] = useState('{}');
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
          const [productResult, companyResult] = await Promise.all([
            mobileApi.getProducts(sessionToken),
            mobileApi.getCompanies(sessionToken),
          ]);
          setProducts(productResult.products ?? []);
          setCompanies(companyResult.companies ?? []);
        }
        break;
      case 'inventory':
        setInventory((await mobileApi.getInventory(sessionToken)).inventory ?? []);
        break;
      case 'companies':
        setCompanies((await mobileApi.getCompanies(sessionToken)).companies ?? []);
        break;
      case 'consignments':
        setConsignments((await mobileApi.getConsignments(sessionToken)).consignments ?? []);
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

  const clearSession = useCallback(async () => {
    await Promise.all([
      deleteStoredValue(TOKEN_KEY),
      deleteStoredValue(USER_KEY),
    ]);
    setToken(null);
    setUser(null);
    setDashboard(null);
    setScreen('dashboard');
  }, []);

  const updateTheme = async (enabled: boolean) => {
    setDarkMode(enabled);
    try {
      await setStoredValue(THEME_KEY, enabled ? 'dark' : 'light');
    } catch (themeError) {
      setError(themeError instanceof Error ? themeError.message : 'Could not save appearance setting.');
    }
  };

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      try {
        const [storedToken, storedUser, storedTheme] = await Promise.all([
          getStoredValue(TOKEN_KEY),
          getStoredValue(USER_KEY),
          getStoredValue(THEME_KEY),
        ]);
        if (!active) return;
        setDarkMode(storedTheme === 'dark');
        if (!storedToken || !storedUser) return;
        const parsedUser: unknown = JSON.parse(storedUser);
        if (!isMobileUser(parsedUser)) {
          await clearSession();
          return;
        }
        setToken(storedToken);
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
      await Promise.all([
        setStoredValue(TOKEN_KEY, result.token),
        setStoredValue(USER_KEY, JSON.stringify(result.user)),
      ]);
      const initialScreen = result.user.role === 'superadmin' ? 'tenants' : 'dashboard';
      setToken(result.token);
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
    const activeSection = menuSections.find((section) => section.items.some((item) => item.key === nextScreen))?.title;
    setExpandedMenuSections(activeSection ? { [activeSection]: true } : {});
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

  const performAction = async (action: () => Promise<void>, successMessage: string) => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await action();
      setNotice(successMessage);
      if (token && user) await loadScreen(token, screen, user);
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

  const handleSignOut = async () => {
    try {
      await clearSession();
      setError('');
      setNotice('');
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
            <View style={styles.brandMark}><Text style={styles.brandMarkText}>U</Text></View>
            <Text style={styles.brandName}>UniSell</Text>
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
            const activeSection = menuSections.find((section) => section.items.some((item) => item.key === screen))?.title;
            setExpandedMenuSections(activeSection ? { [activeSection]: true } : {});
            setDrawerOpen(true);
          }}
          style={styles.menuButton}
        >
          <MaterialCommunityIcons name="menu" color={BRAND_COLOR} size={22} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={[styles.brandName, darkMode && styles.darkText]}>UniSell</Text>
          <Text style={[styles.welcome, darkMode && styles.darkMutedText]} numberOfLines={1}>{user.tenant_name || user.email}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => void handleSignOut()} style={styles.signOutButton}>
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </View>
      <Modal visible={drawerOpen} transparent animationType="fade" onRequestClose={() => setDrawerOpen(false)}>
        <View style={styles.drawerLayer}>
          <View style={styles.drawer}>
            <View style={styles.drawerHeader}>
              <View>
                <Text style={styles.drawerBrand}>UniSell</Text>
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
                      <AppIcon screen={SECTION_ICONS[section.title]} size={20} />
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
                  <AppIcon screen={item.key} size={18} />
                  <Text style={[styles.drawerItemText, screen === item.key && styles.drawerItemTextActive]}>{item.label}</Text>
                </Pressable>
              ))}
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
          <AppIcon screen={screen} size={22} />
          <Text style={[styles.screenTitle, darkMode && styles.darkText]}>{screenTitle}</Text>
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {renderScreen({
          screen, user, summary, dashboard, report, reportStartDate, reportEndDate, orders, products, inventory, consignments,
          companyIntegrations, carrierIntegrations, carrierServices, tenants, busy, companyName,
          productTitle, productSku, productPrice, inventoryEdits, tenantActionId,
          productType, productDescription, productStatus, productCompanyId, productSearch, inventorySearch,
          companyAddress, companyCity, companyPostalCode, companyCountry,
          editingProductId, editingCompanyId,
          selectedOrderIds, orderSearch, selectedCarrierIntegrationId, selectedCarrierServiceId,
          companies, integrationOptions, carrierOptions, carrierServiceOptions, formCompanyId,
          formIntegrationId, formCarrierId, credentialsJson, serviceCarrierId, serviceOptionId,
          setCompanyName, setProductTitle, setProductSku, setProductPrice, setInventoryEdits,
          setReportStartDate, setReportEndDate, setReport,
          setProductType, setProductDescription, setProductStatus, setProductCompanyId,
          setProductSearch, setInventorySearch, setCompanyAddress, setCompanyCity,
          setCompanyPostalCode, setCompanyCountry,
          setEditingProductId, setEditingCompanyId,
          setSelectedOrderIds, setOrderSearch, setSelectedCarrierIntegrationId, setSelectedCarrierServiceId,
          setFormCompanyId, setFormIntegrationId, setFormCarrierId, setCredentialsJson,
          setServiceCarrierId, setServiceOptionId,
          setTenantActionId, performAction, confirmAction, token, darkMode, updateTheme,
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
  setReportStartDate: (value: string) => void;
  setReportEndDate: (value: string) => void;
  setReport: (value: Dashboard) => void;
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
  productType: string;
  productDescription: string;
  productStatus: string;
  productCompanyId: string;
  productSearch: string;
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
  selectedCarrierIntegrationId: string;
  selectedCarrierServiceId: string;
  integrationOptions: IntegrationOption[];
  carrierOptions: CarrierOption[];
  carrierServiceOptions: CarrierServiceOption[];
  formCompanyId: string;
  formIntegrationId: string;
  formCarrierId: string;
  credentialsJson: string;
  serviceCarrierId: string;
  serviceOptionId: string;
  setCompanyName: (value: string) => void;
  setProductTitle: (value: string) => void;
  setProductSku: (value: string) => void;
  setProductPrice: (value: string) => void;
  setProductType: (value: string) => void;
  setProductDescription: (value: string) => void;
  setProductStatus: (value: string) => void;
  setProductCompanyId: (value: string) => void;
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
  setSelectedCarrierIntegrationId: (value: string) => void;
  setSelectedCarrierServiceId: (value: string) => void;
  setFormCompanyId: (value: string) => void;
  setFormIntegrationId: (value: string) => void;
  setFormCarrierId: (value: string) => void;
  setCredentialsJson: (value: string) => void;
  setServiceCarrierId: (value: string) => void;
  setServiceOptionId: (value: string) => void;
  performAction: (action: () => Promise<void>, successMessage: string) => Promise<void>;
  confirmAction: (title: string, message: string, action: () => Promise<void>) => void;
  token: string;
  darkMode: boolean;
  updateTheme: (enabled: boolean) => Promise<void>;
};

function renderScreen(props: RenderScreenProps) {
  const { screen, user, token, performAction, confirmAction } = props;
  if (screen === 'dashboard') {
    if (user.role === 'superadmin') {
      return <InfoCard title="Superadmin workspace" body="Use Tenant management to review registrations, approve accounts, or reject pending requests." />;
    }
    return (
      <>
        <View style={styles.statsGrid}>
          <StatCard label="Orders (30 days)" value={formatAmount(props.summary?.orders_last_30_days)} />
          <StatCard label="All orders" value={formatAmount(props.summary?.total_orders)} />
          <StatCard label="Products" value={formatAmount(props.summary?.total_products)} />
          <StatCard label="Revenue this month" value={formatAmount(props.summary?.revenue_this_month)} />
        </View>
        <Text style={styles.sectionHeading}>Recent orders</Text>
        {props.dashboard?.recent_orders?.length
          ? props.dashboard.recent_orders.slice(0, 8).map((order) => (
            <InfoCard
              key={order.id}
              title={`Order ${order.order_number ?? order.external_id ?? order.id.slice(-8)}`}
              body={`${order.company_name || 'Store'} · ${formatDate(order.created_at)} · ${order.status || 'Unknown'}`}
              trailing={formatAmount(order.total)}
            />
          ))
          : <EmptyState text="No recent orders." />}
      </>
    );
  }

  if (screen === 'reports') {
    const reportSummary = props.report?.range_summary;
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
            disabled={props.busy || !/^\d{4}-\d{2}-\d{2}$/.test(props.reportStartDate) || !/^\d{4}-\d{2}-\d{2}$/.test(props.reportEndDate) || props.reportStartDate > props.reportEndDate}
            onPress={() => void performAction(async () => {
              const nextReport = await getDashboard(token, {
                start_date: props.reportStartDate,
                end_date: props.reportEndDate,
                include_orders: true,
              });
              props.setReport(nextReport);
            }, 'Report updated.')}
          />
        </View>
        <View style={styles.statsGrid}>
          <StatCard label="Orders in period" value={formatAmount(reportSummary?.total_orders)} />
          <StatCard label="Revenue in period" value={formatAmount(reportSummary?.total_revenue)} />
          <StatCard label="Average order value" value={formatAmount(reportSummary?.average_order_value)} />
        </View>
        <BarChart
          title="Orders by day"
          data={(props.report?.orders_by_day ?? []).slice(-14).map((item) => ({ label: item.date.slice(5), value: item.count }))}
          color={BRAND_COLOR}
        />
        <BarChart
          title="Revenue by month"
          data={(props.report?.revenue_by_month ?? []).map((item) => ({ label: item.label || item.month, value: item.revenue }))}
          color="#14b8a6"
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
        <View style={styles.formCard}>
          <Text style={styles.sectionHeading}>Create consignments</Text>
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
              const result = await mobileApi.createConsignments(
                token,
                props.selectedOrderIds,
                props.selectedCarrierIntegrationId,
                props.selectedCarrierServiceId,
              );
              props.setSelectedOrderIds(() => []);
              if (result.errors.length) {
                throw new Error(`${result.created} created; ${result.errors.map((item) => item.error).join(', ')}`);
              }
            }, 'Consignments created.')}
          />
        </View>
        {filteredOrders.length ? filteredOrders.map((order) => {
          const selected = props.selectedOrderIds.includes(order.id);
          return (
      <InfoCard
        key={order.id}
        title={`Order ${order.order_number ?? order.external_id ?? order.id.slice(-8)}`}
        body={`${order.company_name || 'Store'} · ${formatDate(order.created_at)} · ${order.status || 'Unknown'}\n${order.email || ''}`}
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
        <View style={styles.formCard}>
          <Text style={styles.sectionHeading}>{props.editingProductId ? 'Edit product' : 'Add product'}</Text>
          <TextInput style={styles.input} value={props.productTitle} onChangeText={props.setProductTitle} placeholder="Product title" placeholderTextColor="#8b93a5" />
          <TextInput style={styles.input} value={props.productSku} onChangeText={props.setProductSku} placeholder="SKU (optional)" placeholderTextColor="#8b93a5" autoCapitalize="characters" />
          <TextInput style={styles.input} value={props.productPrice} onChangeText={props.setProductPrice} placeholder="Price (optional)" placeholderTextColor="#8b93a5" keyboardType="decimal-pad" />
          <TextInput style={styles.input} value={props.productType} onChangeText={props.setProductType} placeholder="Product type" placeholderTextColor="#8b93a5" />
          <TextInput style={styles.input} value={props.productDescription} onChangeText={props.setProductDescription} placeholder="Description" placeholderTextColor="#8b93a5" multiline />
          <Text style={styles.label}>Company</Text>
          <ChoiceButton label="No company" selected={!props.productCompanyId} onPress={() => props.setProductCompanyId('')} />
          {props.companies.map((company) => (
            <ChoiceButton key={company.id} label={company.name} selected={props.productCompanyId === company.id} onPress={() => props.setProductCompanyId(company.id)} />
          ))}
          <Text style={styles.label}>Status</Text>
          {(['active', 'draft', 'archived'] as const).map((status) => (
            <ChoiceButton key={status} label={status} selected={props.productStatus === status} onPress={() => props.setProductStatus(status)} />
          ))}
          <ActionButton
            label={props.editingProductId ? 'Save product' : 'Create product'}
            disabled={props.busy || !props.productTitle.trim() || (!!props.productPrice && !Number.isFinite(Number(props.productPrice)))}
            onPress={() => void performAction(async () => {
              const body = {
                title: props.productTitle.trim(),
                sku: props.productSku.trim() || undefined,
                price: props.productPrice ? Number(props.productPrice) : undefined,
                product_type: props.productType.trim() || undefined,
                description: props.productDescription.trim() || undefined,
                status: props.productStatus,
                company_id: props.productCompanyId || undefined,
              };
              if (props.editingProductId) {
                await mobileApi.updateProduct(token, props.editingProductId, body);
                props.setEditingProductId(null);
              } else {
                await mobileApi.createProduct(token, body);
              }
              props.setProductTitle('');
              props.setProductSku('');
              props.setProductPrice('');
              props.setProductType('');
              props.setProductDescription('');
              props.setProductStatus('active');
              props.setProductCompanyId('');
            }, props.editingProductId ? 'Product updated.' : 'Product created.')}
          />
        </View>
        <TextInput style={styles.input} value={props.productSearch} onChangeText={props.setProductSearch} placeholder="Search products" placeholderTextColor="#8b93a5" />
        {filteredProducts.length ? filteredProducts.map((product) => (
          <View key={product.id} style={styles.itemCard}>
            <Text style={styles.cardTitle}>{product.title}</Text>
            <Text style={styles.cardBody}>SKU: {product.sku || '—'} · {product.status || 'active'} · Qty {formatAmount(product.quantity)}</Text>
            <Text style={styles.trailing}>{formatAmount(product.price ?? undefined)}</Text>
            <View style={styles.inlineActions}>
              <ActionButton
                label="Edit"
                disabled={props.busy}
                onPress={() => {
                  props.setEditingProductId(product.id);
                  props.setProductTitle(product.title);
                  props.setProductSku(product.sku || '');
                  props.setProductPrice(product.price == null ? '' : String(product.price));
                  props.setProductType(product.product_type || '');
                  props.setProductDescription(product.description || '');
                  props.setProductStatus(product.status || 'active');
                  props.setProductCompanyId(product.company_id || '');
                }}
              />
              <ActionButton
                label="Push to Shopify"
                disabled={props.busy}
                onPress={() => void performAction(async () => {
                  await mobileApi.pushProductToShopify(token, product.id);
                }, 'Product pushed to Shopify.')}
              />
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
      </>
    );
  }

  if (screen === 'consignments') {
    return props.consignments.length ? props.consignments.map((item) => (
      <InfoCard
        key={item.id}
        title={item.tracking_number || 'Consignment'}
        body={`${item.carrier_name || 'Carrier'} · ${item.carrier_service_name || 'Service'} · ${item.status || 'Created'}\nOrder ${item.order_id}`}
        trailing={item.tracking_url ? 'Tracking available' : undefined}
      />
    )) : <EmptyState text="No consignments found." />;
  }

  if (screen === 'company-integrations') {
    return (
      <>
        <View style={styles.formCard}>
          <Text style={styles.sectionHeading}>Connect a store</Text>
          <Text style={styles.label}>Company</Text>
          {props.companies.map((company) => (
            <ChoiceButton key={company.id} label={company.name} selected={props.formCompanyId === company.id} onPress={() => props.setFormCompanyId(company.id)} />
          ))}
          <Text style={styles.label}>Platform</Text>
          {props.integrationOptions.map((option) => (
            <ChoiceButton key={option.id} label={option.name} selected={props.formIntegrationId === option.id} onPress={() => {
              props.setFormIntegrationId(option.id);
              props.setCredentialsJson('{}');
            }} />
          ))}
          {props.integrationOptions.find((option) => option.id === props.formIntegrationId)?.credentials_schema.map((field) => (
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
          <TextInput style={styles.input} value={props.credentialsJson} onChangeText={props.setCredentialsJson} placeholder="Credentials JSON" placeholderTextColor="#8b93a5" autoCapitalize="none" />
          <ActionButton
            label="Connect store"
            disabled={props.busy || !props.formCompanyId || !props.formIntegrationId}
            onPress={() => void performAction(async () => {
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
                features: ['orders', 'products', 'inventory'],
              });
              props.setFormCompanyId('');
              props.setFormIntegrationId('');
              props.setCredentialsJson('{}');
            }, 'Store connected.')}
          />
          <Text style={styles.cardBody}>For OAuth providers such as Daraz, use the website’s OAuth connect flow.</Text>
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

  if (screen === 'profile') {
    return (
      <InfoCard
        title={user.name || user.tenant_name || user.email}
        body={`${user.email}\nAccount type: ${user.role}`}
      />
    );
  }
  if (screen === 'settings') {
    return (
      <>
        <View style={styles.formCard}>
          <Text style={styles.sectionHeading}>Appearance</Text>
          <Text style={styles.cardBody}>Choose a theme for the mobile app. Your preference is saved on this device.</Text>
          <View style={styles.inlineActions}>
            <ChoiceButton label="Light" selected={!props.darkMode} onPress={() => void props.updateTheme(false)} />
            <ChoiceButton label="Dark" selected={props.darkMode} onPress={() => void props.updateTheme(true)} />
          </View>
        </View>
        <InfoCard
          title="Account and data"
          body="Your session is stored securely on this device. UniSell data is loaded through the configured backend. Pull down to refresh the current screen, or use Sign out to end this session."
        />
        <InfoCard
          title="Help & support"
          body="For help with orders, products, integrations, or your account, contact your UniSell administrator."
        />
      </>
    );
  }
  return null;
}

function StatCard({ label, value }: { label: string; value: string }) {
  return <View style={styles.statCard}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

function InfoCard({ title, body, trailing, action }: {
  title: string;
  body: string;
  trailing?: string;
  action?: { label: string; disabled?: boolean; destructive?: boolean; onPress: () => void };
}) {
  return (
    <View style={styles.itemCard}>
      <View style={styles.cardTop}>
        <View style={styles.cardText}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={styles.cardBody}>{body}</Text>
        </View>
        {trailing ? <Text style={styles.trailing}>{trailing}</Text> : null}
      </View>
      {action ? <ActionButton label={action.label} disabled={action.disabled} destructive={action.destructive} onPress={action.onPress} /> : null}
    </View>
  );
}

function ActionButton({ label, onPress, disabled = false, destructive = false }: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={[styles.actionButton, destructive && styles.destructiveButton, disabled && styles.disabledButton]}
    >
      <Text style={[styles.actionButtonText, destructive && styles.destructiveButtonText]}>{label}</Text>
    </Pressable>
  );
}

function ChoiceButton({ label, selected, onPress }: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.choiceButton, selected && styles.choiceButtonSelected]}
    >
      <Text style={[styles.choiceButtonText, selected && styles.choiceButtonTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function EmptyState({ text }: { text: string }) {
  return <View style={styles.emptyState}><Text style={styles.mutedText}>{text}</Text></View>;
}

function AppIcon({ screen, size = 20 }: { screen: Screen; size?: number }) {
  const icon = MENU_ICONS[screen];
  if (!icon) return null;
  return <MaterialCommunityIcons name={icon.name} size={size} color={icon.color} />;
}

function BarChart({ title, data, color }: {
  title: string;
  data: { label: string; value: number }[];
  color: string;
}) {
  const maxValue = Math.max(0, ...data.map((item) => Number.isFinite(item.value) ? item.value : 0));
  return (
    <View style={styles.chartCard}>
      <Text style={styles.sectionHeading}>{title}</Text>
      {data.length ? data.map((item, index) => {
        const value = Number.isFinite(item.value) ? Math.max(0, item.value) : 0;
        const barFlex = maxValue > 0 ? value / maxValue : 0;
        return (
          <View key={`${item.label}-${index}`} style={styles.chartRow}>
            <Text style={styles.chartLabel} numberOfLines={1}>{item.label}</Text>
            <View style={styles.chartTrack}>
              <View style={[styles.chartBar, { flex: barFlex, backgroundColor: color }]} />
              <View style={{ flex: Math.max(1 - barFlex, 0) }} />
            </View>
            <Text style={styles.chartValue}>{formatAmount(value)}</Text>
          </View>
        );
      }) : <Text style={styles.mutedText}>No data available for this period.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: '#f9fafb' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f9fafb' },
  loadingText: { marginTop: 12, color: '#667085', fontSize: 15, fontFamily: 'Outfit_500Medium' },
  signInContent: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 26, paddingVertical: 36 },
  brandMark: { width: 52, height: 52, borderRadius: 14, backgroundColor: BRAND_COLOR, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  brandMarkText: { color: '#fff', fontSize: 27, fontFamily: 'Outfit_800ExtraBold' },
  brandName: { color: '#101828', fontSize: 17, fontFamily: 'Outfit_700Bold' },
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
  drawer: { width: '82%', maxWidth: 340, height: '100%', backgroundColor: '#fff', paddingTop: 52, paddingHorizontal: 18 },
  drawerScroll: { flex: 1 },
  drawerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 20, borderBottomWidth: 1, borderBottomColor: '#eaecf0' },
  drawerBrand: { color: '#101828', fontSize: 20, fontFamily: 'Outfit_700Bold' },
  drawerCaption: { color: '#667085', fontSize: 12, fontFamily: 'Outfit_400Regular', marginTop: 4 },
  drawerClose: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#f2f4f7' },
  drawerContent: { paddingVertical: 16 },
  drawerSection: { marginBottom: 12 },
  drawerSectionToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: 10, marginBottom: 3 },
  drawerSectionLabel: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  drawerSectionTitle: { color: '#475467', fontSize: 14, fontFamily: 'Outfit_600SemiBold' },
  drawerAccount: { paddingTop: 12, paddingBottom: 20, borderTopWidth: 1, borderTopColor: '#eaecf0' },
  drawerItem: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 8, marginBottom: 3 },
  drawerItemActive: { backgroundColor: '#eef2ff' },
  drawerItemText: { color: '#344054', fontSize: 14, fontFamily: 'Outfit_500Medium' },
  drawerItemTextActive: { color: BRAND_COLOR, fontFamily: 'Outfit_600SemiBold' },
  headerText: { flex: 1, paddingRight: 12 },
  welcome: { color: '#667085', fontSize: 13, fontFamily: 'Outfit_400Regular', marginTop: 3 },
  signOutButton: { paddingVertical: 9, paddingHorizontal: 13, backgroundColor: '#fff', borderRadius: 8, borderWidth: 1, borderColor: '#eaecf0' },
  signOutText: { color: '#344054', fontSize: 13, fontFamily: 'Outfit_600SemiBold' },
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
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 22 },
  statCard: { width: '48%', minHeight: 92, flexGrow: 1, backgroundColor: '#fff', borderRadius: 12, padding: 14, justifyContent: 'center', borderWidth: 1, borderColor: '#eaecf0' },
  statValue: { color: '#101828', fontSize: 23, fontFamily: 'Outfit_700Bold' },
  statLabel: { color: '#667085', fontSize: 12, fontFamily: 'Outfit_400Regular', marginTop: 7 },
  itemCard: { backgroundColor: '#fff', padding: 14, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: '#eaecf0' },
  formCard: { backgroundColor: '#fff', padding: 14, borderRadius: 12, marginBottom: 14, borderWidth: 1, borderColor: '#eaecf0' },
  chartCard: { backgroundColor: '#fff', padding: 14, borderRadius: 12, marginBottom: 14, borderWidth: 1, borderColor: '#eaecf0' },
  chartRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 9 },
  chartLabel: { width: 55, color: '#667085', fontSize: 11, fontFamily: 'Outfit_400Regular' },
  chartTrack: { flex: 1, height: 12, flexDirection: 'row', overflow: 'hidden', borderRadius: 6, backgroundColor: '#f1f3f8' },
  chartBar: { borderRadius: 6 },
  chartValue: { width: 54, color: '#344054', fontSize: 11, fontFamily: 'Outfit_500Medium', textAlign: 'right' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  cardText: { flex: 1, paddingRight: 8 },
  cardTitle: { color: '#101828', fontSize: 15, fontFamily: 'Outfit_600SemiBold' },
  cardBody: { color: '#667085', fontSize: 12, lineHeight: 18, fontFamily: 'Outfit_400Regular', marginTop: 5 },
  trailing: { color: '#101828', fontSize: 13, fontFamily: 'Outfit_600SemiBold' },
  statusText: { color: '#667085', fontSize: 12, fontFamily: 'Outfit_400Regular', marginTop: 8 },
  inlineForm: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  quantityInput: { flex: 1, marginBottom: 0 },
  inlineActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  actionButton: { alignSelf: 'flex-start', backgroundColor: BRAND_COLOR, paddingVertical: 9, paddingHorizontal: 14, borderRadius: 8, marginTop: 6 },
  destructiveButton: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#fecdca' },
  disabledButton: { opacity: 0.5 },
  actionButtonText: { color: '#fff', fontSize: 13, fontFamily: 'Outfit_600SemiBold' },
  destructiveButtonText: { color: '#b42318' },
  choiceButton: { backgroundColor: '#fff', borderColor: '#d0d5dd', borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 7 },
  choiceButtonSelected: { backgroundColor: '#eef2ff', borderColor: BRAND_COLOR },
  choiceButtonText: { color: '#475467', fontSize: 13, fontFamily: 'Outfit_500Medium' },
  choiceButtonTextSelected: { color: BRAND_COLOR, fontFamily: 'Outfit_600SemiBold' },
  emptyState: { backgroundColor: '#fff', borderRadius: 12, padding: 20, alignItems: 'center', borderWidth: 1, borderColor: '#eaecf0' },
  mutedText: { color: '#667085', fontSize: 13, lineHeight: 19, fontFamily: 'Outfit_400Regular', textAlign: 'center' },
});

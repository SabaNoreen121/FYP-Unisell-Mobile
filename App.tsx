import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
import { ApiError, getDashboard, login, type Dashboard, type MobileUser } from './src/api';

const TOKEN_KEY = 'unisell-token';
const USER_KEY = 'unisell-user';

function isMobileUser(value: unknown): value is MobileUser {
  return (
    typeof value === 'object' &&
    value !== null &&
    'email' in value &&
    typeof value.email === 'string' &&
    'role' in value &&
    typeof value.role === 'string'
  );
}

function formatAmount(value: number | undefined): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString(undefined, { maximumFractionDigits: 2 })
    : '0';
}

function formatOrderDate(value: string | undefined): string {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleDateString();
}

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<MobileUser | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const refreshDashboard = useCallback(async (sessionToken: string) => {
    const data = await getDashboard(sessionToken);
    setDashboard(data);
  }, []);

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      try {
        const [storedToken, storedUser] = await Promise.all([
          SecureStore.getItemAsync(TOKEN_KEY),
          SecureStore.getItemAsync(USER_KEY),
        ]);
        if (!active) return;
        if (!storedToken || !storedUser) {
          setReady(true);
          return;
        }
        const parsedUser: unknown = JSON.parse(storedUser);
        if (!isMobileUser(parsedUser) || parsedUser.role !== 'tenant') {
          await Promise.all([
            SecureStore.deleteItemAsync(TOKEN_KEY),
            SecureStore.deleteItemAsync(USER_KEY),
          ]);
          setReady(true);
          return;
        }
        setToken(storedToken);
        setUser(parsedUser);
        await refreshDashboard(storedToken);
      } catch (loadError) {
        if (!active) return;
        if (loadError instanceof ApiError && loadError.status === 401) {
          await Promise.all([
            SecureStore.deleteItemAsync(TOKEN_KEY),
            SecureStore.deleteItemAsync(USER_KEY),
          ]);
          setError('Your session expired. Please sign in again.');
          setToken(null);
          setUser(null);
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
  }, [refreshDashboard]);

  const handleSignIn = async () => {
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    try {
      const result = await login(email.trim().toLowerCase(), password);
      if (result.user.role !== 'tenant') {
        throw new Error('This mobile app currently supports tenant accounts.');
      }
      await Promise.all([
        SecureStore.setItemAsync(TOKEN_KEY, result.token),
        SecureStore.setItemAsync(USER_KEY, JSON.stringify(result.user)),
      ]);
      setToken(result.token);
      setUser(result.user);
      setPassword('');
      await refreshDashboard(result.token);
    } catch (signInError) {
      setError(signInError instanceof Error ? signInError.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    if (!token) return;
    setError('');
    setRefreshing(true);
    try {
      await refreshDashboard(token);
    } catch (refreshError) {
      if (refreshError instanceof ApiError && refreshError.status === 401) {
        await Promise.all([
          SecureStore.deleteItemAsync(TOKEN_KEY),
          SecureStore.deleteItemAsync(USER_KEY),
        ]);
        setToken(null);
        setUser(null);
        setDashboard(null);
        setError('Your session expired. Please sign in again.');
      } else {
        setError(refreshError instanceof Error ? refreshError.message : 'Could not refresh dashboard.');
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleSignOut = async () => {
    setError('');
    try {
      await Promise.all([
        SecureStore.deleteItemAsync(TOKEN_KEY),
        SecureStore.deleteItemAsync(USER_KEY),
      ]);
      setToken(null);
      setUser(null);
      setDashboard(null);
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : 'Could not sign out.');
    }
  };

  if (!ready) {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator size="large" color="#3157d5" />
        <Text style={styles.loadingText}>Opening UniSell…</Text>
      </SafeAreaView>
    );
  }

  if (!token || !user) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView contentContainerStyle={styles.signInContent} keyboardShouldPersistTaps="handled">
            <View style={styles.brandMark}>
              <Text style={styles.brandMarkText}>U</Text>
            </View>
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
            <Pressable
              accessibilityRole="button"
              onPress={() => void handleSignIn()}
              disabled={busy}
              style={({ pressed }) => [styles.primaryButton, (pressed || busy) && styles.buttonPressed]}
            >
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Sign in</Text>}
            </Pressable>
            <Text style={styles.footnote}>Use the same account as your UniSell website.</Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  const summary = dashboard?.summary;
  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={styles.dashboardContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} tintColor="#3157d5" />
        }
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.brandName}>UniSell</Text>
            <Text style={styles.welcome}>Hello, {user.tenant_name || user.email}</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => void handleSignOut()} style={styles.signOutButton}>
            <Text style={styles.signOutText}>Sign out</Text>
          </Pressable>
        </View>

        <Text style={styles.sectionHeading}>Your business at a glance</Text>
        <View style={styles.statsGrid}>
          <StatCard label="Orders (30 days)" value={formatAmount(summary?.orders_last_30_days)} />
          <StatCard label="All orders" value={formatAmount(summary?.total_orders)} />
          <StatCard label="Products" value={formatAmount(summary?.total_products)} />
          <StatCard label="Revenue this month" value={formatAmount(summary?.revenue_this_month)} />
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionHeading}>Recent orders</Text>
          <Text style={styles.mutedText}>Pull down to refresh</Text>
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {dashboard?.recent_orders?.length ? (
          dashboard.recent_orders.slice(0, 8).map((order) => (
            <View key={order.id} style={styles.orderRow}>
              <View style={styles.orderDetails}>
                <Text style={styles.orderTitle}>
                  Order {order.order_number ?? order.external_id ?? order.id.slice(-8)}
                </Text>
                <Text style={styles.orderMeta}>
                  {order.company_name || 'Store'} · {formatOrderDate(order.created_at)}
                </Text>
              </View>
              <View style={styles.orderRight}>
                <Text style={styles.orderAmount}>
                  {order.currency ? `${order.currency} ` : ''}{formatAmount(order.total)}
                </Text>
                <Text style={styles.orderStatus}>{order.status || 'Unknown'}</Text>
              </View>
            </View>
          ))
        ) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>{dashboard ? 'No recent orders' : 'Loading orders…'}</Text>
            <Text style={styles.mutedText}>
              {dashboard ? 'Orders will appear here when your store receives them.' : 'Pull down to try again.'}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: '#f5f7fb' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f5f7fb' },
  loadingText: { marginTop: 12, color: '#667085', fontSize: 15 },
  signInContent: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 26, paddingVertical: 36 },
  brandMark: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: '#3157d5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  brandMarkText: { color: '#fff', fontSize: 27, fontWeight: '800' },
  brandName: { color: '#17233d', fontSize: 17, fontWeight: '700' },
  heading: { color: '#17233d', fontSize: 30, fontWeight: '800', marginTop: 34 },
  subheading: { color: '#667085', fontSize: 15, marginTop: 8, marginBottom: 30 },
  label: { color: '#344054', fontSize: 14, fontWeight: '600', marginBottom: 8, marginTop: 16 },
  input: {
    height: 52,
    backgroundColor: '#fff',
    borderColor: '#d8deea',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 15,
    fontSize: 16,
    color: '#17233d',
  },
  error: { color: '#b42318', fontSize: 14, lineHeight: 20, marginTop: 14 },
  primaryButton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: '#3157d5',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  buttonPressed: { opacity: 0.75 },
  primaryButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  footnote: { color: '#667085', fontSize: 13, textAlign: 'center', marginTop: 20 },
  dashboardContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 36 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 30 },
  welcome: { color: '#667085', fontSize: 14, marginTop: 5, maxWidth: 230 },
  signOutButton: { paddingVertical: 10, paddingHorizontal: 13, backgroundColor: '#fff', borderRadius: 10 },
  signOutText: { color: '#344054', fontSize: 13, fontWeight: '600' },
  sectionHeading: { color: '#17233d', fontSize: 19, fontWeight: '700', marginBottom: 14 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 30 },
  statCard: {
    width: '48%',
    minHeight: 105,
    flexGrow: 1,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#edf0f5',
  },
  statValue: { color: '#17233d', fontSize: 24, fontWeight: '800' },
  statLabel: { color: '#667085', fontSize: 12, marginTop: 7 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mutedText: { color: '#7b8496', fontSize: 12 },
  orderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingVertical: 15,
    paddingHorizontal: 14,
    borderRadius: 12,
    marginBottom: 9,
    borderWidth: 1,
    borderColor: '#edf0f5',
  },
  orderDetails: { flex: 1, paddingRight: 8 },
  orderTitle: { color: '#17233d', fontSize: 14, fontWeight: '700' },
  orderMeta: { color: '#7b8496', fontSize: 12, marginTop: 5 },
  orderRight: { alignItems: 'flex-end' },
  orderAmount: { color: '#17233d', fontSize: 14, fontWeight: '700' },
  orderStatus: { color: '#667085', fontSize: 11, marginTop: 5, textTransform: 'capitalize' },
  emptyState: { backgroundColor: '#fff', borderRadius: 12, padding: 20, alignItems: 'center' },
  emptyTitle: { color: '#17233d', fontSize: 15, fontWeight: '700', marginBottom: 6 },
});

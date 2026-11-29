import { useEffect, useState, type ChangeEvent, type CSSProperties, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { getDashboard, type Dashboard } from './api';

type OrdersPoint = NonNullable<Dashboard['orders_by_day']>[number];
type RevenuePoint = NonNullable<Dashboard['revenue_by_month']>[number];

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const today = new Date();
  const maxDate = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  ].join('-');
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    value <= maxDate
  );
}

function formatReportDate(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function useReportChartRange(token: string | null, startDate: string, endDate: string) {
  const [request, setRequest] = useState<{
    key: string;
    analytics: Dashboard | null;
    error: string;
  } | null>(null);
  const hasSelection = Boolean(startDate || endDate);
  const hasValidRange =
    isValidDate(startDate) &&
    isValidDate(endDate) &&
    startDate <= endDate;
  const requestKey = `${token ?? ''}|${startDate}|${endDate}`;
  const shouldRequest = Boolean(token && hasSelection && hasValidRange);
  const validationError = !hasSelection
    ? ''
    : !startDate || !endDate
      ? 'Choose both a start date and an end date.'
      : !isValidDate(startDate) || !isValidDate(endDate)
        ? 'Enter valid dates in YYYY-MM-DD format, not in the future.'
        : startDate > endDate
          ? 'The start date must be on or before the end date.'
          : '';

  useEffect(() => {
    if (!shouldRequest || !token) return undefined;

    let cancelled = false;
    getDashboard(token, { start_date: startDate, end_date: endDate })
      .then((result) => {
        if (!cancelled) setRequest({ key: requestKey, analytics: result, error: '' });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setRequest({
            key: requestKey,
            analytics: null,
            error: error instanceof Error ? error.message : 'Could not load chart data.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [endDate, requestKey, shouldRequest, startDate, token]);

  return {
    analytics: request?.key === requestKey ? request.analytics : null,
    error: validationError || (request?.key === requestKey ? request.error : ''),
    hasSelection,
    hasValidRange,
    loading: shouldRequest && request?.key !== requestKey,
  };
}

function dateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const webDateInputStyle: CSSProperties = {
  width: '100%',
  minHeight: 36,
  boxSizing: 'border-box',
  border: '1px solid #e5e7eb',
  borderRadius: 6,
  backgroundColor: '#fff',
  color: '#344054',
  padding: '6px 8px',
  fontFamily: 'Outfit, sans-serif',
  fontSize: 12,
};

function ChartDateInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const accessibilityLabel = `Chart ${label.toLowerCase()} date`;
  if (Platform.OS === 'web') {
    return (
      <input
        aria-label={accessibilityLabel}
        type="date"
        value={value}
        max={dateInputValue(new Date())}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.currentTarget.value)}
        style={webDateInputStyle}
      />
    );
  }
  return (
    <TextInput
      accessibilityLabel={accessibilityLabel}
      style={styles.dateInput}
      value={value}
      onChangeText={onChange}
      placeholder="YYYY-MM-DD"
      placeholderTextColor="#98a2b3"
      keyboardType="numbers-and-punctuation"
      maxLength={10}
      autoCapitalize="none"
    />
  );
}

function ChartDateRangeControls({
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  onClear,
}: {
  startDate: string;
  endDate: string;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
  onClear: () => void;
}) {
  return (
    <View style={styles.rangeControls}>
      <View style={styles.dateField}>
        <Text style={styles.dateLabel}>From</Text>
        <ChartDateInput label="start" value={startDate} onChange={onStartDateChange} />
      </View>
      <View style={styles.dateField}>
        <Text style={styles.dateLabel}>To</Text>
        <ChartDateInput label="end" value={endDate} onChange={onEndDateChange} />
      </View>
      {(startDate || endDate) ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear chart date range"
          onPress={onClear}
          style={styles.clearButton}
        >
          <Text style={styles.clearText}>Clear</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function ChartPanel({
  title,
  subtitle,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  onClear,
  children,
}: {
  title: string;
  subtitle: string;
  startDate: string;
  endDate: string;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
  onClear: () => void;
  children: ReactNode;
}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>{title}</Text>
      <Text style={styles.panelSubtitle}>{subtitle}</Text>
      <ChartDateRangeControls
        startDate={startDate}
        endDate={endDate}
        onStartDateChange={onStartDateChange}
        onEndDateChange={onEndDateChange}
        onClear={onClear}
      />
      {children}
    </View>
  );
}

function chartSubtitle(startDate: string, endDate: string, fallback: string) {
  if (!startDate && !endDate) return fallback;
  if (!isValidDate(startDate) || !isValidDate(endDate)) return 'Choose a valid date range';
  return `${formatReportDate(startDate)} – ${formatReportDate(endDate)}`;
}

export function OrdersChartPanel({
  token,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  fallbackData,
}: {
  token: string | null;
  startDate: string;
  endDate: string;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
  fallbackData: OrdersPoint[];
}) {
  const range = useReportChartRange(token, startDate, endDate);
  const data = range.hasSelection
    ? range.analytics?.orders_by_day ?? []
    : fallbackData;
  const subtitle = chartSubtitle(startDate, endDate, 'Daily orders — last 30 days');

  return (
    <ChartPanel
      title="Order summary"
      subtitle={subtitle}
      startDate={startDate}
      endDate={endDate}
      onStartDateChange={onStartDateChange}
      onEndDateChange={onEndDateChange}
      onClear={() => {
        onStartDateChange('');
        onEndDateChange('');
      }}
    >
      {range.hasSelection && !range.hasValidRange ? (
        <Text style={styles.errorText}>{range.error}</Text>
      ) : range.hasSelection && !range.analytics ? (
        <Text style={styles.statusText}>
          {range.error || (range.loading ? 'Loading orders for this date range...' : 'No report data available.')}
        </Text>
      ) : (
        <OrdersAreaChart data={data} />
      )}
    </ChartPanel>
  );
}

export function RevenueChartPanel({
  token,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  fallbackData,
}: {
  token: string | null;
  startDate: string;
  endDate: string;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
  fallbackData: RevenuePoint[];
}) {
  const range = useReportChartRange(token, startDate, endDate);
  const data = range.hasSelection
    ? range.analytics?.revenue_by_month ?? []
    : fallbackData;
  const subtitle = chartSubtitle(startDate, endDate, 'Monthly revenue — last 12 months');

  return (
    <ChartPanel
      title="Revenue report"
      subtitle={subtitle}
      startDate={startDate}
      endDate={endDate}
      onStartDateChange={onStartDateChange}
      onEndDateChange={onEndDateChange}
      onClear={() => {
        onStartDateChange('');
        onEndDateChange('');
      }}
    >
      {range.hasSelection && !range.hasValidRange ? (
        <Text style={styles.errorText}>{range.error}</Text>
      ) : range.hasSelection && !range.analytics ? (
        <Text style={styles.statusText}>
          {range.error || (range.loading ? 'Loading revenue for this date range...' : 'No report data available.')}
        </Text>
      ) : (
        <RevenueBarChart data={data} />
      )}
    </ChartPanel>
  );
}

function chartWidthFor(windowWidth: number) {
  return Math.max(600, windowWidth - 64);
}

function tickIndexes(length: number) {
  if (length <= 5) return Array.from({ length }, (_, index) => index);
  return Array.from(new Set([0, 1, 2, 3, 4].map((tick) => Math.round((length - 1) * tick / 4))));
}

function axisValue(value: number) {
  return value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(Math.round(value));
}

function orderLabel(value: string) {
  const isMonth = /^\d{4}-\d{2}$/.test(value);
  const date = new Date(`${value}${isMonth ? '-01' : ''}T12:00:00`);
  return date.toLocaleDateString(undefined, isMonth
    ? { month: 'short', year: 'numeric' }
    : { month: 'short', day: 'numeric' });
}

function smoothPath(points: { x: number; y: number }[]) {
  if (points.length < 2) return points.length ? `M ${points[0].x} ${points[0].y}` : '';
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const previous = points[Math.max(0, index - 1)];
    const start = points[index];
    const end = points[index + 1];
    const next = points[Math.min(points.length - 1, index + 2)];
    const control1X = start.x + (end.x - previous.x) / 6;
    const control1Y = start.y + (end.y - previous.y) / 6;
    const control2X = end.x - (next.x - start.x) / 6;
    const control2Y = end.y - (next.y - start.y) / 6;
    path += ` C ${control1X} ${control1Y}, ${control2X} ${control2Y}, ${end.x} ${end.y}`;
  }
  return path;
}

function OrdersAreaChart({ data }: { data: OrdersPoint[] }) {
  const { width } = useWindowDimensions();
  const chartWidth = chartWidthFor(width);
  const chartHeight = 276;
  const left = 48;
  const right = chartWidth - 16;
  const top = 20;
  const bottom = 204;
  const values = data.map((item) => Number.isFinite(item.count) ? Math.max(item.count, 0) : 0);
  const maxValue = Math.max(1, ...values);
  const yMax = Math.max(1, Math.ceil(maxValue / 4) * 4);
  const points = values.map((value, index) => ({
    x: left + (right - left) * index / Math.max(values.length - 1, 1),
    y: bottom - (value / yMax) * (bottom - top),
  }));
  const line = smoothPath(points);
  const area = points.length
    ? `${line} L ${points[points.length - 1].x} ${bottom} L ${points[0].x} ${bottom} Z`
    : '';
  const labels = tickIndexes(data.length);

  if (!data.length) return <Text style={styles.statusText}>No order data available for this period.</Text>;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator style={styles.chartScroll}>
      <Svg width={chartWidth} height={chartHeight} viewBox={`0 0 ${chartWidth} ${chartHeight}`}>
        <Defs>
          <LinearGradient id="ordersAreaGradient" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#f43f5e" stopOpacity="0.5" />
            <Stop offset="1" stopColor="#fb7185" stopOpacity="0.06" />
          </LinearGradient>
        </Defs>
        {[0, 1, 2, 3, 4].map((tick) => {
          const y = bottom - (bottom - top) * tick / 4;
          const value = yMax * tick / 4;
          return (
            <G key={`orders-grid-${tick}`}>
              <Line x1={left} y1={y} x2={right} y2={y} stroke="#e5e7eb" strokeWidth="1" />
              <SvgText x={left - 8} y={y + 4} textAnchor="end" fill="#6b7280" fontSize="11" fontFamily="Outfit_400Regular">
                {Math.round(value)}
              </SvgText>
            </G>
          );
        })}
        <Path d={area} fill="url(#ordersAreaGradient)" />
        <Path d={line} fill="none" stroke="#f43f5e" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {points.length === 1 ? <Circle cx={points[0].x} cy={points[0].y} r="4" fill="#f43f5e" /> : null}
        {labels.map((index) => {
          const x = points[index].x;
          return (
            <SvgText
              key={`orders-label-${index}`}
              x={x}
              y={bottom + 24}
              textAnchor="middle"
              fill="#6b7280"
              fontSize="10"
              fontFamily="Outfit_400Regular"
            >
              {orderLabel(data[index].date)}
            </SvgText>
          );
        })}
      </Svg>
    </ScrollView>
  );
}

function RevenueBarChart({ data }: { data: RevenuePoint[] }) {
  const { width } = useWindowDimensions();
  const chartWidth = chartWidthFor(width);
  const chartHeight = 276;
  const left = 48;
  const right = chartWidth - 16;
  const top = 20;
  const bottom = 204;
  const values = data.map((item) => Number.isFinite(item.revenue) ? Math.max(item.revenue, 0) : 0);
  const maxValue = Math.max(1, ...values);
  const yMax = Math.max(1, Math.ceil(maxValue / 4) * 4);
  const plotWidth = right - left;
  const categoryWidth = plotWidth / Math.max(data.length, 1);
  const barWidth = categoryWidth * 0.48;
  const labels = tickIndexes(data.length);

  if (!data.length) return <Text style={styles.statusText}>No revenue data available for this period.</Text>;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator style={styles.chartScroll}>
      <Svg width={chartWidth} height={chartHeight} viewBox={`0 0 ${chartWidth} ${chartHeight}`}>
        <Defs>
          <LinearGradient id="revenueBarGradient" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#7c3aed" stopOpacity="1" />
            <Stop offset="1" stopColor="#c4b5fd" stopOpacity="0.75" />
          </LinearGradient>
        </Defs>
        {[0, 1, 2, 3, 4].map((tick) => {
          const y = bottom - (bottom - top) * tick / 4;
          const value = yMax * tick / 4;
          return (
            <G key={`revenue-grid-${tick}`}>
              <Line x1={left} y1={y} x2={right} y2={y} stroke="#e5e7eb" strokeWidth="1" />
              <SvgText x={left - 8} y={y + 4} textAnchor="end" fill="#6b7280" fontSize="11" fontFamily="Outfit_400Regular">
                {axisValue(value)}
              </SvgText>
            </G>
          );
        })}
        {values.map((value, index) => {
          const height = (value / yMax) * (bottom - top);
          const x = left + categoryWidth * index + (categoryWidth - barWidth) / 2;
          const y = bottom - height;
          const radius = Math.min(6, barWidth / 2, height / 2);
          const bar = height > 0
            ? `M ${x} ${bottom} L ${x} ${y + radius} Q ${x} ${y} ${x + radius} ${y} L ${x + barWidth - radius} ${y} Q ${x + barWidth} ${y} ${x + barWidth} ${y + radius} L ${x + barWidth} ${bottom} Z`
            : '';
          return <Path key={`revenue-bar-${index}`} d={bar} fill="url(#revenueBarGradient)" />;
        })}
        {labels.map((index) => {
          const x = left + categoryWidth * index + categoryWidth / 2;
          const labelY = bottom + 42;
          return (
            <SvgText
              key={`revenue-label-${index}`}
              x={x}
              y={labelY}
              textAnchor="end"
              fill="#6b7280"
              fontSize="10"
              fontFamily="Outfit_400Regular"
              transform={`rotate(-40 ${x} ${labelY})`}
            >
              {data[index].label || data[index].month}
            </SvgText>
          );
        })}
      </Svg>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#eaecf0',
    padding: 14,
    marginBottom: 14,
  },
  panelTitle: {
    color: '#101828',
    fontSize: 17,
    fontFamily: 'Outfit_600SemiBold',
  },
  panelSubtitle: {
    color: '#667085',
    fontSize: 12,
    fontFamily: 'Outfit_400Regular',
    marginTop: 4,
  },
  rangeControls: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    marginTop: 14,
    marginBottom: 8,
  },
  dateField: {
    flex: 1,
    minWidth: 0,
  },
  dateLabel: {
    color: '#667085',
    fontSize: 10,
    fontFamily: 'Outfit_500Medium',
    marginBottom: 4,
  },
  dateInput: {
    minHeight: 36,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 6,
    backgroundColor: '#fff',
    color: '#344054',
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 12,
    fontFamily: 'Outfit_400Regular',
  },
  clearButton: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  clearText: {
    color: '#7c3aed',
    fontSize: 11,
    fontFamily: 'Outfit_500Medium',
  },
  chartScroll: {
    marginTop: 4,
  },
  statusText: {
    color: '#667085',
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 36,
    fontFamily: 'Outfit_400Regular',
  },
  errorText: {
    color: '#dc2626',
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 24,
    fontFamily: 'Outfit_400Regular',
  },
});

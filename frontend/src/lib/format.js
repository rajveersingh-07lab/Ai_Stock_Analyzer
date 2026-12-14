export function isNA(val) {
  return val === null || val === undefined || val === 'N/A' || Number.isNaN(Number(val));
}

export function formatPrice(val, currencySymbol = '$') {
  if (isNA(val)) return 'N/A';
  const num = Number(val);
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-${currencySymbol}${formatted}` : `${currencySymbol}${formatted}`;
}

export function formatCompactNumber(val, currencySymbol = '') {
  if (isNA(val)) return 'N/A';
  const num = Number(val);
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';

  if (abs >= 1e12) return `${sign}${currencySymbol}${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}${currencySymbol}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${currencySymbol}${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}${currencySymbol}${(abs / 1e3).toFixed(1)}K`;
  return `${sign}${currencySymbol}${abs.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

export function formatVolume(val) {
  return formatCompactNumber(val, '');
}

export function formatPercent(val, { signed = true, decimals = 2 } = {}) {
  if (isNA(val)) return 'N/A';
  const num = Number(val);
  const prefix = signed && num > 0 ? '+' : '';
  return `${prefix}${num.toFixed(decimals)}%`;
}

export function formatRatioPercent(val, { signed = false, decimals = 2 } = {}) {
  if (isNA(val)) return 'N/A';
  const num = Number(val) * 100;
  const prefix = signed && num > 0 ? '+' : '';
  return `${prefix}${num.toFixed(decimals)}%`;
}

export function formatNumber(val, decimals = 2) {
  if (isNA(val)) return 'N/A';
  return Number(val).toFixed(decimals);
}

export function formatUpdatedTime(isoString) {
  if (!isoString) return 'Just now';
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return 'Just now';
    return d.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return 'Just now';
  }
}

export function formatChartDate(dateStr, range = '1Y') {
  if (!dateStr) return '';
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  if (range === '1M' || range === '3M') {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
}

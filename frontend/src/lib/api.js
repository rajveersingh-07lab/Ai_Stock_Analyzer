import axios from 'axios';

export const API_BASE_URL =
  import.meta.env.VITE_API_URL || 'https://ai-stock-analyzer-6js4.onrender.com';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 45000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function extractErrorMessage(err) {
  if (!err) return 'Something went wrong.';
  if (err.code === 'ECONNABORTED' || err.message?.toLowerCase().includes('timeout')) {
    return 'Request timed out. The server may be waking up — please try again.';
  }
  const detail = err.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  if (err.response?.status === 404) {
    return 'No market data found for that ticker symbol.';
  }
  if (!err.response) {
    return 'Unable to reach the Stockwise API. Check your connection or try again shortly.';
  }
  return err.message || 'Unexpected error occurred.';
}

export async function searchStocks(query, signal) {
  const q = (query || '').trim();
  if (!q) return [];
  const { data } = await apiClient.get('/api/search', {
    params: { q },
    signal,
  });
  return Array.isArray(data) ? data : [];
}

export async function fetchQuotes(symbols = 'NVDA,AAPL,TSLA,MSFT') {
  const { data } = await apiClient.get('/api/quotes', {
    params: { symbols },
  });
  return Array.isArray(data) ? data : [];
}

export async function analyzeStock({ companyName = '', symbol = null, enableAgent = true }) {
  const { data } = await apiClient.post('/api/analyze', {
    company_name: companyName,
    symbol,
    enable_agent: enableAgent,
  });
  return data;
}

export async function compareStocks(symbols) {
  const { data } = await apiClient.post('/api/compare', {
    symbols,
  });
  return Array.isArray(data) ? data : [];
}

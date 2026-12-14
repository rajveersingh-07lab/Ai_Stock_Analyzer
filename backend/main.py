from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, Any
import yfinance as yf
import pandas as pd
import numpy as np
import datetime
import time
import os
import json
import re
import threading
import traceback
import httpx
from dotenv import load_dotenv
from google import genai
from google.genai import types

load_dotenv()

app = FastAPI(title="Stockwise API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
FMP_API_KEY = os.getenv("FMP_API_KEY")
gemini_client = genai.Client(api_key=GEMINI_API_KEY) if GEMINI_API_KEY else None

# ─── TTL Cache ───────────────────────────────────────────
_cache: dict[str, tuple[float, Any]] = {}
_cache_lock = threading.Lock()

SEARCH_TTL = 120
QUOTES_TTL = 120
ANALYZE_TTL = 300
COMPARE_TTL = 300


def cache_get(key: str, ttl: int) -> Any:
    now = time.time()
    with _cache_lock:
        entry = _cache.get(key)
        if entry and (now - entry[0]) < ttl:
            return entry[1]
    return None


def cache_set(key: str, value: Any) -> None:
    with _cache_lock:
        if len(_cache) > 256:
            oldest_key = min(_cache, key=lambda k: _cache[k][0])
            _cache.pop(oldest_key, None)
        _cache[key] = (time.time(), value)


# ─── Constants & Headers ─────────────────────────────────
YF_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                  "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "application/json,text/plain,*/*",
}

CURRENCY_SYMBOLS = {
    "USD": "$",
    "INR": "₹",
    "EUR": "€",
    "GBP": "£",
    "JPY": "¥",
    "CAD": "C$",
    "AUD": "A$",
    "HKD": "HK$",
    "SGD": "S$",
    "CHF": "CHF ",
    "CNY": "¥",
}

TICKER_RE = re.compile(r"^[A-Z0-9]{1,10}([.\-][A-Z0-9]{1,5})?$")


# ─── Models ──────────────────────────────────────────────
class AnalyzeRequest(BaseModel):
    company_name: str = ""
    symbol: Optional[str] = None
    enable_agent: bool = True


class CompareRequest(BaseModel):
    symbols: list[str]


# ─── Helpers ─────────────────────────────────────────────
def get_currency_symbol(currency: Optional[str], symbol: str = "") -> tuple[str, str]:
    cur = (currency or "").upper().strip()
    if not cur:
        if symbol.endswith((".NS", ".BO")):
            cur = "INR"
        elif symbol.endswith(".L"):
            cur = "GBP"
        elif symbol.endswith((".DE", ".PA", ".AS")):
            cur = "EUR"
        elif symbol.endswith(".TO"):
            cur = "CAD"
        else:
            cur = "USD"
    return cur, CURRENCY_SYMBOLS.get(cur, f"{cur} ")


def safe_yf_dict(func, max_retries: int = 2, default: Optional[dict] = None) -> dict:
    fallback = default if default is not None else {}
    for attempt in range(max_retries):
        try:
            res = func()
            return res if isinstance(res, dict) else fallback
        except Exception as e:
            if "rate" in str(e).lower() and attempt < max_retries - 1:
                time.sleep((2 ** attempt) * 1.0)
                continue
            return fallback
    return fallback


def safe_fast_info(stock: yf.Ticker) -> dict:
    try:
        fi = stock.fast_info
        if not fi:
            return {}
        keys = [
            "last_price", "previous_close", "open", "day_high", "day_low",
            "year_high", "year_low", "market_cap", "currency",
            "three_month_average_volume", "ten_day_average_volume",
        ]
        out = {}
        for k in keys:
            try:
                val = fi[k] if k in fi else getattr(fi, k, None)
                if val is not None and not (isinstance(val, float) and np.isnan(val)):
                    out[k] = val
            except Exception:
                continue
        return out
    except Exception:
        return {}


def search_yahoo_direct(query: str, max_results: int = 8) -> list[dict]:
    for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
        try:
            url = f"https://{host}/v1/finance/search"
            r = httpx.get(
                url,
                params={"q": query, "quotesCount": max_results, "newsCount": 0},
                headers=YF_HEADERS,
                timeout=8.0,
            )
            if r.status_code == 200:
                quotes = r.json().get("quotes", [])
                results = []
                for item in quotes:
                    if item.get("quoteType") in ("EQUITY", "ETF", "MUTUALFUND"):
                        results.append({
                            "symbol": item.get("symbol", ""),
                            "name": item.get("shortname") or item.get("longname") or item.get("symbol", ""),
                            "exchange": item.get("exchDisp") or item.get("exchange", ""),
                            "type": item.get("quoteType", ""),
                        })
                if results:
                    return results
        except Exception:
            continue
    return []


def run_search(query: str, max_results: int = 8) -> list[dict]:
    key = f"search:{query.strip().lower()}:{max_results}"
    cached = cache_get(key, SEARCH_TTL)
    if cached is not None:
        return cached

    results = []
    try:
        search = yf.Search(query, max_results=max_results)
        for item in (search.quotes if hasattr(search, "quotes") and search.quotes else []):
            if item.get("quoteType") in ("EQUITY", "ETF", "MUTUALFUND"):
                results.append({
                    "symbol": item.get("symbol", ""),
                    "name": item.get("shortname") or item.get("longname") or item.get("symbol", ""),
                    "exchange": item.get("exchDisp") or item.get("exchange", ""),
                    "type": item.get("quoteType", ""),
                })
    except Exception:
        results = []

    if not results:
        results = search_yahoo_direct(query, max_results=max_results)

    cache_set(key, results)
    return results


def resolve_ticker(company: str, explicit_symbol: Optional[str] = None) -> tuple[str, str]:
    if explicit_symbol and explicit_symbol.strip():
        sym = explicit_symbol.strip().upper()
        return sym, company.strip() or sym

    cleaned = company.strip()
    upper = cleaned.upper()
    if TICKER_RE.match(upper):
        return upper, upper

    matches = run_search(cleaned, max_results=5)
    if matches:
        return matches[0]["symbol"], matches[0]["name"]

    fallback = upper.replace(" ", "")
    return fallback, cleaned or fallback


def fetch_fmp_json(endpoints: list[tuple[str, dict]]) -> list[dict]:
    if not FMP_API_KEY:
        return []
    for url, params in endpoints:
        try:
            r = httpx.get(url, params={**params, "apikey": FMP_API_KEY}, timeout=8.0)
            if r.status_code == 200:
                data = r.json()
                if isinstance(data, list) and data and isinstance(data[0], dict):
                    return data
        except Exception:
            continue
    return []


def fetch_fmp_fundamentals(symbol: str) -> dict:
    if not FMP_API_KEY:
        return {}
    cache_key = f"fmp:{symbol}"
    cached = cache_get(cache_key, ANALYZE_TTL)
    if cached is not None:
        return cached

    merged: dict = {}
    prof_list = fetch_fmp_json([
        ("https://financialmodelingprep.com/stable/profile", {"symbol": symbol}),
        (f"https://financialmodelingprep.com/api/v3/profile/{symbol}", {}),
    ])
    if prof_list:
        p = prof_list[0]
        merged.update({
            "longName": p.get("companyName"),
            "sector": p.get("sector"),
            "industry": p.get("industry"),
            "country": p.get("country"),
            "city": p.get("city"),
            "state": p.get("state"),
            "fullTimeEmployees": p.get("fullTimeEmployees"),
            "longBusinessSummary": p.get("description"),
            "website": p.get("website"),
            "marketCap": p.get("marketCap") or p.get("mktCap"),
            "beta": p.get("beta"),
            "exchange": p.get("exchange") or p.get("exchangeShortName"),
        })
        if p.get("ceo"):
            merged["companyOfficers"] = [{"name": p.get("ceo")}]
        last_div = p.get("lastDiv") or p.get("lastDividend")
        price = p.get("price")
        if last_div and price:
            try:
                merged["trailingAnnualDividendYield"] = float(last_div) / float(price)
            except Exception:
                pass

    ratios_list = fetch_fmp_json([
        ("https://financialmodelingprep.com/stable/ratios-ttm", {"symbol": symbol}),
        (f"https://financialmodelingprep.com/api/v3/ratios-ttm/{symbol}", {}),
    ])
    if ratios_list:
        r = ratios_list[0]
        pe = r.get("priceToEarningsRatioTTM") or r.get("peRatioTTM")
        dy = r.get("dividendYieldTTM") or r.get("dividendYielTTM")
        pm = r.get("netProfitMarginTTM")
        eps = r.get("netIncomePerShareTTM")
        if pe is not None:
            merged["trailingPE"] = pe
        if dy is not None:
            merged["trailingAnnualDividendYield"] = dy
        if pm is not None:
            merged["profitMargins"] = pm
        if eps is not None:
            merged["trailingEps"] = eps

    cleaned = {k: v for k, v in merged.items() if v not in (None, "", [])}
    cache_set(cache_key, cleaned)
    return cleaned


def merge_missing_info(info: dict, fallback_info: dict) -> dict:
    if not fallback_info:
        return info
    out = dict(info or {})
    for k, v in fallback_info.items():
        if out.get(k) in (None, "", "N/A", []):
            out[k] = v
    return out


def fetch_yahoo_v8_chart(symbol: str, range_str: str = "2y", interval: str = "1d") -> tuple[pd.DataFrame, dict]:
    for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
        try:
            url = f"https://{host}/v8/finance/chart/{symbol}"
            r = httpx.get(
                url,
                params={"range": range_str, "interval": interval},
                headers=YF_HEADERS,
                timeout=10.0,
            )
            if r.status_code != 200:
                continue
            data = r.json()
            result_list = data.get("chart", {}).get("result") or []
            if not result_list:
                continue
            res = result_list[0]
            meta = res.get("meta") or {}
            timestamps = res.get("timestamp") or []
            quote = (res.get("indicators", {}).get("quote") or [{}])[0]
            adj_close = (res.get("indicators", {}).get("adjclose") or [{}])[0].get("adjclose")
            closes = adj_close or quote.get("close") or []
            opens = quote.get("open") or closes
            highs = quote.get("high") or closes
            lows = quote.get("low") or closes
            volumes = quote.get("volume") or [0] * len(timestamps)

            if not timestamps or not closes:
                continue

            idx = pd.to_datetime(timestamps, unit="s", utc=True).tz_convert(None).normalize()
            df = pd.DataFrame(
                {
                    "Open": opens,
                    "High": highs,
                    "Low": lows,
                    "Close": closes,
                    "Volume": volumes,
                },
                index=idx,
            ).dropna(subset=["Close"])
            df = df[~df.index.duplicated(keep="last")]
            return df, meta
        except Exception:
            continue
    return pd.DataFrame(), {}


def fetch_price_history(symbol: str, stock: yf.Ticker, period: str = "2y") -> tuple[pd.DataFrame, dict]:
    df = pd.DataFrame()
    meta: dict = {}

    try:
        df = stock.history(period=period, auto_adjust=True)
    except Exception:
        df = pd.DataFrame()

    if df is None or df.empty:
        try:
            end_date = datetime.date.today() + datetime.timedelta(days=1)
            days = 730 if period == "2y" else 365
            start_date = end_date - datetime.timedelta(days=days)
            df = yf.download(symbol, start=start_date, end=end_date, auto_adjust=True, progress=False)
        except Exception:
            df = pd.DataFrame()

    if df is None or df.empty:
        df, meta = fetch_yahoo_v8_chart(symbol, range_str=period, interval="1d")

    if df is not None and not df.empty and isinstance(df.columns, pd.MultiIndex):
        df.columns = df.columns.get_level_values(0)

    return (df if df is not None else pd.DataFrame()), meta


def extract_series(df: pd.DataFrame, col: str) -> pd.Series:
    if col not in df.columns:
        return pd.Series(dtype=float)
    s = df[col]
    return s if isinstance(s, pd.Series) else s.iloc[:, 0]


def calculate_rsi(series: pd.Series, period: int = 14) -> pd.Series:
    delta = series.diff()
    gain = delta.clip(lower=0).rolling(period).mean()
    loss = -delta.clip(upper=0).rolling(period).mean()
    rs = gain / loss.replace(0, np.nan)
    rsi = 100 - (100 / (1 + rs))
    return rsi.replace([np.inf, -np.inf], np.nan).fillna(50.0)


def fmt_val(val: Any, suffix: str = "", prefix: str = "", decimals: int = 2) -> str:
    if val is None or val == "N/A":
        return "N/A"
    try:
        f = float(val)
        if np.isnan(f):
            return "N/A"
        if abs(f) >= 1e12:
            return f"{prefix}{f/1e12:.{decimals}f}T{suffix}"
        if abs(f) >= 1e9:
            return f"{prefix}{f/1e9:.{decimals}f}B{suffix}"
        if abs(f) >= 1e6:
            return f"{prefix}{f/1e6:.{decimals}f}M{suffix}"
        return f"{prefix}{f:.{decimals}f}{suffix}"
    except Exception:
        return str(val)


def normalize_dividend_yield(info: dict) -> Any:
    trailing = info.get("trailingAnnualDividendYield")
    if trailing is not None and isinstance(trailing, (int, float)) and not np.isnan(trailing):
        return float(trailing)
    dy = info.get("dividendYield")
    if dy is None or dy == "N/A":
        return "N/A"
    try:
        f = float(dy)
        if np.isnan(f):
            return "N/A"
        return f / 100.0 if f > 0.25 else f
    except Exception:
        return "N/A"


def build_fallback_ai(ticker_sym: str, full_name: str, metrics: dict, currency_symbol: str) -> dict:
    rsi = metrics.get("rsi", 50.0)
    price = metrics.get("current_price", 0.0)
    sma_50 = metrics.get("sma_50", price)
    sma_200 = metrics.get("sma_200", price)
    vol = metrics.get("volatility", 0.25)
    high_52w = metrics.get("high_52w", price)
    low_52w = metrics.get("low_52w", price)

    above_50 = price >= sma_50 if sma_50 else True
    above_200 = price >= sma_200 if sma_200 else True

    if above_50 and above_200 and rsi < 70:
        verdict = "BUY"
        thesis = f"{full_name} trades above both its 50-day and 200-day moving averages with healthy RSI ({rsi:.1f})."
    elif (not above_50 and not above_200) or rsi > 75:
        verdict = "SELL"
        thesis = (
            f"{full_name} shows stretched momentum (RSI {rsi:.1f}) or sits below key trend averages, signaling caution."
        )
    else:
        verdict = "HOLD"
        thesis = f"{full_name} shows mixed trend signals with RSI at {rsi:.1f}; wait for a clearer breakout."

    pct_52 = round(((price - low_52w) / max(high_52w - low_52w, 0.01)) * 100, 1)

    return {
        "verdict": verdict,
        "thesis": thesis,
        "source": "quantitative_fallback",
        "sections": {
            "trend": (
                f"{ticker_sym} currently trades at {currency_symbol}{price:,.2f}, "
                f"{'above' if above_50 else 'below'} its 50-day average ({currency_symbol}{sma_50:,.2f}) "
                f"and {'above' if above_200 else 'below'} its 200-day average ({currency_symbol}{sma_200:,.2f})."
            ),
            "momentum": (
                f"14-day RSI sits at {rsi:.1f}, indicating "
                f"{'overbought conditions' if rsi > 70 else 'oversold territory' if rsi < 30 else 'balanced momentum'} "
                f"within its 52-week range ({pct_52}% off the low)."
            ),
            "risk": (
                f"Annualized volatility is {vol * 100:.1f}%, which represents "
                f"{'elevated' if vol > 0.35 else 'moderate'} daily price swings relative to broad market benchmarks."
            ),
            "watch": (
                f"Watch support near the 50-day average ({currency_symbol}{sma_50:,.2f}) and resistance "
                f"around the 52-week high ({currency_symbol}{high_52w:,.2f})."
            ),
        },
        "reasons": [
            f"Trading at {pct_52}% of its 52-week range ({currency_symbol}{low_52w:,.2f} – {currency_symbol}{high_52w:,.2f}).",
            f"14-day RSI at {rsi:.1f} ({'room before 70 overbought' if rsi < 70 else 'extended above 70'}).",
            f"Annualized volatility measured at {vol * 100:.1f}% over the trailing 2-year window.",
        ],
    }


def get_ai_analysis(ticker_sym: str, full_name: str, metrics: dict, info: dict, currency_symbol: str) -> dict:
    fallback = build_fallback_ai(ticker_sym, full_name, metrics, currency_symbol)
    if not gemini_client:
        return fallback

    try:
        prompt = f"""You are a senior equity analyst. Analyze {full_name} ({ticker_sym}) and return STRICT JSON matching this schema:
{{
  "verdict": "BUY" | "HOLD" | "SELL",
  "thesis": "One concise plain-English sentence explaining the verdict.",
  "sections": {{
    "trend": "2-3 sentences on price vs 50-day/200-day moving averages and 52-week range.",
    "momentum": "2-3 sentences on 14-day RSI and volume behavior.",
    "risk": "2-3 sentences on annualized volatility, valuation (P/E, margins, debt), and downside risks.",
    "watch": "2-3 sentences on key price levels and upcoming catalysts to monitor."
  }},
  "reasons": [
    "Concise bullet 1 with specific numbers",
    "Concise bullet 2 with specific numbers",
    "Concise bullet 3 with specific numbers"
  ]
}}

Live Data:
- Price: {currency_symbol}{metrics.get('current_price')}
- 50D SMA: {currency_symbol}{metrics.get('sma_50')} | 200D SMA: {currency_symbol}{metrics.get('sma_200')}
- 52W Range: {currency_symbol}{metrics.get('low_52w')} to {currency_symbol}{metrics.get('high_52w')}
- RSI (14): {metrics.get('rsi')}
- Annualized Volatility: {round(metrics.get('volatility', 0) * 100, 2)}%
- P/E Ratio: {metrics.get('pe')}
- Market Cap: {fmt_val(metrics.get('market_cap'), prefix=currency_symbol)}
- Revenue Growth: {info.get('revenueGrowth', 'N/A')}
- Profit Margin: {info.get('profitMargins', 'N/A')}
- Beta: {metrics.get('beta')}
- Business: {str(info.get('longBusinessSummary', 'N/A'))[:400]}
"""
        response = gemini_client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt,
            config=types.GenerateContentConfig(
                temperature=0.25,
                max_output_tokens=900,
                response_mime_type="application/json",
            ),
        )
        parsed = json.loads(response.text)
        verdict = str(parsed.get("verdict", fallback["verdict"])).upper().strip()
        if verdict not in ("BUY", "HOLD", "SELL"):
            verdict = fallback["verdict"]

        sections = parsed.get("sections") or {}
        reasons = parsed.get("reasons") or fallback["reasons"]
        return {
            "verdict": verdict,
            "thesis": str(parsed.get("thesis") or fallback["thesis"]),
            "source": "gemini",
            "sections": {
                "trend": str(sections.get("trend") or fallback["sections"]["trend"]),
                "momentum": str(sections.get("momentum") or fallback["sections"]["momentum"]),
                "risk": str(sections.get("risk") or fallback["sections"]["risk"]),
                "watch": str(sections.get("watch") or fallback["sections"]["watch"]),
            },
            "reasons": [str(r) for r in reasons[:4]],
        }
    except Exception:
        return fallback


# ─── Routes ──────────────────────────────────────────────
@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "gemini": bool(gemini_client),
        "fmp": bool(FMP_API_KEY),
        "cache_entries": len(_cache),
    }


@app.get("/api/search")
def search_stocks(q: str = Query(..., min_length=1)):
    """Autocomplete: returns list of {symbol, name, exchange, type} matching query."""
    return run_search(q, max_results=8)


@app.get("/api/quotes")
def get_quotes(symbols: str = Query("NVDA,AAPL,TSLA,MSFT")):
    """Lightweight live quotes + 10-point sparklines for Popular Today chips and ticker strip."""
    sym_list = [s.strip().upper() for s in symbols.split(",") if s.strip()][:8]
    cache_key = f"quotes:{','.join(sym_list)}"
    cached = cache_get(cache_key, QUOTES_TTL)
    if cached is not None:
        return cached

    output = []
    for sym in sym_list:
        try:
            df, meta = fetch_yahoo_v8_chart(sym, range_str="1mo", interval="1d")
            if df.empty:
                stock = yf.Ticker(sym)
                df, _ = fetch_price_history(sym, stock, period="1mo")
            if df.empty:
                continue

            close_s = extract_series(df, "Close").dropna()
            if close_s.empty:
                continue

            price = float(meta.get("regularMarketPrice") or close_s.iloc[-1])
            prev = float(close_s.iloc[-2]) if len(close_s) >= 2 else price

            change_pct = ((price - prev) / prev * 100.0) if prev else 0.0
            cur, cur_sym = get_currency_symbol(meta.get("currency"), sym)
            spark = [round(float(v), 2) for v in close_s.tail(12).values]

            output.append({
                "symbol": sym,
                "name": meta.get("shortName") or meta.get("longName") or sym,
                "price": round(price, 2),
                "change_pct": round(change_pct, 2),
                "currency": cur,
                "currency_symbol": cur_sym,
                "sparkline": spark,
            })
        except Exception:
            continue

    cache_set(cache_key, output)
    return output


@app.post("/api/analyze")
def analyze_stock(req: AnalyzeRequest):
    try:
        ticker_sym, resolved_name = resolve_ticker(req.company_name, req.symbol)
        cache_key = f"analyze:{ticker_sym}:{req.enable_agent}"
        cached = cache_get(cache_key, ANALYZE_TTL)
        if cached is not None:
            return cached

        stock = yf.Ticker(ticker_sym)
        info = safe_yf_dict(lambda: stock.info, default={})
        if not info.get("longBusinessSummary") or info.get("trailingPE") is None:
            info = merge_missing_info(info, fetch_fmp_fundamentals(ticker_sym))
        fast = safe_fast_info(stock)
        df, chart_meta = fetch_price_history(ticker_sym, stock, period="2y")

        if df.empty:
            raise HTTPException(
                status_code=404,
                detail=f"No price data found for '{ticker_sym}'. Check the ticker symbol or try again shortly.",
            )

        close_s = extract_series(df, "Close").dropna()
        if close_s.empty:
            raise HTTPException(status_code=404, detail=f"No closing price series available for '{ticker_sym}'.")

        open_s = extract_series(df, "Open").reindex(close_s.index).ffill()
        high_s = extract_series(df, "High").reindex(close_s.index).ffill()
        low_s = extract_series(df, "Low").reindex(close_s.index).ffill()
        volume_s = extract_series(df, "Volume").reindex(close_s.index).fillna(0)

        full_name = (
            info.get("longName")
            or info.get("shortName")
            or chart_meta.get("longName")
            or chart_meta.get("shortName")
            or resolved_name
            or ticker_sym
        )
        search_exchange = None
        if full_name.upper() == ticker_sym.upper() or not info.get("exchange"):
            for m in run_search(ticker_sym, max_results=3):
                if m.get("symbol", "").upper() == ticker_sym.upper():
                    if full_name.upper() == ticker_sym.upper() and m.get("name"):
                        full_name = m["name"]
                    search_exchange = m.get("exchange")
                    break

        cur, cur_sym = get_currency_symbol(
            info.get("currency") or fast.get("currency") or chart_meta.get("currency"),
            ticker_sym,
        )

        daily_ret = close_s.pct_change().dropna()
        volatility = float(np.std(daily_ret) * np.sqrt(252)) if not daily_ret.empty else 0.0
        rsi_series = calculate_rsi(close_s)
        sma_50 = float(close_s.rolling(50).mean().iloc[-1]) if len(close_s) >= 50 else float(close_s.mean())
        sma_200 = float(close_s.rolling(200).mean().iloc[-1]) if len(close_s) >= 200 else float(close_s.mean())

        current_price = float(
            info.get("currentPrice")
            or fast.get("last_price")
            or chart_meta.get("regularMarketPrice")
            or close_s.iloc[-1]
        )
        prev_close = float(
            info.get("previousClose")
            or fast.get("previous_close")
            or (close_s.iloc[-2] if len(close_s) >= 2 else close_s.iloc[-1])
        )
        change_pct = ((current_price - prev_close) / prev_close * 100.0) if prev_close else 0.0

        open_price = float(info.get("open") or fast.get("open") or open_s.iloc[-1])
        day_high = float(info.get("dayHigh") or fast.get("day_high") or high_s.iloc[-1])
        day_low = float(info.get("dayLow") or fast.get("day_low") or low_s.iloc[-1])

        recent_252 = close_s.tail(252)
        high_52w = float(info.get("fiftyTwoWeekHigh") or fast.get("year_high") or chart_meta.get("fiftyTwoWeekHigh") or recent_252.max())
        low_52w = float(info.get("fiftyTwoWeekLow") or fast.get("year_low") or chart_meta.get("fiftyTwoWeekLow") or recent_252.min())
        rsi_val = float(rsi_series.iloc[-1]) if not np.isnan(rsi_series.iloc[-1]) else 50.0

        avg_vol = (
            info.get("averageVolume")
            or fast.get("three_month_average_volume")
            or fast.get("ten_day_average_volume")
            or (int(volume_s.tail(60).mean()) if not volume_s.empty else "N/A")
        )

        metrics = {
            "current_price": round(current_price, 2),
            "prev_close": round(prev_close, 2),
            "change_pct": round(change_pct, 2),
            "open": round(open_price, 2),
            "day_high": round(day_high, 2),
            "day_low": round(day_low, 2),
            "high_52w": round(high_52w, 2),
            "low_52w": round(low_52w, 2),
            "sma_50": round(sma_50, 2),
            "sma_200": round(sma_200, 2),
            "volatility": round(volatility, 4),
            "rsi": round(rsi_val, 2),
            "pe": info.get("trailingPE", "N/A"),
            "market_cap": info.get("marketCap") or fast.get("market_cap") or "N/A",
            "dividend_yield": normalize_dividend_yield(info),
            "beta": info.get("beta", "N/A"),
            "volume": avg_vol,
            "eps": info.get("trailingEps", "N/A"),
            "revenue_growth": info.get("revenueGrowth", "N/A"),
            "profit_margin": info.get("profitMargins", "N/A"),
        }

        officers = info.get("companyOfficers")
        ceo_name = "N/A"
        if isinstance(officers, list) and len(officers) > 0 and isinstance(officers[0], dict):
            ceo_name = officers[0].get("name", "N/A")

        city = info.get("city")
        state = info.get("state")
        country = info.get("country", "N/A")
        hq = ", ".join([p for p in (city, state, country if country != "N/A" else None) if p]) or "N/A"

        company_info = {
            "sector": info.get("sector", "N/A"),
            "industry": info.get("industry", "N/A"),
            "country": country,
            "hq": hq,
            "exchange": info.get("exchange") or chart_meta.get("exchangeName") or search_exchange or "N/A",
            "website": info.get("website", ""),
            "employees": info.get("fullTimeEmployees", "N/A"),
            "summary": info.get("longBusinessSummary", "No company overview available."),
            "ceo": ceo_name,
        }

        chart_data = []
        for date, price, vol, hi, lo, rsi_v in zip(
            close_s.index,
            close_s.values,
            volume_s.values,
            high_s.values,
            low_s.values,
            rsi_series.values,
        ):
            chart_data.append({
                "date": date.strftime("%Y-%m-%d"),
                "price": round(float(price), 2) if not np.isnan(price) else 0.0,
                "volume": int(vol) if not np.isnan(vol) else 0,
                "high": round(float(hi), 2) if not np.isnan(hi) else 0.0,
                "low": round(float(lo), 2) if not np.isnan(lo) else 0.0,
                "rsi": round(float(rsi_v), 2) if not np.isnan(rsi_v) else 50.0,
            })

        ai = (
            get_ai_analysis(ticker_sym, full_name, metrics, info, cur_sym)
            if req.enable_agent
            else build_fallback_ai(ticker_sym, full_name, metrics, cur_sym)
        )

        payload = {
            "symbol": ticker_sym,
            "name": full_name,
            "currency": cur,
            "currency_symbol": cur_sym,
            "updated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "metrics": metrics,
            "company_info": company_info,
            "ai": ai,
            "chart_data": chart_data,
        }

        cache_set(cache_key, payload)
        return payload

    except HTTPException:
        raise
    except Exception as e:
        print(f"Analyze crash: {traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/compare")
def compare_stocks(req: CompareRequest):
    """Compare up to 3 stocks side-by-side on normalized 1-year % return."""
    try:
        cleaned_syms = [s.strip() for s in req.symbols if s.strip()][:3]
        if len(cleaned_syms) < 2:
            raise HTTPException(status_code=400, detail="Provide at least 2 symbols to compare.")

        cache_key = f"compare:{','.join(s.upper() for s in cleaned_syms)}"
        cached = cache_get(cache_key, COMPARE_TTL)
        if cached is not None:
            return cached

        results = []
        for sym in cleaned_syms:
            ticker_sym, resolved_name = resolve_ticker(sym)
            stock = yf.Ticker(ticker_sym)
            info = safe_yf_dict(lambda: stock.info, default={})
            if info.get("trailingPE") is None or not info.get("sector"):
                info = merge_missing_info(info, fetch_fmp_fundamentals(ticker_sym))
            fast = safe_fast_info(stock)
            df, chart_meta = fetch_price_history(ticker_sym, stock, period="1y")

            if df.empty:
                continue

            close_s = extract_series(df, "Close").dropna()
            if close_s.empty:
                continue

            full_name = (
                info.get("longName")
                or info.get("shortName")
                or chart_meta.get("shortName")
                or resolved_name
                or ticker_sym
            )
            cur, cur_sym = get_currency_symbol(
                info.get("currency") or fast.get("currency") or chart_meta.get("currency"),
                ticker_sym,
            )

            daily_ret = close_s.pct_change().dropna()
            volatility = float(np.std(daily_ret) * np.sqrt(252)) if not daily_ret.empty else 0.0
            norm = ((close_s / close_s.iloc[0]) - 1) * 100.0
            chart = [
                {"date": d.strftime("%Y-%m-%d"), "gain": round(float(v), 2)}
                for d, v in zip(norm.index, norm.values)
                if not np.isnan(v)
            ]

            results.append({
                "symbol": ticker_sym,
                "name": full_name,
                "currency": cur,
                "currency_symbol": cur_sym,
                "current_price": round(float(close_s.iloc[-1]), 2),
                "ytd_return": round(float(norm.iloc[-1]), 2),
                "volatility": round(volatility, 4),
                "pe": info.get("trailingPE", "N/A"),
                "market_cap": info.get("marketCap") or fast.get("market_cap") or "N/A",
                "sector": info.get("sector", "N/A"),
                "chart": chart,
            })

        if not results:
            raise HTTPException(status_code=404, detail="Could not fetch price data for the requested symbols.")

        cache_set(cache_key, results)
        return results
    except HTTPException:
        raise
    except Exception as e:
        print(f"Compare crash: {traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))

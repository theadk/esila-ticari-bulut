export interface ExchangeRates {
  USD: number;
  EUR: number;
  GBP: number;
  [key: string]: number;
}

export interface TcmbRateResult {
  success: boolean;
  currency: string;
  rate: number;
  forexBuying: number;
  forexSelling: number;
  date: string;
  bulletinNo?: string;
  source: 'TCMB' | 'TRY';
  error?: string;
}

export function normalizeCurrencyCode(currency?: string | null): string {
  const cleaned = String(currency || 'TRY').trim().toUpperCase();
  if (!cleaned || cleaned === 'TL' || cleaned === '₺') return 'TRY';
  return cleaned;
}

export const fetchExchangeRates = async (date?: string): Promise<ExchangeRates | null> => {
  try {
    const query = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? `?date=${encodeURIComponent(date)}` : '';
    const jsonRes = await fetch(`/api/exchange-rates/json${query}`);
    if (jsonRes.ok) {
      const payload = await jsonRes.json().catch(() => null);
      if (payload?.success && payload?.rates && typeof payload.rates === 'object') {
        const rates: ExchangeRates = { USD: 0, EUR: 0, GBP: 0 };
        for (const [code, entry] of Object.entries(payload.rates as Record<string, any>)) {
          const r = Number(entry?.rate || entry?.forexSelling || entry?.forexBuying || 0);
          if (r > 0) {
            rates[code.toUpperCase()] = r;
          }
        }
        return rates;
      }
    }

    const response = await fetch(`/api/exchange-rates${query}`);
    if (!response.ok) throw new Error('API error');
    const xmlText = await response.text();
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlText, 'text/xml');

    const currencies = xmlDoc.getElementsByTagName('Currency');
    const rates: ExchangeRates = { USD: 0, EUR: 0, GBP: 0 };

    for (let i = 0; i < currencies.length; i++) {
      const code = currencies[i].getAttribute('CurrencyCode')?.trim().toUpperCase();
      if (!code) continue;
      const unitRaw = parseFloat(currencies[i].getElementsByTagName('Unit')[0]?.textContent || '1');
      const unit = Number.isFinite(unitRaw) && unitRaw > 0 ? unitRaw : 1;
      const forexSelling = parseFloat(currencies[i].getElementsByTagName('ForexSelling')[0]?.textContent || '0');
      const forexBuying = parseFloat(currencies[i].getElementsByTagName('ForexBuying')[0]?.textContent || '0');
      const rawRate = forexSelling > 0 ? forexSelling : forexBuying;
      if (Number.isFinite(rawRate) && rawRate > 0) {
        rates[code] = Number((rawRate / unit).toFixed(4));
      }
    }
    return rates;
  } catch (err) {
    console.error('Failed to fetch exchange rates', err);
    return null;
  }
};

export const fetchTcmbRateForCurrency = async (
  currency: string,
  date?: string
): Promise<TcmbRateResult> => {
  const code = normalizeCurrencyCode(currency);
  const validDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';

  if (code === 'TRY') {
    return {
      success: true,
      currency: 'TRY',
      rate: 1,
      forexBuying: 1,
      forexSelling: 1,
      date: validDate || new Date().toISOString().slice(0, 10),
      source: 'TRY',
    };
  }

  try {
    const query = validDate ? `?date=${encodeURIComponent(validDate)}` : '';
    const res = await fetch(`/api/exchange-rates/json${query}`);
    if (res.ok) {
      const payload = await res.json().catch(() => null);
      const entry = payload?.rates?.[code];
      const rate = Number(entry?.rate || entry?.forexSelling || entry?.forexBuying || 0);
      if (payload?.success && rate > 0) {
        return {
          success: true,
          currency: code,
          rate: Number(rate.toFixed(4)),
          forexBuying: Number(entry?.forexBuying || rate),
          forexSelling: Number(entry?.forexSelling || rate),
          date: String(payload?.date || validDate || new Date().toISOString().slice(0, 10)),
          bulletinNo: String(payload?.bulletinNo || ''),
          source: 'TCMB',
        };
      }
    }

    const fallbackRates = await fetchExchangeRates(validDate || undefined);
    const fallbackRate = Number(fallbackRates?.[code] || 0);
    if (fallbackRate > 0) {
      return {
        success: true,
        currency: code,
        rate: Number(fallbackRate.toFixed(4)),
        forexBuying: fallbackRate,
        forexSelling: fallbackRate,
        date: validDate || new Date().toISOString().slice(0, 10),
        source: 'TCMB',
      };
    }

    return {
      success: false,
      currency: code,
      rate: 0,
      forexBuying: 0,
      forexSelling: 0,
      date: validDate || new Date().toISOString().slice(0, 10),
      source: 'TCMB',
      error: `TCMB kurlarında ${code} kuru bulunamadı.`,
    };
  } catch (err: any) {
    return {
      success: false,
      currency: code,
      rate: 0,
      forexBuying: 0,
      forexSelling: 0,
      date: validDate || new Date().toISOString().slice(0, 10),
      source: 'TCMB',
      error: err?.message || 'TCMB kuru çekilemedi.',
    };
  }
};


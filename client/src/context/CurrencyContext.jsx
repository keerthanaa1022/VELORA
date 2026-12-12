import React, { createContext, useContext, useState } from 'react';

const CurrencyContext = createContext(null);
const USD_RATE = 84.5;

export function CurrencyProvider({ children }) {
  const [currency, setCurrency] = useState('INR');

  const formatPrice = (amountInInr, explicitCurrency = null) => {
    const target = explicitCurrency || currency;
    const num = Number(amountInInr || 0);
    if (target === 'USD') {
      const converted = explicitCurrency === 'USD' ? num : num / USD_RATE;
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
      }).format(converted);
    }
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(num);
  };

  return (
    <CurrencyContext.Provider value={{ currency, setCurrency, formatPrice, usdRate: USD_RATE }}>
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  return useContext(CurrencyContext);
}

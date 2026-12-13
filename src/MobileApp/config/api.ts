
const getBaseURL = () => {
  const envUrl = process.env.REACT_NATIVE_API_BASE_URL;
  if (!envUrl) {
    throw new Error('Set REACT_NATIVE_API_BASE_URL in src/MobileApp/.env before starting Metro.');
  }
  if (!__DEV__ && envUrl.startsWith('http://')) {
    throw new Error('Release builds require an HTTPS REACT_NATIVE_API_BASE_URL.');
  }
  return envUrl.replace(/\/+$/, '');
};

// Commercial Bank PayDPI Configuration
export const API_BASE_URL = getBaseURL();
export const PAYMENT_GATEWAY_URL = 'https://cbcmpgs.gateway.mastercard.com';
export const CHECKOUT_SCRIPT_URL = 'https://cbcmpgs.gateway.mastercard.com/checkout/version/100/checkout.js';

// Payment configuration
export const PAYMENT_CONFIG = {
  currency: 'LKR',
  merchantName: 'TESTITCALANKALKR',
  displayControl: {
    billingAddress: 'HIDE',
    customerEmail: 'HIDE',
    shipping: 'HIDE'
  },
  returnUrl: 'https://www.abcd.lk'
};

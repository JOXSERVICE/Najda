export type GasCompany = 'townGas' | 'natgas' | 'other';

export const GAS_COMPANY_STORAGE_KEY = 'najda-gas-company';
export const GAS_COMPANIES: GasCompany[] = ['townGas', 'natgas', 'other'];

export const isGasCompany = (value: string | null): value is GasCompany =>
  value !== null && GAS_COMPANIES.includes(value as GasCompany);

export const getSavedGasCompany = (): GasCompany => {
  try {
    const savedCompany = localStorage.getItem(GAS_COMPANY_STORAGE_KEY);
    return isGasCompany(savedCompany) ? savedCompany : 'other';
  } catch (error) {
    console.warn('Could not read the saved gas company from local storage:', error);
    return 'other';
  }
};

export const saveGasCompany = (company: GasCompany) => {
  try {
    localStorage.setItem(GAS_COMPANY_STORAGE_KEY, company);
  } catch (error) {
    console.warn('Could not save the selected gas company to local storage:', error);
  }
};

export const getSavedGasEmergencyCallNumber = () => {
  const company = getSavedGasCompany();
  if (company === 'townGas') return '129';
  if (company === 'natgas') return '19990';
  return '16528';
};

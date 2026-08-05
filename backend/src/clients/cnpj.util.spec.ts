import {
  hasValidCnpjCheckDigits,
  hasValidCnpjFormat,
  isValidCnpj,
  normalizeCnpj,
} from './cnpj.util';

describe('cnpj.util', () => {
  describe('normalizeCnpj', () => {
    it('strips punctuation and upper-cases letters', () => {
      expect(normalizeCnpj('12.abc.345/01de-35')).toBe('12ABC34501DE35');
    });
  });

  describe('hasValidCnpjFormat', () => {
    it('accepts 12 alphanumeric chars followed by 2 digits', () => {
      expect(hasValidCnpjFormat('12ABC34501DE35')).toBe(true);
    });

    it('rejects lowercase letters', () => {
      expect(hasValidCnpjFormat('12abc34501de35')).toBe(false);
    });

    it('rejects letters in the check digit positions', () => {
      expect(hasValidCnpjFormat('12ABC34501DEAB')).toBe(false);
    });

    it('rejects wrong length', () => {
      expect(hasValidCnpjFormat('12ABC34501DE3')).toBe(false);
    });
  });

  describe('hasValidCnpjCheckDigits (official RFB example)', () => {
    it('validates the official example 12.ABC.345/01DE-35', () => {
      expect(hasValidCnpjCheckDigits('12ABC34501DE35')).toBe(true);
    });

    it('rejects a wrong check digit', () => {
      expect(hasValidCnpjCheckDigits('12ABC34501DE36')).toBe(false);
    });

    it('validates a fully numeric legacy-style CNPJ', () => {
      // 11.222.333/0001-81 is a well-known valid numeric CNPJ.
      expect(hasValidCnpjCheckDigits('11222333000181')).toBe(true);
      expect(hasValidCnpjCheckDigits('11222333000180')).toBe(false);
    });
  });

  describe('isValidCnpj', () => {
    it('normalizes and validates in one step', () => {
      expect(isValidCnpj('12.ABC.345/01DE-35')).toBe(true);
    });

    it('is case-insensitive on input', () => {
      expect(isValidCnpj('12.abc.345/01de-35')).toBe(true);
    });

    it('rejects garbage input', () => {
      expect(isValidCnpj('not-a-cnpj')).toBe(false);
    });
  });
});

import { describe, it, expect } from 'vitest';
import { isAllergyText } from '@/components/orders/counter/ui';
import { detectAllergy } from '@/lib/printing/allergy';
import { sanitizeMultiline, sanitizeText, stripControlChars } from '@/lib/sanitize';

describe('isAllergyText (Counter / KDS)', () => {
  it('marca alergias reales', () => {
    for (const note of [
      'Allergy: peanuts', 'nut allergy', 'soy alérgico al maní', 'sin gluten por favor',
      'celiac', 'lactose-free milk', 'no dairy', 'shellfish allergy', 'sin nueces', 'Alergia a mariscos',
    ]) expect(isAllergyText(note), note).toBe(true);
  });

  it('no marca palabras que solo contienen el pedazo', () => {
    for (const note of [
      'ready in 10 minutes', 'add a donut', 'coconut water', 'many napkins please',
      'mango smoothie', 'manual card', 'extra butter',
    ]) expect(isAllergyText(note), note).toBe(false);
  });

  it('el ticket impreso ve las mismas alergias que la tablet (una sola lista)', () => {
    for (const note of [
      'no soy please', 'soya allergy', 'sesame', 'lactose intolerant', 'sin lácteos',
      'coeliac', 'carries an EpiPen', 'anaphylaxis risk', 'gluten intolerance',
    ]) {
      expect(isAllergyText(note), note).toBe(true);
      expect(detectAllergy([note]), note).not.toBeNull();
    }
  });

  it('"soy" en español (yo soy) no es una alergia', () => {
    for (const note of ['Soy el de la moto roja', 'soy Ana, llamar al llegar', 'extra soy sauce']) {
      expect(isAllergyText(note), note).toBe(false);
      expect(detectAllergy([note]), note).toBeNull();
    }
  });
});

describe('caracteres de control en textos del cliente', () => {
  const ESC = String.fromCharCode(27);
  const GS = String.fromCharCode(29);
  const NUL = String.fromCharCode(0);

  it('se quitan los comandos de impresora y quedan saltos de línea y tabs', () => {
    expect(stripControlChars(`hola${ESC}p${NUL}${GS}V\nchau\tok`)).toBe('holapV\nchau\tok');
  });

  it('sanitizeMultiline y sanitizeText los quitan', () => {
    expect(sanitizeMultiline(`sin cebolla${ESC}@\nbien cocido`)).toBe('sin cebolla@\nbien cocido');
    expect(sanitizeText(`Ana${GS}V${NUL}`)).toBe('AnaV');
  });
});

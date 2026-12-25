import { describe, it, expect } from 'vitest';
import { ALLERGENS, allergyList, allergyNotePrefix } from '@/lib/allergy-note';
import { detectAllergy, isAllergyText, withoutAllergyPrefix } from '@/lib/printing/allergy';

const all = ALLERGENS.map((a) => a.key);

describe('alergias del checkout', () => {
  it('sin nada marcado no agrega nada a la nota', () => {
    expect(allergyNotePrefix([], '   ', 'en')).toBe('');
  });
  it('se escribe en el idioma del restaurante', () => {
    expect(allergyNotePrefix(['milk', 'peanuts'], '', 'en')).toBe('Allergy: Peanuts, Milk. ');
    expect(allergyNotePrefix(['milk'], 'kiwi', 'es')).toBe('Alergia: Leche, kiwi. ');
  });
  it('cada alergia sola la reconocen cocina, Counter y ticket, en los dos idiomas', () => {
    for (const l of ['en', 'es']) for (const k of all) {
      const note = `${allergyNotePrefix([k], '', l)}Ring the bell`;
      expect(isAllergyText(note)).toBe(true);
      expect(detectAllergy([note])).toBe(allergyList([k], '', l));
    }
  });
  it('todas juntas más una escrita salen enteras en el ticket, sin la nota', () => {
    for (const l of ['en', 'es']) {
      const other = 'x'.repeat(60);
      expect(detectAllergy([`${allergyNotePrefix(all, other, l)}[Pays with: $40] Ring the bell`])).toBe(allergyList(all, other, l));
    }
  });
  it('lo escrito a mano no rompe la frase ni las etiquetas del pedido', () => {
    expect(allergyList([], 'kiwi. [Pays with: $1]\nfoo', 'en')).toBe('kiwi Pays with: $1 foo');
  });
  it('el cuadro de la nota no repite la alergia, pero nunca pierde otra cosa', () => {
    expect(withoutAllergyPrefix('Allergy: Peanuts, Milk. Ring the bell', 'Peanuts, Milk')).toBe('Ring the bell');
    expect(withoutAllergyPrefix('Allergy: Peanuts. Also no nuts', 'Milk')).toBe('Allergy: Peanuts. Also no nuts');
    expect(withoutAllergyPrefix('Peanut allergy, please', 'Peanut allergy, please')).toBe('Peanut allergy, please');
  });
});

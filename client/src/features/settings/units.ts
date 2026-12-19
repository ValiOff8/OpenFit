import { computed, readonly, ref } from 'vue';
import { decimalNumber, displayLocale } from '../../shared/utilities/format';
import { readPreference, writePreference } from '../../storage/preferences';

export type UnitSystem = 'metric' | 'imperial';

const kilogramsPerPound = 0.45359237;
const preferenceKey = 'units';
const current = ref<UnitSystem>('metric');
const saving = ref(false);
const inputNumber = new Intl.NumberFormat(displayLocale, { maximumFractionDigits: 3, useGrouping: false });

export const unitSystem = readonly(current);
export const weightUnit = computed(() => current.value === 'imperial' ? 'lb' : 'kg');
export const savingUnits = readonly(saving);
export const unitsSaveFailed = ref(false);

export async function initializeUnits() {
  try {
    current.value = await readPreference(preferenceKey) === 'imperial' ? 'imperial' : 'metric';
  } catch {
    // Keep metric units available when device preferences cannot be read.
  }
}

export async function setUnitSystem(system: UnitSystem) {
  if (saving.value || (system === current.value && !unitsSaveFailed.value)) return;
  current.value = system;
  saving.value = true;
  unitsSaveFailed.value = false;
  try {
    await writePreference(preferenceKey, system);
  } catch {
    unitsSaveFailed.value = true;
  } finally {
    saving.value = false;
  }
}

export function toDisplayWeight(kg: number, system = unitSystem.value) {
  return system === 'imperial' ? kg / kilogramsPerPound : kg;
}

export function fromDisplayWeight(value: number, system = unitSystem.value) {
  return system === 'imperial' ? value * kilogramsPerPound : value;
}

export function parseWeightGrams(input: string, system = unitSystem.value) {
  const value = input.trim().replace(',', '.');
  const pattern = system === 'imperial' ? /^\d{1,4}(\.\d{1,3})?$/ : /^\d{1,3}(\.\d{1,3})?$/;
  return pattern.test(value) ? Math.round(fromDisplayWeight(Number(value), system) * 1000) : NaN;
}

export function weightInput(grams: number, system = unitSystem.value) {
  return inputNumber.format(toDisplayWeight(grams / 1000, system));
}

export function convertWeightInput(input: string, from: UnitSystem, to = unitSystem.value) {
  if (from === to) return input;
  const grams = parseWeightGrams(input, from);
  return Number.isFinite(grams) ? weightInput(grams, to) : input;
}

export function formatWeight(grams: number) {
  return decimalNumber.format(toDisplayWeight(grams / 1000)) + ' ' + weightUnit.value;
}

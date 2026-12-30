// Reads fields of JSON objects, checking that they have the expected types.

import { IllegalDesignError, type Color, type UnknownFields } from './design.ts';

export type Json = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function asObject(value: unknown, what: string): Json {
  if (!isObject(value)) throw wrongType(value, what, 'an object');
  return value;
}

/** One JSON object of a .sc file. Remembers which fields were read, so that the others can be kept unchanged. */
export class Fields {
  private readonly json: Json;
  /** How to refer to the object in messages to the user. */
  readonly what: string;
  private readonly known = new Set<string>();

  constructor(json: unknown, what: string) {
    this.what = what;
    this.json = asObject(json, what);
  }

  /**
   * The value of the first of these keys that is present; keys after the first are older names of the same field.
   * A field that is null counts as absent.
   */
  private get(keys: readonly string[]): unknown {
    for (const key of keys) this.known.add(key);
    for (const key of keys) {
      const value = Object.hasOwn(this.json, key) ? this.json[key] : undefined;
      if (value !== undefined && value !== null) return value;
    }
    return undefined;
  }

  has(...keys: string[]): boolean { return this.get(keys) !== undefined; }

  private optional<T>(keys: readonly string[], type: string, is: (value: unknown) => value is T): T | undefined {
    const value = this.get(keys);
    if (value === undefined || is(value)) return value;
    throw wrongType(value, `"${keys[0]}" of ${this.what}`, type);
  }

  number(...keys: string[]): number | undefined { return this.optional(keys, 'a number', isNumber); }
  int(...keys: string[]): number | undefined { return this.optional(keys, 'an integer', isInt); }
  string(...keys: string[]): string | undefined { return this.optional(keys, 'a string', isString); }
  boolean(...keys: string[]): boolean | undefined { return this.optional(keys, 'true or false', isBoolean); }
  object(...keys: string[]): Json | undefined { return this.optional(keys, 'an object', isObject); }
  list(...keys: string[]): readonly unknown[] | undefined { return this.optional(keys, 'a list', Array.isArray); }
  ints(...keys: string[]): readonly number[] | undefined {
    const list = this.optional(keys, 'a list of integers', Array.isArray) as readonly unknown[] | undefined;
    const bad = list?.findIndex((value) => !isInt(value)) ?? -1;
    if (bad >= 0) throw wrongType(list![bad], `Number ${bad + 1} in "${keys[0]}" of ${this.what}`, 'an integer');
    return list as readonly number[] | undefined;
  }
  strings(...keys: string[]): readonly string[] | undefined {
    return this.optional(keys, 'a list of strings', isStrings);
  }

  /** Older files can have other types of values, such as numbers, where there should be text. */
  text(...keys: string[]): string | undefined {
    const value = this.get(keys);
    return value === undefined || typeof value === 'string' ? value : JSON.stringify(value);
  }

  color(key: string): Color | undefined {
    const value = this.get([key]);
    return value === undefined ? undefined : parseColor(value);
  }

  /** For a field that must be present: `fields.required('start', fields.int('start'))`. */
  required<T>(key: string, value: T | undefined): T {
    if (value !== undefined) return value;
    throw new IllegalDesignError(`"${key}" is missing from ${this.what}:\n${shown(this.json)}`);
  }

  /** The fields that were not read. Call this last. */
  unknown(): UnknownFields {
    return Object.fromEntries(Object.entries(this.json).filter(([key]) => !this.known.has(key)));
  }
}

const isNumber = (value: unknown): value is number => typeof value === 'number';
const isInt = (value: unknown): value is number => Number.isInteger(value);
const isString = (value: unknown): value is string => typeof value === 'string';
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every(isString);

/** JSON for a message to the user. A whole design or helix would fill many pages. */
function shown(value: unknown): string {
  const json = JSON.stringify(value) ?? 'undefined';
  return json.length > 300 ? `${json.slice(0, 300)}…` : json;
}

const wrongType = (value: unknown, what: string, type: string): IllegalDesignError =>
  new IllegalDesignError(`${what} should be ${type}, but it is ${shown(value)}`);

const toHex = (value: number, digits: number): string => value.toString(16).padStart(digits, '0');

/**
 * Accepts '#rrggbb', '#rgb' and '#rrggbbaa' (the transparency is dropped), also without '#', an integer, or an object
 * with `r`, `g` and `b`. Anything else becomes black.
 */
export function parseColor(value: unknown): Color {
  if (isString(value)) {
    const digits = value.replace('#', '').toLowerCase();
    if (/^[0-9a-f]{6}([0-9a-f]{2})?$/.test(digits)) return `#${digits.slice(0, 6)}`;
    if (/^[0-9a-f]{3}$/.test(digits)) return `#${[...digits].map((digit) => digit + digit).join('')}`;
  }
  if (isInt(value) && value >= 0 && value <= 0xffffff) return `#${toHex(value, 6)}`;
  if (isObject(value)) {
    const rgb = [value.r, value.g, value.b];
    if (rgb.every((c): c is number => isInt(c) && c >= 0 && c <= 255)) return `#${rgb.map((c) => toHex(c, 2)).join('')}`;
  }
  console.warn(`The color ${JSON.stringify(value)} is not valid, so black is used instead.`);
  return '#000000';
}

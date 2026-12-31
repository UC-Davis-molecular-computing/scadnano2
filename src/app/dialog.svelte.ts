// Dialogs with a form. `ask` shows one and waits for the answer. Unlike in the Dart version, a mistake is explained in the
// dialog, which stays open to correct it, and a dialog starts with the present values, not those it was last closed with.

/** A field of a form. The type says what value it gives. */
export type Field<V extends FieldValue = FieldValue> = { readonly label: string; readonly value: V; readonly title?: string | undefined } & Input;
export type FieldValue = string | number | boolean;
type Input =
  /** A box with several lines if `rows` is given. */
  | { readonly input: 'text'; readonly rows?: number }
  | { readonly input: 'number'; readonly isInteger: boolean; readonly min?: number | undefined }
  | { readonly input: 'checkbox' }
  | { readonly input: 'choice'; readonly options: readonly string[] }
  | { readonly input: 'color' };

export const text = (label: string, value: string, options: { readonly rows?: number; readonly title?: string } = {}): Field<string> =>
  ({ input: 'text', label, value, ...options });
/** Whole numbers can't be larger than this, or below its negative: a helix or strand of more bases would only freeze the app. */
const LARGEST = 1_000_000;

export const integer = (label: string, value: number, options: { readonly min?: number; readonly title?: string } = {}): Field<number> =>
  ({ input: 'number', isInteger: true, label, value, ...options });
export const decimal = (label: string, value: number, title?: string): Field<number> => ({ input: 'number', isInteger: false, label, value, title });
export const checkbox = (label: string, value: boolean, title?: string): Field<boolean> => ({ input: 'checkbox', label, value, title });
export const choice = (label: string, options: readonly string[], value: string, title?: string): Field<string> =>
  ({ input: 'choice', label, options, value, title });
export const color = (label: string, value: string): Field<string> => ({ input: 'color', label, value });

type Fields = Readonly<Record<string, Field>>;
type Values<F extends Fields> = { readonly [K in keyof F]: NonNullable<F[K]>['value'] };

export interface Question<F extends Fields> {
  readonly title: string;
  readonly text?: string;
  /** Opens a page in a new tab. */
  readonly link?: { readonly label: string; readonly url: string };
  readonly fields: F;
  /** In place of OK and Cancel. */
  readonly buttons?: readonly string[];
  /** The fields that can't be changed now, because of the values of others. */
  readonly disabled?: (values: Values<F>) => readonly (keyof F)[];
  /** The values of other fields to change when the user changes `key`. */
  readonly update?: (values: Values<F>, key: keyof F) => Partial<Values<F>>;
  /** Why these values can't be used, if they can't. Numbers are already checked. */
  readonly problem?: (values: Values<F>) => string | undefined;
}

class Dialogs {
  open: { readonly question: Question<Fields>; readonly answer: (values: Values<Fields> | undefined) => void } | undefined = $state.raw();
}
export const dialogs = new Dialogs();

/** Shows a dialog. Gives the values once the user chooses OK, or undefined if they cancel. */
export function ask<F extends Fields>(question: Question<F>): Promise<Values<F> | undefined> {
  dialogs.open?.answer(undefined);
  return new Promise((resolve) => {
    dialogs.open = {
      question: question as unknown as Question<Fields>,
      answer(values) {
        dialogs.open = undefined;
        resolve(values as Values<F> | undefined);
      },
    };
  });
}

/** Asks with a button for each answer. Gives the one chosen, or undefined if the user closes the dialog with Escape. The first one gets the focus. */
export async function choose<B extends string>(title: string, text: string, buttons: readonly B[]): Promise<B | undefined> {
  return (await ask({ title, text, buttons, fields: {} }) as { readonly button: B } | undefined)?.button;
}

/** Why the form can't be used with these values, if it can't. */
export function problemOf(question: Question<Fields>, values: Values<Fields>): string | undefined {
  const disabled = question.disabled?.(values) ?? [];
  for (const [key, field] of Object.entries(question.fields)) {
    if (field.input !== 'number' || disabled.includes(key)) continue;
    // an empty box gives null
    const value = values[key], least = field.min === undefined ? '' : ` of at least ${field.min}`;
    if (typeof value !== 'number' || !Number.isFinite(value) || (field.isInteger && !Number.isInteger(value)) || value < (field.min ?? -Infinity)) {
      return `“${field.label}” must be a ${field.isInteger ? 'whole ' : ''}number${least}.`;
    }
    if (field.isInteger && Math.abs(value) > LARGEST) return `“${field.label}” is too large.`;
  }
  return question.problem?.(values);
}

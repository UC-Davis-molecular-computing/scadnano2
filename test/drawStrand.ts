import { createStrand } from '../src/state/createDesign.ts';
import type {
  Color, Domain, Insertion, Modification3Prime, Modification5Prime, ModificationInternal, Strand, Substrand, VendorFields,
} from '../src/state/design.ts';
import { dnaLength } from '../src/state/queries.ts';

/** Describes a strand from 5' to 3', for example `drawStrand(0, 0).to(8).cross(1).to(0).build()`. */
export const drawStrand = (helix: number, offset: number): StrandDrawing => new StrandDrawing(helix, offset);

/** Everything except `to`, `cross`, `loopout` and extensions applies to the last substrand drawn, or to the strand. */
class StrandDrawing {
  #helix: number;
  #offset: number;
  readonly #substrands: Substrand[] = [];
  readonly #modificationsInt = new Map<number, ModificationInternal>();
  #fields: Partial<Strand> = {};
  #sequence: string | undefined;

  constructor(helix: number, offset: number) {
    this.#helix = helix;
    this.#offset = offset;
  }

  /** Draws a domain to this offset, which is exclusive if the domain goes right and inclusive if it goes left. */
  to(offset: number): this {
    const forward = offset > this.#offset;
    const [start, end] = forward ? [this.#offset, offset] : [offset, this.#offset];
    this.#substrands.push({
      type: 'domain', helix: this.#helix, forward, start, end, deletions: [], insertions: [], unknownFields: {},
    });
    this.#offset = offset;
    return this;
  }

  cross(helix: number, offset = this.#offset): this {
    this.#helix = helix;
    this.#offset = offset;
    return this;
  }

  loopout(helix: number, numBases: number, offset = this.#offset): this {
    this.#substrands.push({ type: 'loopout', numBases, unknownFields: {} });
    return this.cross(helix, offset);
  }

  /** At the 5' end if nothing is drawn yet, otherwise at the 3' end. */
  extension(numBases: number, displayLength = 1, displayAngle = 35): this {
    this.#substrands.push({ type: 'extension', numBases, displayLength, displayAngle, unknownFields: {} });
    return this;
  }

  deletions(...deletions: number[]): this { return this.#changeDomain({ deletions }); }
  insertions(...insertions: Insertion[]): this { return this.#changeDomain({ insertions }); }
  domainName(name: string): this { return this.#change({ name }); }
  domainLabel(label: string): this { return this.#change({ label }); }
  domainColor(color: Color): this { return this.#change({ color }); }

  name(name: string): this { return this.#set({ name }); }
  label(label: string): this { return this.#set({ label }); }
  color(color: Color): this { return this.#set({ color }); }
  scaffold(): this { return this.#set({ isScaffold: true }); }
  circular(): this { return this.#set({ circular: true }); }
  vendorFields(vendorFields: VendorFields): this { return this.#set({ vendorFields }); }
  modification5p(modification5p: Modification5Prime): this { return this.#set({ modification5p }); }
  modification3p(modification3p: Modification3Prime): this { return this.#set({ modification3p }); }
  /** On this base, counted from the 5' end of the strand; by default on the last one drawn. */
  modificationInt(modification: ModificationInternal, idx = this.#length() - 1): this {
    this.#modificationsInt.set(idx, modification);
    return this;
  }

  /** The DNA sequence of the whole strand. */
  sequence(sequence: string): this {
    this.#sequence = sequence;
    return this;
  }

  build(): Strand {
    return createStrand(
      { ...this.#fields, substrands: this.#substrands, modificationsInt: this.#modificationsInt },
      this.#sequence,
    );
  }

  #length(): number { return this.#substrands.reduce((length, ss) => length + dnaLength(ss), 0); }

  #set(fields: Partial<Strand>): this {
    this.#fields = { ...this.#fields, ...fields };
    return this;
  }

  #change(fields: Partial<Pick<Substrand, 'name' | 'label' | 'color'>>): this {
    this.#substrands.push({ ...this.#substrands.pop()!, ...fields });
    return this;
  }

  #changeDomain(fields: Partial<Domain>): this {
    const last = this.#substrands.pop();
    if (last?.type !== 'domain') throw new Error('Draw a domain first');
    this.#substrands.push({ ...last, ...fields });
    return this;
  }
}

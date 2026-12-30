import { DEFAULT_VIEW_SETTINGS, type ViewSettings } from './viewSettings.ts';

export type { BasePairDisplay, ViewSettings } from './viewSettings.ts';

export const settings: ViewSettings = $state({ ...DEFAULT_VIEW_SETTINGS });

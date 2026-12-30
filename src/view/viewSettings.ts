// What the views show, with the Dart version's defaults. Saving them comes later, with the other settings.

export type BasePairDisplay = 'none' | 'lines' | 'rectangle';

export interface ViewSettings {
  showDna: boolean;
  showStrandNames: boolean;
  showStrandLabels: boolean;
  showDomainNames: boolean;
  showDomainLabels: boolean;
  strandNameFontSize: number;
  strandLabelFontSize: number;
  /** Also for domain labels, and the names and labels of loopouts and extensions, as in the Dart version. */
  domainNameFontSize: number;
  showModifications: boolean;
  showModificationConnectors: boolean;
  modificationFontSize: number;
  showMismatches: boolean;
  showDomainNameMismatches: boolean;
  showUnpairedInsertionDeletions: boolean;
  basePairDisplay: BasePairDisplay;
  /** Base pairs are shown also where the DNA doesn't pair. */
  showBasePairsWithMismatches: boolean;
  showLoopoutExtensionLengths: boolean;
  displayMajorTickOffsets: boolean;
  displayMajorTickOffsetsOnlyFirstHelix: boolean;
  majorTickOffsetFontSize: number;
  displayMajorTickWidths: boolean;
  displayMajorTickWidthsAllHelices: boolean;
  majorTickWidthFontSize: number;
  displayReverseDnaRightSideUp: boolean;
  showHelixCircles: boolean;
  showAxisArrows: boolean;
  showGridCoordinatesSideView: boolean;
  showSliceBar: boolean;
  /** Where the slice bar is; undefined for the smallest offset of the group shown. */
  sliceBarOffset: number | undefined;
  /** Selected strands keep their color, and get wider, instead of turning pink. */
  retainStrandColorOnSelection: boolean;
  /** Shows only the helices selected in the side view, and none if none is selected. */
  onlyDisplaySelectedHelices: boolean;
  /** Dropping strands past the ends of helices makes the helices longer. */
  dynamicallyUpdateHelices: boolean;
  /** Selection boxes and ropes select also what is only partly inside them. */
  selectionBoxIntersection: boolean;
}

/** As in the Dart version. */
export const DEFAULT_VIEW_SETTINGS: ViewSettings = {
  showDna: false,
  showStrandNames: false,
  showStrandLabels: false,
  showDomainNames: false,
  showDomainLabels: false,
  strandNameFontSize: 16,
  strandLabelFontSize: 16,
  domainNameFontSize: 10,
  showModifications: true,
  showModificationConnectors: true,
  modificationFontSize: 12,
  showMismatches: false,
  showDomainNameMismatches: false,
  showUnpairedInsertionDeletions: true,
  basePairDisplay: 'none',
  showBasePairsWithMismatches: false,
  showLoopoutExtensionLengths: false,
  displayMajorTickOffsets: true,
  displayMajorTickOffsetsOnlyFirstHelix: true,
  majorTickOffsetFontSize: 12,
  displayMajorTickWidths: false,
  displayMajorTickWidthsAllHelices: false,
  majorTickWidthFontSize: 8,
  displayReverseDnaRightSideUp: false,
  showHelixCircles: true,
  showAxisArrows: true,
  showGridCoordinatesSideView: false,
  showSliceBar: false,
  sliceBarOffset: undefined,
  retainStrandColorOnSelection: false,
  onlyDisplaySelectedHelices: false,
  dynamicallyUpdateHelices: false,
  selectionBoxIntersection: false,
};

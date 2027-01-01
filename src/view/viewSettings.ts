// What the views show, and other settings, with the Dart version's defaults except where noted. The browser saves them all.

export type BasePairDisplay = 'none' | 'lines' | 'rectangle';

/** When the browser saves the design. */
export const SAVE_DESIGN = ['onEdit', 'onExit', 'never', 'periodic'] as const;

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
  /** The width of the lines of strands. */
  strokeWidth: number;
  crossoverOpacity: number;
  /** Of crossovers between domains on the same helix in the same direction. */
  crossoverOpacitySameHelix: number;
  showModifications: boolean;
  showModificationConnectors: boolean;
  modificationFontSize: number;
  showMismatches: boolean;
  showDomainNameMismatches: boolean;
  showUnpairedInsertionDeletions: boolean;
  /** Exporting to oxDNA or oxView warns if there are bases without DNA. */
  warnAboutUnknownDnaOnExport: boolean;
  /** Opening the embedded oxView warns about them too. */
  warnAboutUnknownDnaInOxview: boolean;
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
  /** In the main view. Without them there are no circles either. */
  showHelices: boolean;
  showHelixCircles: boolean;
  /** Whether loading a design fits it into the views. */
  autofit: boolean;
  /**
   * Domain lines are drawn over the crossovers, loopouts and extensions, instead of under them. A design can have very
   * long ones, and enough of them is still visible to click. The Dart version draws strand by strand, so it has neither
   * order: a crossover of one strand covers the lines of the strands before it.
   */
  drawDomainLinesOverCrossovers: boolean;
  /** How much one notch of a mouse wheel zooms. */
  zoomSpeed: number;
  /** How far the views can zoom out and in, in pixels per unit of the design's coordinates, where a base is about 10 of them. */
  minZoom: number;
  maxZoom: number;
  /** Turns the views by 180 degrees about the z-axis, so that y points up. */
  invertY: boolean;
  showAxisArrows: boolean;
  showGridCoordinatesSideView: boolean;
  showDetailsInFooter: boolean;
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
  /** Whether a click that deselects several objects asks first. */
  warnDeselect: boolean;
  /** How many objects have to be selected for that question. */
  warnDeselectCount: number;
  pastedStrandsKeepColor: boolean;
  /** Which crossovers set the coordinates of helices where none is selected. At least one of these is on. */
  scaffoldCrossoversSetCoordinates: boolean;
  stapleCrossoversSetCoordinates: boolean;
  /** Exporting to oxDNA or oxView leaves out the other strands. */
  exportOnlySelectedStrands: boolean;
  /** In SVG files, every letter is a text of its own. */
  exportSvgTextSeparately: boolean;
  exportSvgEnds5p: boolean;
  exportSvgEnds3p: boolean;
  /** Pictures of selected strands show also the base pairs with other strands. */
  exportBasePairsIfOtherStrandNotSelected: boolean;
  /** Saving writes to the file that the design was opened from, if the browser can do that, instead of downloading it. */
  saveToOpenedFile: boolean;
  saveDesign: typeof SAVE_DESIGN[number];
  /** The seconds between saving the design, for `periodic`. */
  saveDesignPeriod: number;
  warnOnExitIfUnsaved: boolean;
  confirmBeforeReplacingDesign: boolean;
  clearHelixSelectionWhenLoading: boolean;
  /** The buttons of the select and edit modes. */
  showModes: boolean;
  /** The group in the side view. */
  shownGroup: string;
  /** The width of the side view, as a part of the window without oxView. */
  sideWidthPercent: number;
  /** The embedded oxView, right of the other views, and its width as a part of the window. */
  showOxview: boolean;
  oxviewWidthPercent: number;
}

/** As in the Dart version, except where noted. */
export const DEFAULT_VIEW_SETTINGS: ViewSettings = {
  showDna: true, // false in the Dart version
  showStrandNames: false,
  showStrandLabels: false,
  showDomainNames: false,
  showDomainLabels: false,
  strandNameFontSize: 16,
  strandLabelFontSize: 16,
  domainNameFontSize: 10,
  strokeWidth: 5,
  crossoverOpacity: 0.5,
  crossoverOpacitySameHelix: 0.5,
  showModifications: true,
  showModificationConnectors: true,
  modificationFontSize: 12,
  showMismatches: true, // false in the Dart version
  showDomainNameMismatches: true, // false in the Dart version
  showUnpairedInsertionDeletions: true,
  warnAboutUnknownDnaOnExport: true,
  warnAboutUnknownDnaInOxview: true,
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
  showHelices: true,
  showHelixCircles: true,
  autofit: true,
  drawDomainLinesOverCrossovers: true,
  zoomSpeed: 0.3,
  // the limits that the Dart version gives svg-pan-zoom, which the user can't change there
  minZoom: 0.01,
  maxZoom: 20,
  invertY: false,
  showAxisArrows: true,
  showGridCoordinatesSideView: false,
  showDetailsInFooter: false,
  showSliceBar: false,
  sliceBarOffset: undefined,
  retainStrandColorOnSelection: false,
  onlyDisplaySelectedHelices: false,
  dynamicallyUpdateHelices: false,
  selectionBoxIntersection: false,
  warnDeselect: true,
  warnDeselectCount: 5,
  pastedStrandsKeepColor: true,
  scaffoldCrossoversSetCoordinates: true,
  stapleCrossoversSetCoordinates: true,
  exportOnlySelectedStrands: false,
  exportSvgTextSeparately: false,
  exportSvgEnds5p: true,
  exportSvgEnds3p: true,
  exportBasePairsIfOtherStrandNotSelected: false,
  saveToOpenedFile: true, // not in the Dart version
  saveDesign: 'onEdit',
  saveDesignPeriod: 30,
  warnOnExitIfUnsaved: true,
  confirmBeforeReplacingDesign: true,
  clearHelixSelectionWhenLoading: false,
  showModes: true,
  shownGroup: '',
  sideWidthPercent: 10,
  showOxview: false,
  oxviewWidthPercent: 40,
};

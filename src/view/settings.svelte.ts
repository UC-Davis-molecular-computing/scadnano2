// What the views show, with the Dart version's defaults. Saving them comes later, with the other settings.

export interface ViewSettings {
  showDna: boolean;
  showModifications: boolean;
  showModificationConnectors: boolean;
  modificationFontSize: number;
  showUnpairedInsertionDeletions: boolean;
  displayMajorTickOffsets: boolean;
  displayReverseDnaRightSideUp: boolean;
  showHelixCircles: boolean;
  showDomainNames: boolean;
  /** Shows only the helices selected in the side view, and none if none is selected. */
  onlyDisplaySelectedHelices: boolean;
}

export const settings: ViewSettings = $state({
  showDna: false,
  showModifications: true,
  showModificationConnectors: true,
  modificationFontSize: 12,
  showUnpairedInsertionDeletions: true,
  displayMajorTickOffsets: true,
  displayReverseDnaRightSideUp: false,
  showHelixCircles: true,
  showDomainNames: false,
  onlyDisplaySelectedHelices: false,
});

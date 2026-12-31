// The Help menu. As in the Dart version, except that bugs of this version are reported in its own repository.

import type { MenuItem } from './contextMenu.svelte.ts';

export const GITHUB = 'https://github.com/UC-Davis-molecular-computing';
export const ISSUES = `${GITHUB}/scadnano2/issues`;

/** Opens a page in a new tab. The tooltip is its address, unless there is a better one. */
export const link = (label: string, url: string, title?: string): MenuItem => ({ label, title: title ?? url, run: () => { window.open(url, '_blank', 'noopener'); } });

const howToReport = (what: string, extra: string): string => `To file a bug report or feature request for ${what}, click on “New issue” on the top right of the page.\n\n`
  + `If it is a bug report, please include as much detailed information as possible, including ${extra}a copy of the .sc file that caused the error, and an exact `
  + 'description of the steps needed to help us reproduce the error.\n\n'
  + 'Note that you cannot upload a .sc file directly to GitHub, but if you put the .sc file in a .zip file, then it can be uploaded.';

const about = (): void => alert(`scadnano version ${import.meta.env.VITE_VERSION ?? '2'} (commit ${import.meta.env.VITE_COMMIT ?? 'unknown'}, ${import.meta.env.VITE_BUILT ?? 'not built'})\n\n`
  + 'scadnano is a program for designing synthetic DNA structures such as DNA origami.\n\n'
  + 'scadnano is a standalone project developed and maintained by the UC Davis Molecular Computing group. Though similar in design, scadnano is distinct from '
  + 'cadnano (https://cadnano.org), which is developed and maintained by the Douglas lab (https://bionano.ucsf.edu/) at UCSF. Autostaple and autobreak follow the '
  + 'algorithms of cadnano2, and autobreak can use the energy model of pyOrigamiBreak, also by the Douglas lab.');

export const helpMenu = (): MenuItem[] => [
  link('help (web interface)', `${GITHUB}/scadnano#readme`, 'Written for version 1, which works mostly the same.'),
  link('tutorial (web interface)', `${GITHUB}/scadnano/blob/main/tutorial/tutorial.md`, 'Written for version 1, which works mostly the same.'),
  link('help (Python scripting)', `${GITHUB}/scadnano-python-package#readme`),
  link('tutorial (Python scripting)', `${GITHUB}/scadnano-python-package/blob/main/tutorial/tutorial.md`),
  link('Python scripting API', 'https://scadnano-python-package.readthedocs.io'),
  { ...link('Bug report/feature request (web interface)', ISSUES, howToReport('version 2 of the scadnano web interface', 'screenshots if applicable, ')), separated: true },
  link('Bug report/feature request (Python scripting)', `${GITHUB}/scadnano-python-package/issues`, howToReport('the Python scripting library', '')),
  { ...link('Recent changes (web interface)', `${GITHUB}/scadnano2/commits/main`), separated: true },
  link('Release notes (Python scripting)', `${GITHUB}/scadnano-python-package/releases`),
  {
    label: 'Other versions', separated: true, title: 'Older versions of scadnano. They open the same .sc files, but each version saves designs and settings in the browser on its own.',
    items: [
      link('version 1', 'https://scadnano.org', 'The current main version of scadnano, located at https://scadnano.org.'),
      link('version 1 (dev)', 'https://scadnano.org/dev', 'Development version of version 1, located at https://scadnano.org/dev. It is updated more frequently than the main site, '
        + 'but may be less stable.'),
    ],
  },
  link('Licenses', 'licenses.md', 'The licenses of the libraries that scadnano uses.'),
  link('License of cadnano2', 'LICENSE-cadnano2.txt', 'Autostaple and autobreak follow the algorithms of cadnano2, by Shawn Douglas, Nick Conway, Jonathan deWerd and others.'),
  link('License of pyOrigamiBreak', 'LICENSE-pyOrigamiBreak.txt', 'When autobreak chooses nicks by binding, it uses the energy model of pyOrigamiBreak, by Tural Aksel, Erik Navarro, Nicholas Fong and Shawn Douglas.'),
  { label: 'About', run: about },
];

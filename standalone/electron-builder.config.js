// How the programs are packaged; see README.md. `npm run build` in the folder above has to run first.

import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const both = (...targets) => targets.map((target) => ({ target, arch: ['x64', 'arm64'] }));

export default {
  appId: 'org.scadnano.scadnano2',
  // not that of version 1, so that both can be installed
  productName: 'scadnano2',
  artifactName: '${productName}-${os}-${arch}.${ext}',
  extraMetadata: { version },
  files: ['main.js', 'icon.png', { from: '../dist', to: 'dist' }],
  icon: 'icon.png',
  // so that nobody can use the program to run other code
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
  },
  win: { target: both('portable') },
  // `true` unpacks each start into a folder of its own. Otherwise starting it again deletes the files of the one that runs. The
  // documentation says the opposite.
  portable: { buildUniversalInstaller: false, unpackDirName: true },
  linux: { target: both('AppImage', 'deb', 'rpm'), category: 'Science', maintainer: 'UC Davis Molecular Computing group' },
  mac: {
    target: [{ target: 'dmg', arch: 'universal' }], artifactName: '${productName}-${os}.${ext}', category: 'public.app-category.graphics-design',
    // no certificate, but Macs with Apple's processors start no program without any signature
    identity: '-', hardenedRuntime: false,
  },
  dmg: { writeUpdateInfo: false },
};

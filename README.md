# scadnano2

A rewrite of [scadnano](https://github.com/UC-Davis-molecular-computing/scadnano) in TypeScript with a WebGL main view.

A beta version is at https://scadnano.org/2/. The main version of scadnano is still the one at https://scadnano.org, whose [tutorial](https://github.com/UC-Davis-molecular-computing/scadnano/blob/main/tutorial/tutorial.md) also applies to this one. Both open the same `.sc` files. Please report problems [here](https://github.com/UC-Davis-molecular-computing/scadnano2/issues).

The [documentation](https://scadnano.readthedocs.io) explains how to use it.

There is also [a program for Windows, macOS and Linux](standalone/README.md) that works without a network.

[The plan](REWRITE_PLAN.md) says why it is built as it is, what was measured, and what is still to be done.

## Development

This needs Node 24 or newer, and Chrome for the browser tests.

```
npm install
npm test
npm run check
npm run dev
```

The browser tests also run in the engine of Safari, which is how the app is checked for Macs and iPads. Once:

```
npx playwright install webkit
```

and then, with `WEBKIT=1` set for the run:

```
WEBKIT=1 npx vitest run --project browser
```

In PowerShell that is `$env:WEBKIT=1` first, and `$env:WEBKIT=''` afterwards.

`npm run dev` serves the app at http://localhost:5173. Add `?example=` and the name of an example, such as `?example=6_helix_origami_rectangle`, to open it at once.

`npm run check` checks the types. [`test/compare`](test/compare/README.md) compares the port with the Dart version.

## Documentation

The pages for users are in [`docs`](docs/index.md). Read the Docs publishes them at https://scadnano.readthedocs.io after each push to `main`. The documentation of the Python package is a subproject there, at https://scadnano.readthedocs.io/projects/python/, built from its own repository. A change to the program should also change them. To build them into `docs/_build/html`:

```
pip install -r docs/requirements.txt
python -m sphinx -W --keep-going -b html docs docs/_build/html
```

`node docs/pictures.mjs` takes their pictures again from the running program; start it first with `npm run dev`.

## Deployment

A push to `main` that passes all tests is deployed to https://scadnano.org/2/ by [a GitHub action](.github/workflows/test-and-deploy.yml). It replaces the folder `2/` on the `gh-pages` branch of the [scadnano repository](https://github.com/UC-Davis-molecular-computing/scadnano), from which scadnano.org is served. The deploy action of that repository keeps the folder.

If both deploy within the same few seconds, either the deploy job there fails, and has to be run again, or the previous version of `2/` comes back, and the action here has to be run again.

The action needs a key that may write to the scadnano repository. It is a secret of the environment `scadnano.org` of this repository, which only `main` can use. To make a new key, delete the old deploy key in the scadnano repository, and run in PowerShell

```powershell
ssh-keygen -t ed25519 -N '""' -C "scadnano2 deploy" -f scadnano2-deploy
gh repo deploy-key add scadnano2-deploy.pub --repo UC-Davis-molecular-computing/scadnano --title "scadnano2 deploy" --allow-write
Get-Content -Raw scadnano2-deploy | gh secret set SCADNANO_DEPLOY_KEY --repo UC-Davis-molecular-computing/scadnano2 --env scadnano.org
```

(in bash, `-N ""` and `gh secret set ... < scadnano2-deploy`). When the last command has worked, delete both files.

The same action builds [the standalone programs](standalone/README.md), starts them without a network as a test, and puts them into the release [`beta`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/tag/beta), in place of those from before.

## Credits

Autostaple and autobreak follow the algorithms of [cadnano2](https://github.com/douglaslab/cadnano2), by Shawn Douglas, Nick Conway, Jonathan deWerd and others, which is available under the [MIT license](public/LICENSE-cadnano2.txt). Autobreak that is thermodynamically optimized uses the energy model of [pyOrigamiBreak](https://github.com/douglaslab/pyOrigamiBreak), by Tural Aksel, Erik Navarro, Nicholas Fong and Shawn Douglas ([paper](https://doi.org/10.1073/pnas.2406769121)), which is also available under the [MIT license](public/LICENSE-pyOrigamiBreak.txt).

scadnano2 itself is available under the [MIT license](LICENSE.txt).

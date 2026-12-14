---
name: release
description: Publica una versión de la extensión - sube la versión del manifest, arma el zip FUERA del repo versionado y crea el tag. Usar solo cuando el usuario pide un release.
disable-model-invocation: true
---
# Release de la extensión

1. `npm test` en verde. Si falla, no seguir.
2. Preguntar al usuario el número de versión (semver). Actualizar `discogs-match-extension/manifest.json` → `"version"`.
3. Armar el zip en `dist/discogs-match-extension-vX.Y.Z.zip` (carpeta `dist/` ignorada por git), excluyendo
   `*.zip`, `tailwind-input.css`, `tailwind.config.js`, `generate_icons.js`, `_metadata/`:
   ```powershell
   New-Item -ItemType Directory -Force dist | Out-Null
   $src = 'discogs-match-extension'; $tmp = Join-Path $env:TEMP "vsm-release"
   Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
   robocopy $src $tmp /E /XF *.zip tailwind-input.css tailwind.config.js generate_icons.js /XD _metadata | Out-Null
   Compress-Archive -Path "$tmp\*" -DestinationPath "dist\discogs-match-extension-vX.Y.Z.zip" -Force
   ```
4. Commit `chore(release): vX.Y.Z` y tag `vX.Y.Z` (pedir confirmación para ambos).
5. El push y la subida del zip a GitHub Releases los hace el usuario.

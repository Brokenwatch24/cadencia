# Crea accesos directos de Cadencia en el Escritorio y en el menú Inicio (Windows).
# Uso: npm run acceso-directo
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$electron = Join-Path $root 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path $electron)) {
  Write-Host 'Descargando Electron (solo la primera vez)...'
  node (Join-Path $root 'node_modules\electron\install.js')
}
if (-not (Test-Path $electron)) { throw 'No encuentro Electron. Ejecuta primero: npm install' }
$icon = Join-Path $root 'build\icon.ico'
$shell = New-Object -ComObject WScript.Shell
$places = @(
  [Environment]::GetFolderPath('Desktop'),
  (Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs')
)
foreach ($dir in $places) {
  $lnk = $shell.CreateShortcut((Join-Path $dir 'Cadencia.lnk'))
  $lnk.TargetPath = $electron
  $lnk.Arguments = '"' + $root + '"'
  $lnk.WorkingDirectory = $root
  $lnk.IconLocation = $icon
  $lnk.Description = 'Cadencia: editor de video con Claude'
  $lnk.Save()
  Write-Host "Acceso directo creado en $dir"
}

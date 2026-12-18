param(
    [Parameter(Mandatory = $true)][string]$BundleDirectory,
    [Parameter(Mandatory = $true)][string]$Version
)

$bundle = (Resolve-Path -LiteralPath $BundleDirectory).Path
$installers = @(Get-ChildItem -LiteralPath $bundle -Recurse -File | Where-Object { $_.Extension -eq '.msi' -or $_.Name -eq 'PyLake-Desktop-Setup.exe' })
if ($installers.Count -eq 0) { throw 'No Windows installers were produced' }

$records = @($installers | ForEach-Object {
    [ordered]@{
        version = $Version
        platform = 'windows'
        architecture = 'x64'
        installer_type = $_.Extension.TrimStart('.').ToLowerInvariant()
        file_name = $_.Name
        file_size = $_.Length
        sha256 = (Get-FileHash -Algorithm SHA256 -LiteralPath $_.FullName).Hash
        published_at = $null
        release_channel = 'development-preview'
        signature_status = 'unverified'
        release_notes = 'RELEASE_NOTES.md'
        download_url = $null
    }
})

$records | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $bundle 'release-manifest.json') -Encoding utf8
$records | ForEach-Object { "$($_.sha256)  $($_.file_name)" } | Set-Content -LiteralPath (Join-Path $bundle 'SHA256SUMS.txt') -Encoding utf8

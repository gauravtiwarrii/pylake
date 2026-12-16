# Run only after explicit approval, from an Administrator PowerShell window.
# Never deletes or moves a disk, container, image, or volume.
[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = 'High')]
param(
    [Parameter(Mandatory = $true)]
    [string]$BackupDirectory
)
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Administrator PowerShell is required. No disk changes were made.'
}
if (Get-Process -Name 'com.docker.backend', 'vmmemWSL' -ErrorAction SilentlyContinue) {
    throw 'Docker Desktop and all WSL distributions must be stopped first.'
}
$diskPath = (Resolve-Path -LiteralPath (Join-Path $env:LOCALAPPDATA 'Docker\wsl\disk\docker_data.vhdx')).Path
$backupPath = (Resolve-Path -LiteralPath $BackupDirectory).Path
$manifest = Get-Content -LiteralPath (Join-Path $backupPath 'manifest.json') -Raw | ConvertFrom-Json
if (-not $manifest.decompression_checksum_verified -or
    $manifest.source -ne $diskPath -or
    -not (Test-Path -LiteralPath (Join-Path $backupPath 'docker_data.vhdx.gz'))) {
    throw 'A verified full backup of this exact Docker disk is required.'
}
$diskBefore = Get-Item -LiteralPath $diskPath
if ($diskBefore.Length -ne $manifest.source_bytes -or
    (Get-FileHash -LiteralPath $diskPath -Algorithm SHA256).Hash -ne $manifest.sha256_uncompressed) {
    throw 'Docker disk differs from the verified backup. Make a fresh stopped-disk backup.'
}
if ($PSCmdlet.ShouldProcess($diskPath, 'Compact the detached Docker data disk using DiskPart')) {
    $commandFile = Join-Path $backupPath 'compact-diskpart.txt'
    @("select vdisk file=`"$diskPath`"", 'compact vdisk', 'exit') |
        Set-Content -LiteralPath $commandFile -Encoding Ascii
    $output = & diskpart.exe /s $commandFile 2>&1
    $output | Set-Content -LiteralPath (Join-Path $backupPath 'compact-diskpart.log')
    $output
    if ($LASTEXITCODE -ne 0) {
        throw 'DiskPart failed. Leave Docker stopped and inspect the saved log.'
    }
    [pscustomobject]@{
        Disk = $diskPath
        BytesBefore = $diskBefore.Length
        BytesAfter = (Get-Item -LiteralPath $diskPath).Length
        CFreeBytes = (Get-PSDrive C).Free
        DFreeBytes = (Get-PSDrive D).Free
    } | Format-List
    Write-Output 'Inspect the DiskPart result; unchanged size is not evidence of reclaimed space. Restart and verify Docker separately.'
}

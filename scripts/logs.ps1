<#
.SYNOPSIS
  Query IST JSON server logs from PowerShell by month, date, time, status, or level.

.EXAMPLE
  .\scripts\logs.ps1 -Date today
  .\scripts\logs.ps1 -Date 2026-12-04 -From 17:50 -To 18:10
  .\scripts\logs.ps1 -Month 2026-12 -Type error
  .\scripts\logs.ps1 -Env prod -Type access -Status 5xx -Tail 20
#>
param(
  [ValidateSet('dev', 'prod')]
  [string]$Env = 'dev',

  [ValidateSet('access', 'combined', 'error')]
  [string]$Type = 'access',

  [string]$Month,
  [string]$Date,
  [string]$Time,
  [string]$From,
  [string]$To,
  [string]$Status,
  [string]$Method,
  [string]$Level,
  [string]$Url,
  [string]$Search,
  [int]$Tail = 0,
  [switch]$Summary,
  [switch]$Raw
)

$cliArgs = @((Join-Path $PSScriptRoot 'queryLogs.js'), '--env', $Env, '--type', $Type)
if ($Month)  { $cliArgs += @('--month', $Month) }
if ($Date)   { $cliArgs += @('--date', $Date) }
if ($Time)   { $cliArgs += @('--time', $Time) }
if ($From)   { $cliArgs += @('--from', $From) }
if ($To)     { $cliArgs += @('--to', $To) }
if ($Status) { $cliArgs += @('--status', $Status) }
if ($Method) { $cliArgs += @('--method', $Method) }
if ($Level)  { $cliArgs += @('--level', $Level) }
if ($Url)    { $cliArgs += @('--url', $Url) }
if ($Search) { $cliArgs += @('--search', $Search) }
if ($Tail -gt 0) { $cliArgs += @('--tail', "$Tail") }
if ($Summary) { $cliArgs += '--summary' }
if ($Raw)     { $cliArgs += '--raw' }

& node @cliArgs

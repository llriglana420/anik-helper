param(
  [Parameter(Mandatory = $true)]
  [string]$FontPath
)

if (-not (Test-Path -LiteralPath $FontPath)) {
  exit 1
}

Add-Type -MemberDefinition @'
[DllImport("gdi32.dll", CharSet = CharSet.Auto)]
public static extern int AddFontResource(string lpFileName);
'@ -Name Win32Font -Namespace AnikHelper

[AnikHelper.Win32Font]::AddFontResource($FontPath) | Out-Null
exit 0

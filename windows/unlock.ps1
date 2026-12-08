# Asks for Windows Hello (PIN, fingerprint or face). Exit code 0 only if the person is verified.
# -Probe only asks whether Hello is available, to test this plumbing without a prompt.
param([switch]$Probe)
$ErrorActionPreference = 'Stop'
try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $null = [Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType = WindowsRuntime]
    $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    } | Select-Object -First 1
    function Wait-Result($operation, [type]$kind) {
        $task = $asTask.MakeGenericMethod($kind).Invoke($null, @($operation))
        $task.Wait()
        $task.Result
    }
    if ($Probe) {
        $found = Wait-Result ([Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability])
        Write-Output "Windows Hello: $found"
        exit 0
    }
    $answer = Wait-Result ([Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync('Remote Office')) ([Windows.Security.Credentials.UI.UserConsentVerificationResult])
    if ("$answer" -eq 'Verified') { exit 0 }
} catch {
    Write-Output "$_"
}
exit 1

# Integración de shell para PowerShell 7. Marca cada fase del comando:
#   133;A inicio del prompt · 133;B fin del prompt · 6973;<base64> texto del comando
#   133;C inicio de la salida · 133;D;<código> fin del comando
$global:__ocr = @{ Prompt = $function:prompt; Leer = $function:PSConsoleHostReadLine; Activo = $false; Error = $null }

function global:prompt {
    $bien = $?                       # debe ser la primera instrucción
    $codigoNativo = $global:LASTEXITCODE
    $marcas = ''
    if ($global:__ocr.Activo) {
        $global:__ocr.Activo = $false
        $ultimo = Get-History -Count 1
        # Un error nuevo de PowerShell indica que falló un cmdlet; LASTEXITCODE sería de un comando anterior.
        $errorNuevo = $global:Error.Count -gt 0 -and -not [object]::ReferenceEquals($global:Error[0], $global:__ocr.Error)
        $codigo = if ($ultimo.ExecutionStatus -eq 'Stopped') { 130 }
                  elseif ($bien) { 0 }
                  elseif (-not $errorNuevo -and $codigoNativo) { $codigoNativo }
                  else { 1 }
        $marcas = "`e]133;D;$codigo`a"
    }
    $texto = & $global:__ocr.Prompt
    $global:LASTEXITCODE = $codigoNativo
    "$marcas`e]133;A`a$texto`e]133;B`a"
}

function global:PSConsoleHostReadLine {
    $linea = & $global:__ocr.Leer
    if (-not [string]::IsNullOrWhiteSpace($linea)) {
        $global:__ocr.Activo = $true
        $global:__ocr.Error = if ($global:Error.Count) { $global:Error[0] } else { $null }
        $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($linea))
        [Console]::Write("`e]6973;$b64`a`e]133;C`a")
    }
    $linea
}

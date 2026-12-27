# Integración de shell para PowerShell 5.1 y 7. Emite OSC 6973;<secreto>;<marca>[;<valor>]
#   S admite preguntar la fila · R fila del cursor (respuesta)
#   P cwd en base64 · A inicio del prompt · B fin del prompt · E comando en base64 · C inicio de la salida · D código
$global:__ocr = @{
    Secreto = $env:OCR_SECRETO; Prompt = $function:prompt; Leer = $function:PSConsoleHostReadLine
    Activo = $false; Error = $null; Ultimo = -1
}
Remove-Item Env:OCR_SECRETO -ErrorAction SilentlyContinue

# El editor de ocrterminal envía Alt+Intro para añadir líneas sin ejecutar.
Set-PSReadLineKeyHandler -Chord 'Alt+Enter' -Function AddLine -ErrorAction SilentlyContinue

function global:__ocr_marca([string]$m) { "$([char]27)]6973;$($global:__ocr.Secreto);$m$([char]7)" }
function global:__ocr_b64([string]$t) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($t)) }

# Al cambiar de tamaño, la terminal y ConPTY pueden contar filas distintas y PowerShell escribiría encima de otra línea.
# ocrterminal pulsa esta combinación para preguntar en qué fila está el cursor y alinearse.
Set-PSReadLineKeyHandler -Chord 'Ctrl+Alt+Shift+F12' -ScriptBlock { [Console]::Write((__ocr_marca "R;$([Console]::CursorTop - [Console]::WindowTop)")) } -ErrorAction SilentlyContinue
if ($?) { [Console]::Write((__ocr_marca 'S')) }

function global:prompt {
    $bien = $?                       # debe ser la primera instrucción
    $codigoNativo = $global:LASTEXITCODE
    $marcas = ''
    if ($global:__ocr.Activo) {
        $global:__ocr.Activo = $false
        $ultimo = Get-History -Count 1
        # Un error nuevo indica que falló un cmdlet; LASTEXITCODE sería de un comando anterior.
        $errorNuevo = $global:Error.Count -gt 0 -and -not [object]::ReferenceEquals($global:Error[0], $global:__ocr.Error)
        $nuevo = $ultimo -and $ultimo.Id -ne $global:__ocr.Ultimo
        $codigo = if ($nuevo -and $ultimo.ExecutionStatus -eq 'Stopped') { 130 }
                  elseif ($bien) { 0 }
                  elseif (-not $errorNuevo -and $codigoNativo) { $codigoNativo }
                  else { 1 }
        if ($ultimo) { $global:__ocr.Ultimo = $ultimo.Id }
        $marcas = __ocr_marca "D;$codigo"
    }
    $marcas += __ocr_marca "P;$(__ocr_b64 $ExecutionContext.SessionState.Path.CurrentFileSystemLocation.ProviderPath)"
    $texto = & $global:__ocr.Prompt
    $global:LASTEXITCODE = $codigoNativo
    "$marcas$(__ocr_marca 'A')$texto$(__ocr_marca 'B')"
}

function global:PSConsoleHostReadLine {
    $linea = & $global:__ocr.Leer
    if (-not [string]::IsNullOrWhiteSpace($linea)) {
        $global:__ocr.Activo = $true
        $global:__ocr.Error = if ($global:Error.Count) { $global:Error[0] } else { $null }
        [Console]::Write("$(__ocr_marca "E;$(__ocr_b64 $linea)")$(__ocr_marca 'C')")
    }
    $linea
}

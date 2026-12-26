# Integración de shell para bash (Git Bash y WSL). Mismo protocolo que powershell.ps1.
__ocr_secreto="$OCR_SECRETO"; unset OCR_SECRETO
[ -r /etc/profile ] && . /etc/profile
if [ -r ~/.bash_profile ]; then . ~/.bash_profile; elif [ -r ~/.bashrc ]; then . ~/.bashrc; elif [ -r ~/.profile ]; then . ~/.profile; fi

# Sin procesos auxiliares: en Git Bash cada uno cuesta decenas de milisegundos.
__ocr_marca() { printf '\033]6973;%s;%s\007' "$__ocr_secreto" "$1"; }
__ocr_texto() { # escapa en __ocr_r lo que rompería la secuencia
    __ocr_r="${1//\\/\\x5c}"; __ocr_r="${__ocr_r//;/\\x3b}"; __ocr_r="${__ocr_r//$'\n'/\\x0a}"; __ocr_r="${__ocr_r//$'\r'/}"
    __ocr_r="${__ocr_r//$'\t'/\\x09}"; __ocr_r=":${__ocr_r//[[:cntrl:]]/}"
}
__ocr_historial() { # número y texto de la última entrada, en BASH_REMATCH
    local h; h=$(HISTTIMEFORMAT= builtin history 1)
    [[ $h =~ ^[[:space:]]*([0-9]+)[*[:space:]][[:space:]](.*)$ ]]
}
__ocr_antes() { # se ejecuta desde PS0, con el comando ya leído
    local c=$?
    # Si bash no lo guardó (HISTCONTROL), el número se repite y la terminal lee el comando de la pantalla.
    if __ocr_historial; then local n="${BASH_REMATCH[1]}"; __ocr_texto "${BASH_REMATCH[2]}"; __ocr_marca "E;$__ocr_r;$n"; fi
    __ocr_marca "C;$c" # si se pegaron varias órdenes no hay prompt entre ellas: el código cierra la anterior
}
__ocr_despues() {
    local c=$? r
    if [ -n "$__ocr_listo" ]; then __ocr_marca "D;$c"
    else __ocr_listo=1; __ocr_historial && __ocr_marca "N;${BASH_REMATCH[1]}"; fi
    if [ "$PWD" != "$__ocr_pwd" ]; then
        __ocr_pwd="$PWD"; r="$PWD"
        if [ -n "$MSYSTEM" ]; then
            if [[ $r =~ ^/([a-zA-Z])(/.*)?$ ]]; then r="${BASH_REMATCH[1]^^}:${BASH_REMATCH[2]:-/}"; else r=$(builtin pwd -W); fi
            r="${r//\//\\}"
        fi
        __ocr_texto "$r"; __ocr_cwd="$__ocr_r"
    fi
    __ocr_marca "P;$__ocr_cwd"
    case "$PS1" in *6973*) ;; *) PS1="\[\e]6973;$__ocr_secreto;A\a\]$PS1\[\e]6973;$__ocr_secreto;B\a\]" ;; esac
    return $c
}
PS0='$(__ocr_antes)'
PROMPT_COMMAND="__ocr_despues${PROMPT_COMMAND:+; $PROMPT_COMMAND}"

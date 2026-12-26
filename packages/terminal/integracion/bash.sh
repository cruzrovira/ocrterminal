# Integración de shell para bash (Git Bash y WSL). Mismo protocolo que powershell.ps1.
__ocr_secreto="$OCR_SECRETO"; unset OCR_SECRETO
[ -r /etc/profile ] && . /etc/profile
if [ -r ~/.bash_profile ]; then . ~/.bash_profile; elif [ -r ~/.bashrc ]; then . ~/.bashrc; elif [ -r ~/.profile ]; then . ~/.profile; fi

__ocr_marca() { printf '\033]6973;%s;%s\007' "$__ocr_secreto" "$1"; }
__ocr_b64() { printf '%s' "$1" | base64 | tr -d '\r\n'; }
__ocr_num() { local h; h=$(HISTTIMEFORMAT= builtin history 1); h="${h#"${h%%[! ]*}"}"; printf '%s' "${h%%[ *]*}"; }
__ocr_antes() { # se ejecuta desde PS0, con el comando ya leído
    local h; h=$(HISTTIMEFORMAT= builtin history 1)
    # Un comando que bash no guarda (HISTCONTROL) no debe mostrarse con el texto del anterior.
    if [ "$(__ocr_num)" = "$__ocr_ultimo" ] && [ "$h" = "$__ocr_texto" ]; then h=''; else h=$(printf '%s' "$h" | sed '1s/^ *[0-9]*[ *]*//'); fi
    __ocr_marca "E;$(__ocr_b64 "$h")"; __ocr_marca C
}
__ocr_ruta() { if command -v cygpath >/dev/null 2>&1; then cygpath -w "$PWD"; else printf '%s' "$PWD"; fi; }
__ocr_despues() {
    local c=$?
    [ -n "$__ocr_listo" ] && __ocr_marca "D;$c"
    __ocr_listo=1; __ocr_ultimo=$(__ocr_num); __ocr_texto=$(HISTTIMEFORMAT= builtin history 1)
    __ocr_marca "P;$(__ocr_b64 "$(__ocr_ruta)")"
    case "$PS1" in *6973*) ;; *) PS1="\[\e]6973;$__ocr_secreto;A\a\]$PS1\[\e]6973;$__ocr_secreto;B\a\]" ;; esac
    return $c
}
PS0='$(__ocr_antes)'
PROMPT_COMMAND="__ocr_despues${PROMPT_COMMAND:+; $PROMPT_COMMAND}"

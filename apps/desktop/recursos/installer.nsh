; Entrada que crean los avisos de Windows (CLSID_INSTALADA en src/main/acceso.ts).
!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\CLSID\{7D3E0C52-9A41-4B7E-8E0B-2F6C51A9D3B4}"
!macroend

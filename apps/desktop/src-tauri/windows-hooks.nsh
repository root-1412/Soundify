; Bundle the CrispASR/GGML runtime DLLs next to soundify-desktop.exe.
;
; They are staged into target\release by scripts\stage-windows-runtime.rs,
; which runs in beforeBundleCommand after Cargo has built the CrispASR tree.
; Install them in POSTINSTALL so the NSIS template has already stopped a
; running copy of Soundify (releasing DLL locks) before overwriting files.

!macro SoundifyRuntimeDlls
  SetOutPath "$INSTDIR"
  File /oname=crispasr.dll "${__FILEDIR__}\target\release\crispasr.dll"
  File /oname=ggml.dll "${__FILEDIR__}\target\release\ggml.dll"
  File /oname=ggml-base.dll "${__FILEDIR__}\target\release\ggml-base.dll"
  File /oname=ggml-cpu.dll "${__FILEDIR__}\target\release\ggml-cpu.dll"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !insertmacro SoundifyRuntimeDlls
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$INSTDIR\crispasr.dll"
  Delete "$INSTDIR\ggml.dll"
  Delete "$INSTDIR\ggml-base.dll"
  Delete "$INSTDIR\ggml-cpu.dll"
  RMDir "$INSTDIR"
!macroend

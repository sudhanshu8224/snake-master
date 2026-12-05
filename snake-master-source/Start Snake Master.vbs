Set shell = CreateObject("WScript.Shell")
Set fileSystem = CreateObject("Scripting.FileSystemObject")
projectFolder = fileSystem.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = projectFolder

result = shell.Run("cmd.exe /c node start-local.js", 0, True)
If result <> 0 Then
  MsgBox "Snake Master could not start. Run the setup file first, or check data\server.log.", vbExclamation, "Snake Master"
  WScript.Quit result
End If

shell.Run """http://127.0.0.1:8787/admin""", 1, False

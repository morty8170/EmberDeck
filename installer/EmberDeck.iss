; EmberDeck installer (Inno Setup 7). Engine behind the branded bootstrapper (src/EmberDeck.Setup) and usable on its own.
; Build through scripts/Build.ps1, which passes AppVersion from src/EmberDeck/EmberDeck.csproj (single version source).
;   /DTestBuild     separate AppId and name, for install/update/uninstall tests next to a real installation
;   /DSignTool=name sign Setup and Uninstaller with a sign tool configured for ISCC (see docs/RELEASE.md)
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#define PublishDir "..\artifacts\publish"
; PawnIO driver (CPU temperature): the setup front end downloads exactly this release and passes it as /PAWNIO=.
; Keep in step with PawnIoDriver.Sha256 in src/EmberDeck.Setup/Engine.cs (a test checks both are equal).
#define PawnIoSha256 "1f519a22e47187f70a1379a48ca604981c4fcf694f4e65b734aaa74a9fba3032"
#ifdef TestBuild
  #define AppIdGuid "{{3E1B2B57-6C1D-4E8A-9B51-2E7A0D7C9F11}"
  #define AppTitle "EmberDeck Test"
  #define OutputName "EmberDeck-Setup-" + AppVersion + "-test-engine"
  ; EmberDeck started again after an update: tests never ask Codex or Claude with this PC's accounts.
  #define RestartArgs "--no-agents"
#else
  #define AppIdGuid "{{80E97ACB-8BB5-4A3C-A064-AB146BDCC141}"
  #define AppTitle "EmberDeck"
  #define OutputName "EmberDeck-Setup-" + AppVersion + "-engine"
  #define RestartArgs ""
#endif
[Setup]
AppId={#AppIdGuid}
AppName={#AppTitle}
AppVersion={#AppVersion}
AppVerName={#AppTitle} {#AppVersion}
VersionInfoVersion={#AppVersion}
VersionInfoProductName={#AppTitle}
VersionInfoDescription={#AppTitle} Setup
AppPublisher=EmberDeck Contributors
; All users (Program Files, CPU sensor service, needs admin) or only the current user (no admin, no service).
#ifdef TestBuild
; Test builds never touch the real installation: per user only, no service, no autostart value; they close only their own copy.
PrivilegesRequired=lowest
#else
PrivilegesRequired=admin
PrivilegesRequiredOverridesAllowed=dialog commandline
#endif
DefaultDirName={autopf}\{#AppTitle}
UsePreviousAppDir=yes
UsePreviousPrivileges=yes
DisableDirPage=auto
DefaultGroupName={#AppTitle}
DisableProgramGroupPage=yes
; Real x64 Windows only: the app is built for win-x64, and on ARM64 (x64 emulation) the CPU temperature driver cannot
; load and WebView2/media/ETW are untested, so Setup stops there with Inno's message instead of a half-working install.
ArchitecturesAllowed=x64os
ArchitecturesInstallIn64BitMode=x64os
; Windows 10 2004 (19041) or newer: the WebView2/WinRT APIs EmberDeck uses.
MinVersion=10.0.19041
OutputDir=..\artifacts\installer
OutputBaseFilename={#OutputName}
Compression=lzma2/max
SolidCompression=yes
; EmberDeck look: dark, own colours and artwork, no bevels.
WizardStyle=modern dark hidebevels includetitlebar
; English or German: the branded front passes /LANG=; run on its own, Setup follows the Windows display language.
ShowLanguageDialog=auto
WizardBackColor=#141116
WizardImageFile=assets\wizard-240.png,assets\wizard-480.png
WizardSmallImageFile=assets\small-58.png,assets\small-116.png
WizardImageBackColor=#141116
UninstallDisplayIcon={app}\EmberDeck.exe
UninstallDisplayName={#AppTitle}
SetupIconFile=..\src\EmberDeck\Assets\EmberDeck.ico
CloseApplications=yes
RestartApplications=no
LicenseFile=..\LICENSE
SetupLogging=yes
; Only one installer of this AppId at a time (also across sessions); a second one reports that Setup is already running.
SetupMutex=EmberDeckSetup_{#AppIdGuid},Global\EmberDeckSetup_{#AppIdGuid}
#ifdef SignTool
SignTool={#SignTool}
SignedUninstaller=yes
#endif
[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "german"; MessagesFile: "compiler:Languages\German.isl"
[Messages]
; The uninstaller's final message also names the two changes that stay on purpose and how to undo them.
english.UninstalledAll=%1 was removed from your computer, together with the pairing data for phones and tablets and their firewall rule, if there was one (without admin rights, Windows asked for it once; a declined confirmation keeps the rule, as said before).%n%nStays on purpose: the PawnIO driver for the CPU temperature, if it was installed (other hardware tools use it too; remove it under Settings > Apps if you no longer need it). If you unlocked FPS for your account, it also stays in the Windows group "Performance Log Users": remove it under Computer Management > Local Users and Groups, or in PowerShell as administrator with Remove-LocalGroupMember -SID S-1-5-32-559 -Member <your account>.%n%nScreenshots and clips stay where they are, in Pictures\EmberDeck and Videos\EmberDeck or in the folders you chose.
german.UninstalledAll=%1 wurde von diesem Computer entfernt, ebenso die Kopplungsdaten für Handys und Tablets und ihre Firewall-Regel, falls es eine gab (ohne Adminrechte hat Windows einmal danach gefragt; eine abgelehnte Bestätigung lässt die Regel bestehen, wie zuvor gemeldet).%n%nBewusst erhalten bleibt der PawnIO-Treiber für die CPU-Temperatur, falls er installiert wurde (auch andere Hardware-Programme nutzen ihn; bei Bedarf unter Einstellungen > Apps entfernen). Wenn du FPS für dein Konto freigeschaltet hast, bleibt es außerdem in der Windows-Gruppe "Leistungsprotokollbenutzer": in der Computerverwaltung > Lokale Benutzer und Gruppen entfernen oder in PowerShell als Administrator mit Remove-LocalGroupMember -SID S-1-5-32-559 -Member <dein Konto>.%n%nScreenshots und Clips bleiben, wo sie sind: in Bilder\EmberDeck und Videos\EmberDeck oder in den Ordnern, die du gewählt hast.
[CustomMessages]
; LangCode goes to EmberDeck's first start (--language), so its own setup opens in the same language.
english.LangCode=en
german.LangCode=de
english.DesktopIcon=Create a desktop shortcut
german.DesktopIcon=Desktop-Verknüpfung erstellen
english.Autostart=Start with Windows (with a second screen, only when that screen is connected)
german.Autostart=Mit Windows starten (mit zweitem Bildschirm nur, wenn dieser angeschlossen ist)
english.RemoteTask=Allow phones and tablets on the home network to show EmberDeck (Windows Firewall rule, private network only)
german.RemoteTask=Handys und Tablets im Heimnetz dürfen EmberDeck anzeigen (Windows-Firewall-Regel, nur privates Netzwerk)
english.RemoteRuleFailed=The Windows Firewall rule for phones and tablets could not be created. EmberDeck asks again in its setup.
german.RemoteRuleFailed=Die Windows-Firewall-Regel für Handys und Tablets konnte nicht angelegt werden. EmberDeck fragt in seiner Einrichtung erneut.
english.RemoteRuleKept=The Windows Firewall rule "EmberDeck Remote Display" stays, because Windows did not allow removing it. It only lets devices on your private local network reach a program that is gone. To remove it: Windows Defender Firewall > Advanced settings > Inbound Rules.
german.RemoteRuleKept=Die Windows-Firewall-Regel "EmberDeck Remote Display" bleibt bestehen, weil Windows das Entfernen nicht erlaubt hat. Sie lässt nur Geräte aus deinem privaten Heimnetz zu einem Programm, das nicht mehr da ist. Entfernen: Windows Defender Firewall > Erweiterte Einstellungen > Eingehende Regeln.
english.VpnRuleKept=The Windows Firewall rule "EmberDeck Remote Access (VPN)" stays, because Windows did not allow removing it. It only lets devices of your private VPN reach a program that is gone. To remove it: Windows Defender Firewall > Advanced settings > Inbound Rules.
german.VpnRuleKept=Die Windows-Firewall-Regel "EmberDeck Remote Access (VPN)" bleibt bestehen, weil Windows das Entfernen nicht erlaubt hat. Sie lässt nur Geräte aus deinem privaten VPN zu einem Programm, das nicht mehr da ist. Entfernen: Windows Defender Firewall > Erweiterte Einstellungen > Eingehende Regeln.
english.StartTest=Start EmberDeck Test
german.StartTest=EmberDeck Test starten
english.StartApp=Start and set up EmberDeck
german.StartApp=EmberDeck starten und einrichten
english.ServiceNameTaken=The service name EmberDeckCpuSensor is used by a different program path.
german.ServiceNameTaken=Der Dienstname EmberDeckCpuSensor wird von einem anderen Programmpfad verwendet.
english.ServiceControlStart=Windows service control could not be started.
german.ServiceControlStart=Windows-Dienstverwaltung konnte nicht gestartet werden.
english.ServiceControlError=Windows service control (%1): error %2.
german.ServiceControlError=Windows-Dienstverwaltung (%1): Fehler %2.
english.ServiceManagerUnreachable=Windows service control is not reachable.
german.ServiceManagerUnreachable=Windows-Dienstverwaltung ist nicht erreichbar.
english.ServiceUnreachable=The CPU sensor service is not reachable.
german.ServiceUnreachable=CPU-Sensordienst ist nicht erreichbar.
english.ServiceStatusUnreadable=The service status cannot be read.
german.ServiceStatusUnreadable=Dienststatus ist nicht lesbar.
english.ServiceStopped=The CPU sensor service ended while starting (Windows error %1).
german.ServiceStopped=CPU-Sensordienst beim Start beendet (Windows-Fehler %1).
english.ServiceTimeout=Timeout while the CPU sensor service changed its state.
german.ServiceTimeout=Zeitüberschreitung beim Statuswechsel des CPU-Sensordienstes.
english.ServiceNotStopped=The CPU sensor service could not be stopped (%1).
german.ServiceNotStopped=CPU-Sensordienst konnte nicht beendet werden (%1).
english.ServiceNotStarted=The sensor service could not be started (%1).
german.ServiceNotStarted=Sensordienst konnte nicht gestartet werden (%1).
english.ServiceDescription=Reads the local CPU package temperature for EmberDeck.
german.ServiceDescription=Liest die lokale CPU-Package-Temperatur für EmberDeck.
english.AppNotClosed=EmberDeck could not be closed. Please close it and start Setup again.
german.AppNotClosed=EmberDeck konnte nicht beendet werden. Bitte schließen und Setup erneut starten.
english.AppNotClosedUninstall=EmberDeck could not be closed. Please close it and start the uninstallation again.
german.AppNotClosedUninstall=EmberDeck konnte nicht beendet werden. Bitte schließen und die Deinstallation erneut starten.
english.ProgramFilesOnly=For all users, EmberDeck can only be installed under "Program Files". In other folders every account could change the program files. Please uninstall an existing installation elsewhere under Settings > Apps > Installed apps (your settings stay) and install again.
german.ProgramFilesOnly=Für alle Benutzer kann EmberDeck nur unter "Programme" installiert werden. In anderen Ordnern könnten alle Konten die Programmdateien verändern. Eine vorhandene Installation an anderer Stelle bitte unter Einstellungen > Apps > Installierte Apps deinstallieren (Einstellungen bleiben erhalten) und neu installieren.
english.DeleteUserData=Also delete your settings, dashboards and saved credentials from this PC?%n%nWithout deleting, you can simply install EmberDeck again later and everything is still there.
german.DeleteUserData=Auch deine Einstellungen, Dashboards und gespeicherten Zugangsdaten von diesem PC löschen?%n%nOhne Löschen kannst du EmberDeck später einfach wieder installieren und alles ist noch da.
english.WebView2Missing=EmberDeck needs the Microsoft Edge WebView2 Runtime. Current Windows PCs usually have it. If EmberDeck does not start: https://developer.microsoft.com/microsoft-edge/webview2/
german.WebView2Missing=EmberDeck benötigt die Microsoft Edge WebView2 Runtime. Auf aktuellen Windows-PCs ist sie normalerweise vorhanden. Falls EmberDeck nicht startet: https://developer.microsoft.com/microsoft-edge/webview2/
[Tasks]
Name: "desktopicon"; Description: "{cm:DesktopIcon}"
#ifndef TestBuild
Name: "autostart"; Description: "{cm:Autostart}"; Flags: unchecked
; For IT: /TASKS="remote" does what the front end does with /REMOTE=1 (all users only: the rule needs admin rights).
Name: "remote"; Description: "{cm:RemoteTask}"; Flags: unchecked; Check: IsAdminInstallMode
#endif
[Files]
; AfterInstall: the branded front end can cancel a new installation while files are copied (rolled back).
Source: "{#PublishDir}\*"; Excludes: "\android\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs; AfterInstall: CheckCancel
#ifndef NoAndroidApp
; The Android app (scripts/android/Build-Apk.ps1 -Release, signed with the release key): EmberDeck puts it on a phone
; over the USB cable, only with the SHA-256 built into the program. Named on its own, so a release without it stops here.
; scripts/Build.ps1 passes /DNoAndroidApp only for CI cross-checks without the key (never published).
Source: "{#PublishDir}\android\EmberDeck.apk"; DestDir: "{app}\android"; Flags: ignoreversion; AfterInstall: CheckCancel
#endif
; The CPU sensor service runs as LocalSystem, so its program files must stay in the protected Program Files folder.
Source: "..\artifacts\cpu-publish\*"; DestDir: "{commonpf64}\EmberDeck\Sensor"; Flags: ignoreversion recursesubdirs createallsubdirs; Check: IsAdminInstallMode
Source: "..\LICENSE"; DestDir: "{app}"
Source: "..\THIRD_PARTY_NOTICES.md"; DestDir: "{app}"
#ifdef TestBuild
; The test variant is always a portable copy: its data stays in {app}\data, whichever way it is started.
Source: "assets\test-portable.txt"; DestDir: "{app}"; DestName: "EmberDeck.portable"
[UninstallDelete]
Type: filesandordirs; Name: "{app}\data"
#endif
[InstallDelete]
; Up to 0.13 the Start menu entry sat in its own folder; it now sits directly in Programs.
Type: files; Name: "{group}\{#AppTitle}.lnk"
Type: dirifempty; Name: "{group}"
[Icons]
Name: "{autoprograms}\{#AppTitle}"; Filename: "{app}\EmberDeck.exe"
Name: "{autodesktop}\{#AppTitle}"; Filename: "{app}\EmberDeck.exe"; Tasks: desktopicon
#ifndef TestBuild
[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "EmberDeck"; ValueData: """{app}\EmberDeck.exe"" --autostart"; Tasks: autostart; Flags: uninsdeletevalue
#endif
[Run]
#ifdef TestBuild
Filename: "{app}\EmberDeck.exe"; Parameters: "--first-run ""--data-dir={tmp}\..\EmberDeckTestData"" --language={cm:LangCode}"; Description: "{cm:StartTest}"; Flags: nowait postinstall skipifsilent runasoriginaluser; Check: OfferStart
#else
Filename: "{app}\EmberDeck.exe"; Parameters: "--first-run --language={cm:LangCode}"; Description: "{cm:StartApp}"; Flags: nowait postinstall skipifsilent runasoriginaluser; Check: OfferStart
#endif
[Code]
const
  CpuService = 'EmberDeckCpuSensor';
  ServiceKey = 'SYSTEM\CurrentControlSet\Services\EmberDeckCpuSensor';
  RunKey = 'Software\Microsoft\Windows\CurrentVersion\Run';
  { Where Setup records that it could not start the sensor service (HKLM, 64-bit view; read by the app as
    CpuSensorAccess.SetupStartError). Own key: the service's key SOFTWARE\EmberDeck.CpuSensor is volatile. }
  SetupStatusKey = 'SOFTWARE\EmberDeck.CpuSensorSetup';
  StartErrorName = 'StartError';

type
  TServiceStatus = record
    ServiceType, State, Accepted, Win32Exit, ServiceExit, Checkpoint, WaitHint: Cardinal;
  end;
  TPidList = array of Integer;

function GetCurrentProcessId(): DWORD;
  external 'GetCurrentProcessId@kernel32.dll stdcall';
function ProcessIdToSessionId(ProcessId: DWORD; var SessionId: DWORD): BOOL;
  external 'ProcessIdToSessionId@kernel32.dll stdcall';
function EnumWindows(Callback, Param: NativeInt): BOOL;
  external 'EnumWindows@user32.dll stdcall';
function GetWindowText(Wnd: HWND; Text: String; Size: Integer): Integer;
  external 'GetWindowTextW@user32.dll stdcall';
function GetWindowThreadProcessId(Wnd: HWND; var ProcessId: DWORD): DWORD;
  external 'GetWindowThreadProcessId@user32.dll stdcall';

function OpenSCManager(machine, database: Integer; access: Cardinal): THandle;
  external 'OpenSCManagerW@advapi32.dll stdcall';
function OpenService(manager: THandle; name: String; access: Cardinal): THandle;
  external 'OpenServiceW@advapi32.dll stdcall';
function QueryServiceStatus(service: THandle; var status: TServiceStatus): Boolean;
  external 'QueryServiceStatus@advapi32.dll stdcall';
function CloseServiceHandle(handle: THandle): Boolean;
  external 'CloseServiceHandle@advapi32.dll stdcall';

const
  WM_CLOSE = $10;
  GWL_EXSTYLE = -20; WS_EX_TRANSPARENT = $20; WS_EX_TOOLWINDOW = $80; WS_EX_APPWINDOW = $40000;
  WS_EX_LAYERED = $80000; WS_EX_NOACTIVATE = $8000000; LWA_ALPHA = 2;

function GetWindowLong(Wnd: HWND; Index: Integer): Longint;
  external 'GetWindowLongW@user32.dll stdcall';
function SetWindowLong(Wnd: HWND; Index: Integer; NewLong: Longint): Longint;
  external 'SetWindowLongW@user32.dll stdcall';
function SetLayeredWindowAttributes(Wnd: HWND; Key: DWORD; Alpha: Byte; Flags: DWORD): BOOL;
  external 'SetLayeredWindowAttributes@user32.dll stdcall';

var
  AppWasRunning: Boolean;
  { For AskWindow: the process asked to close, and whether a window of it got the message. }
  AskedPid: DWORD;
  AskedWindow: Boolean;
  LastProgress: Integer;
  CancelRequested: Boolean;
  { StopReader stopped a running sensor service in this run; cleared once it runs again. DeinitializeSetup starts it
    again when Setup ends any other way (an error, a cancel, a closed window). }
  ReaderStopped: Boolean;
  { Windows' exit code of the service when it ended while starting (WaitForState), for the record below. }
  ReaderExit: Cardinal;

{ The branded bootstrapper passes /PROGRESSFILE=<path> and reads progress and stages from it. }
procedure Report(const Line: String);
var Path: String;
begin
  Path := ExpandConstant('{param:PROGRESSFILE|}');
  if Path <> '' then SaveStringToFile(Path, Line + #13#10, True);
end;

{ Cancelling from the branded front end. It runs this engine with /SILENT /HIDDENUI=1: Inno's own progress window
  exists (only then does Inno honour a cancel and roll back what it copied) but is fully transparent, click-through
  and without a taskbar button. With /VERYSILENT Inno ignores a cancel. The front end asks by creating /CANCELFILE. }
procedure InitializeWizard();
begin
  if ExpandConstant('{param:HIDDENUI|0}') <> '1' then Exit;
  SetWindowLong(WizardForm.Handle, GWL_EXSTYLE, (GetWindowLong(WizardForm.Handle, GWL_EXSTYLE)
    or WS_EX_TOOLWINDOW or WS_EX_LAYERED or WS_EX_TRANSPARENT or WS_EX_NOACTIVATE) and not WS_EX_APPWINDOW);
  SetLayeredWindowAttributes(WizardForm.Handle, 0, 0, LWA_ALPHA);
end;

function CancelWanted(): Boolean;
var Path: String;
begin
  Path := ExpandConstant('{param:CANCELFILE|}');
  Result := (Path <> '') and FileExists(Path);
end;

procedure CancelButtonClick(CurPageID: Integer; var Cancel, Confirm: Boolean);
begin
  { A cancel the front end asked for needs no second question. }
  if CancelRequested then begin Cancel := True; Confirm := False; end;
end;

{ After every program file: a new installation (/ALLOWCANCEL=1) stops here when the front end asks; Inno then removes
  everything it copied (exit code 5). An update is never cancelled while copying: Inno would not restore the files it
  had already replaced. }
procedure CheckCancel();
begin
  if CancelRequested or (ExpandConstant('{param:ALLOWCANCEL|0}') <> '1') or not CancelWanted() then Exit;
  CancelRequested := True;
  Log('Cancelled by the user while copying; rolling back.');
  Report('cancelled');
  WizardForm.Close;
end;

procedure CurInstallProgressChanged(CurProgress, MaxProgress: Integer);
var Percent: Integer;
begin
  if MaxProgress <= 0 then Exit;
  Percent := CurProgress * 100 div MaxProgress;
  if Percent <> LastProgress then begin
    LastProgress := Percent;
    Report('progress ' + IntToStr(Percent));
  end;
end;

function ExpectedImage(): String;
begin
  Result := '"' + ExpandConstant('{commonpf64}\EmberDeck\Sensor\EmberDeck.CpuSensor.exe') + '"';
end;

procedure CheckExistingService();
var Image: String;
begin
  if RegKeyExists(HKLM, ServiceKey) then
    if not RegQueryStringValue(HKLM, ServiceKey, 'ImagePath', Image) or
        (CompareText(Image, ExpectedImage()) <> 0) then
      RaiseException(CustomMessage('ServiceNameTaken'));
end;

function ServiceControl(const Arguments: String): Integer;
begin
  if not Exec(ExpandConstant('{sys}\sc.exe'), Arguments, ExpandConstant('{sys}'), SW_HIDE,
      ewWaitUntilTerminated, Result) then
    RaiseException(CustomMessage('ServiceControlStart'));
end;

procedure RequireControl(const Arguments: String);
var Code: Integer;
begin
  Code := ServiceControl(Arguments);
  if Code <> 0 then RaiseException(FmtMessage(CustomMessage('ServiceControlError'), [Arguments, IntToStr(Code)]));
end;

procedure WaitForState(Wanted: Cardinal);
var Manager, Service: THandle; Status: TServiceStatus; Attempt: Integer;
begin
  Manager := OpenSCManager(0, 0, 1);
  if Manager = 0 then RaiseException(CustomMessage('ServiceManagerUnreachable'));
  try
    Service := OpenService(Manager, CpuService, 4);
    if Service = 0 then RaiseException(CustomMessage('ServiceUnreachable'));
    try
      for Attempt := 1 to 150 do begin
        if not QueryServiceStatus(Service, Status) then RaiseException(CustomMessage('ServiceStatusUnreadable'));
        if Status.State = Wanted then Exit;
        if (Wanted = 4) and (Status.State = 1) then begin
          ReaderExit := Status.Win32Exit;
          RaiseException(FmtMessage(CustomMessage('ServiceStopped'), [IntToStr(Status.Win32Exit)]));
        end;
        Sleep(100);
      end;
      { ERROR_SERVICE_REQUEST_TIMEOUT for the record. }
      ReaderExit := 1053;
      RaiseException(CustomMessage('ServiceTimeout'));
    finally
      CloseServiceHandle(Service);
    end;
  finally
    CloseServiceHandle(Manager);
  end;
end;

{ True while the sensor service runs (or is starting); False when it is stopped or cannot be asked. }
function ReaderRunning(): Boolean;
var Manager, Service: THandle; Status: TServiceStatus;
begin
  Result := False;
  Manager := OpenSCManager(0, 0, 1);
  if Manager = 0 then Exit;
  try
    Service := OpenService(Manager, CpuService, 4);
    if Service = 0 then Exit;
    try
      { SERVICE_START_PENDING 2, SERVICE_RUNNING 4 }
      Result := QueryServiceStatus(Service, Status) and ((Status.State = 2) or (Status.State = 4));
    finally
      CloseServiceHandle(Service);
    end;
  finally
    CloseServiceHandle(Manager);
  end;
end;

procedure StopReader();
var Code: Integer;
begin
  if not IsAdminInstallMode then Exit;
  CheckExistingService();
  if not RegKeyExists(HKLM, ServiceKey) then Exit;
  Code := ServiceControl('stop ' + CpuService);
  if (Code <> 0) and (Code <> 1062) then
    RaiseException(FmtMessage(CustomMessage('ServiceNotStopped'), [IntToStr(Code)]));
  { 0: it ran and is stopping now (1062: it was not running). Set before waiting, so an abort from here on starts it again. }
  if Code = 0 then ReaderStopped := True;
  WaitForState(1);
end;

{ The service could not be started: the Windows error and the time, nothing else (no names, no paths). The app shows it
  in the diagnostic report and offers "Dienst starten". }
procedure RecordStartFailure(Code: Integer);
begin
  if not RegWriteStringValue(HKLM64, SetupStatusKey, StartErrorName,
      IntToStr(Code) + ' ' + GetDateTimeString('yyyy/mm/dd hh:nn:ss', '-', ':')) then
    Log('Sensor service: start failure not recorded.');
end;

{ Starts the sensor service and waits until it runs. Up to three attempts two seconds apart: a service that ends at
  once (right after a driver installation, a slow start after an update) often runs on the next try. Success clears an
  older record; a failure is recorded (RecordStartFailure). Returns '' or the last error. Never raises. }
function StartReader(): String;
var Attempt, Code: Integer;
begin
  Result := '';
  Code := -1;
  for Attempt := 1 to 3 do begin
    if Attempt > 1 then Sleep(2000);
    ReaderExit := 0;
    try
      Code := ServiceControl('start ' + CpuService);
      if (Code <> 0) and (Code <> 1056) then
        RaiseException(FmtMessage(CustomMessage('ServiceNotStarted'), [IntToStr(Code)]));
      WaitForState(4);
      Result := '';
      ReaderStopped := False;
      RegDeleteValue(HKLM64, SetupStatusKey, StartErrorName);
      Exit;
    except
      Result := GetExceptionMessage;
      if ReaderExit <> 0 then Code := ReaderExit;
      Log(Format('Sensor service start, attempt %d: %s', [Attempt, Result]));
    end;
  end;
  RecordStartFailure(Code);
end;

{ The "EmberDeck starten" checkbox is only offered when Setup does not restart it itself. }
function OfferStart(): Boolean;
begin
  Result := not AppWasRunning;
end;

{ Running instances of THIS installation only: EmberDeck.exe processes whose program file is EmberDeck.exe in the
  installation folder (development copies and installations elsewhere, e.g. another account's "just for me" copy, are left alone).
  OwnSession: one of them runs in the Windows session of the person who started Setup/Uninstall. The test variant has a
  folder of its own ("EmberDeck Test") and so only ever closes its own copy. }
function AppInstances(var Pids: TPidList; var OwnSession: Boolean): Boolean;
var Locator, Service, Items, Item: Variant; I, Count: Integer; Target: String; MySession, Session: DWORD;
begin
  SetArrayLength(Pids, 0); OwnSession := False; Result := False;
  Target := Lowercase(ExpandConstant('{app}\EmberDeck.exe'));
  MySession := 0;
  ProcessIdToSessionId(GetCurrentProcessId(), MySession);
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\CIMV2');
    Items := Service.ExecQuery('SELECT ProcessId, ExecutablePath, SessionId FROM Win32_Process WHERE Name = ''EmberDeck.exe''');
    Count := Items.Count;
    for I := 0 to Count - 1 do begin
      Item := Items.ItemIndex(I);
      { Without rights to read another account's process, its path stays empty: not ours to close. }
      if VarIsNull(Item.ExecutablePath) or VarIsEmpty(Item.ExecutablePath) then Continue;
      if Lowercase(String(Item.ExecutablePath)) <> Target then Continue;
      SetArrayLength(Pids, GetArrayLength(Pids) + 1);
      Pids[GetArrayLength(Pids) - 1] := Item.ProcessId;
      Session := Item.SessionId;
      if Session = MySession then OwnSession := True;
    end;
    Result := True;
  except
    { Then Inno's own check for files in use (CloseApplications) still applies. }
    Log('Process query (WMI) failed: ' + GetExceptionMessage);
  end;
end;

function AppRunning(): Boolean;
var Pids: TPidList; Own: Boolean;
begin
  AppInstances(Pids, Own);
  Result := GetArrayLength(Pids) > 0;
end;

{ One window of Windows' list (AskToClose): asked to close when it belongs to the process AskedPid and has EmberDeck's
  title. The process owns other, invisible windows too; they are left alone. }
function AskWindow(Wnd: HWND; Param: NativeInt): BOOL;
var Owner: DWORD; Title: String;
begin
  Result := True;
  Owner := 0;
  GetWindowThreadProcessId(Wnd, Owner);
  if Owner <> AskedPid then Exit;
  SetLength(Title, 64);
  SetLength(Title, GetWindowText(Wnd, Title, 64));
  if (Title = 'EmberDeck') and PostMessage(Wnd, WM_CLOSE, 0, 0) then AskedWindow := True;
end;

{ Asks one running EmberDeck to close, through its own window: it saves what was typed a moment ago, says goodbye to its
  phones and tablets and exits, within about two seconds. The window has the same title in every version and language,
  also while it is hidden. Found through Windows' list of windows and not with FindWindow: that also returns the
  stand-ins Explorer keeps under the same title, hundreds of them on some PCs. False without such a window: still
  starting, or in another Windows session. }
function AskToClose(Pid: DWORD): Boolean;
begin
  AskedPid := Pid;
  AskedWindow := False;
  EnumWindows(CreateCallback(@AskWindow), 0);
  Result := AskedWindow;
end;

{ Polite first: the window above, else taskkill per process ID. taskkill without /F alone is not enough: it reaches only
  a window with a taskbar button, which EmberDeck does not have by default, and reports success all the same. With /F
  forced. }
procedure StopInstances(Force: Boolean);
var Pids: TPidList; Own: Boolean; I, Code: Integer; Arguments: String;
begin
  AppInstances(Pids, Own);
  for I := 0 to GetArrayLength(Pids) - 1 do begin
    if not Force and AskToClose(Pids[I]) then Continue;
    Arguments := '/PID ' + IntToStr(Pids[I]);
    if Force then Arguments := '/F ' + Arguments;
    Exec(ExpandConstant('{sys}\taskkill.exe'), Arguments, '', SW_HIDE, ewWaitUntilTerminated, Code);
  end;
end;

{ Closes the running EmberDeck of this installation (in every session: their files are in use too). Polite first;
  forced only if it does not exit within 15 s. AppWasRunning (start again afterwards) only when the copy of the person
  running Setup was among them. False when it could not be closed. }
function CloseApp(): Boolean;
var Pids: TPidList; Own: Boolean; Attempt: Integer;
begin
  Result := True;
  AppInstances(Pids, Own);
  if GetArrayLength(Pids) = 0 then Exit;
  AppWasRunning := Own;
  Report('stage closing');
  StopInstances(False);
  for Attempt := 1 to 30 do begin
    if not AppRunning() then Exit;
    Sleep(500);
  end;
  Log('EmberDeck did not close in time and is ended by force.');
  StopInstances(True);
  for Attempt := 1 to 20 do begin
    if not AppRunning() then Exit;
    Sleep(250);
  end;
  Result := False;
end;

procedure CloseRunningApp();
begin
  AppWasRunning := False;
  if not CloseApp() then RaiseException(CustomMessage('AppNotClosed'));
end;

{ Cancelled after EmberDeck and the sensor service were stopped, before any file was replaced: start both again, so
  the cancel leaves the PC as it was (also for the branded front end, which only starts EmberDeck after success). }
procedure RestoreAfterCancel();
var Code: Integer;
begin
  if IsAdminInstallMode and RegKeyExists(HKLM, ServiceKey) and (StartReader() <> '') then
    Log('Sensor service not restarted after cancel.');
  if AppWasRunning then
    ExecAsOriginalUser(ExpandConstant('{app}\EmberDeck.exe'), '{#RestartArgs}', ExpandConstant('{app}'), SW_SHOWNORMAL, ewNoWait, Code);
  AppWasRunning := False;
end;

{ Called before Setup checks for files in use: EmberDeck is closed here, so the
  Restart Manager no longer has to (and cannot abort a silent update). }
{ True when Folder lies below Root (not Root itself). Both are expanded first, so ".." cannot leave Root. }
function InsideFolder(const Folder, Root: String): Boolean;
var F, R: String;
begin
  F := Lowercase(AddBackslash(ExpandFileName(Folder)));
  R := Lowercase(AddBackslash(ExpandFileName(Root)));
  Result := (Length(R) > 3) and (Length(F) > Length(R)) and (Pos(R, F) = 1);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  LastProgress := -1;
  { For all users only below Program Files: elsewhere every account inherits write access and could replace
    program files that the uninstaller later runs with admin rights (same rule as the setup front end). }
  if IsAdminInstallMode and not InsideFolder(ExpandConstant('{app}'), ExpandConstant('{commonpf64}'))
     and not InsideFolder(ExpandConstant('{app}'), ExpandConstant('{commonpf32}')) then begin
    Result := CustomMessage('ProgramFilesOnly');
    Report('error ' + Result);
    Exit;
  end;
  { Cancelled before anything changed (during the Windows confirmation or while preparing). }
  if CancelWanted() then begin
    Result := SetupMessage(msgSetupAborted);
    Report('cancelled');
    Exit;
  end;
  try
    CloseRunningApp();
    StopReader();
    { The front end offers Cancel while EmberDeck is being closed ("closing"): honour it here, before any file is
      replaced, and start again what was stopped. }
    if CancelWanted() then begin
      RestoreAfterCancel();
      Result := SetupMessage(msgSetupAborted);
      Report('cancelled');
      Exit;
    end;
    Report('stage copying');
  except
    Result := GetExceptionMessage;
    Report('error ' + Result);
  end;
end;

{ PawnIO, the signed driver the CPU sensor service reads the temperature through. Runs the installer the setup front
  end downloaded and keeps locked, only if its SHA-256 is exactly the pinned one (checked here again, elevated). A
  failure only means no CPU temperature; the installation goes on. Windows keeps PawnIO when EmberDeck is removed
  (other hardware tools share it). }
procedure InstallPawnIo();
var Source, Path, Hash: String; Code: Integer;
begin
  Source := ExpandConstant('{param:PAWNIO|}');
  if (Source = '') or not IsAdminInstallMode then Exit;
  { Run from Setup's own temporary folder, which Inno creates elevated so that the signed-in user cannot write to it:
    no DLL planted next to the downloaded file in the user's temp folder can be loaded, and the hash below is taken of
    exactly the copy that runs. }
  Path := ExpandConstant('{tmp}\PawnIO_setup.exe');
  if not CopyFile(Source, Path, False) then begin
    Log('PawnIO: Datei nicht kopierbar, nicht ausgeführt.'); Exit;
  end;
  try
    Hash := GetSHA256OfFile(Path);
  except
    Log('PawnIO: Datei nicht lesbar, nicht ausgeführt.'); Exit;
  end;
  if CompareText(Hash, '{#PawnIoSha256}') <> 0 then begin
    Log('PawnIO: Prüfsumme stimmt nicht, nicht ausgeführt.'); Exit;
  end;
  Report('stage driver');
  if Exec(Path, '-install -silent', ExpandConstant('{tmp}'), SW_HIDE, ewWaitUntilTerminated, Code) and ((Code = 0) or (Code = 3010)) then
    Log('PawnIO installiert.')
  else
    Log(Format('PawnIO-Installation fehlgeschlagen (%d); die CPU-Temperatur fehlt.', [Code]));
end;

{ Windows Firewall rule for the phone/tablet display: exactly one inbound TCP rule for this EmberDeck.exe, private
  networks and the local subnet only (the same rule the app offers for per-user installations; keep in step with
  RemoteFirewall in the app). Created only for an all-users installation (admin) when the front end passes /REMOTE=1. }
function NetshExe(): String;
begin
  Result := ExpandConstant('{sys}\netsh.exe');
end;

procedure RemoveRemoteRule();
var Code: Integer;
begin
  { Only the rule of this program path: another copy's rule stays. No rule is not an error. }
  Exec(NetshExe(), 'advfirewall firewall delete rule name="EmberDeck Remote Display" program="' + ExpandConstant('{app}\EmberDeck.exe') + '"',
    '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

{ "Nur für mich": the app added the rule through its own Windows confirmation ("Freigeben"), and this uninstaller runs
  without admin rights. Reading the rules needs none: only when a rule of that name for exactly this program exists,
  Windows is asked once to remove it (never in silent mode). True when nothing is left behind. }
function UserRemoteRuleExists(): Boolean;
var Output: AnsiString; OutFile: String; Code: Integer;
begin
  Result := False;
  OutFile := ExpandConstant('{tmp}\remote-rule.txt');
  if not Exec(ExpandConstant('{sys}\cmd.exe'), '/d /c ""' + NetshExe() + '" advfirewall firewall show rule name="EmberDeck Remote Display" verbose > "' + OutFile + '""',
       '', SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then Exit;
  if LoadStringFromFile(OutFile, Output) then
    Result := Pos(Lowercase(ExpandConstant('{app}\EmberDeck.exe')), Lowercase(String(Output))) > 0;
  DeleteFile(OutFile);
end;

function RemoveUserRemoteRule(): Boolean;
var Code: Integer;
begin
  Result := True;
  if not UserRemoteRuleExists() then Exit;
  Result := ShellExec('runas', NetshExe(), 'advfirewall firewall delete rule name="EmberDeck Remote Display" dir=in program="' + ExpandConstant('{app}\EmberDeck.exe') + '"',
    '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
  if not Result then Log(Format('Firewall rule for the remote display: not removed (%d).', [Code]));
end;

{ The optional remote access over a private VPN has its own rule ("EmberDeck Remote Access (VPN)": tailnet addresses
  only), added only by the app's own button – never at install. It goes on uninstall like the rule above: as admin
  directly, "just for me" with one Windows confirmation when a rule for exactly this program exists. Keep in step with
  FirewallRule.VpnRuleName in the app. }
procedure RemoveVpnRule();
var Code: Integer;
begin
  Exec(NetshExe(), 'advfirewall firewall delete rule name="EmberDeck Remote Access (VPN)" program="' + ExpandConstant('{app}\EmberDeck.exe') + '"',
    '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

function UserVpnRuleExists(): Boolean;
var Output: AnsiString; OutFile: String; Code: Integer;
begin
  Result := False;
  OutFile := ExpandConstant('{tmp}\vpn-rule.txt');
  if not Exec(ExpandConstant('{sys}\cmd.exe'), '/d /c ""' + NetshExe() + '" advfirewall firewall show rule name="EmberDeck Remote Access (VPN)" verbose > "' + OutFile + '""',
       '', SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then Exit;
  if LoadStringFromFile(OutFile, Output) then
    Result := Pos(Lowercase(ExpandConstant('{app}\EmberDeck.exe')), Lowercase(String(Output))) > 0;
  DeleteFile(OutFile);
end;

function RemoveUserVpnRule(): Boolean;
var Code: Integer;
begin
  Result := True;
  if not UserVpnRuleExists() then Exit;
  Result := ShellExec('runas', NetshExe(), 'advfirewall firewall delete rule name="EmberDeck Remote Access (VPN)" dir=in program="' + ExpandConstant('{app}\EmberDeck.exe') + '"',
    '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
  if not Result then Log(Format('Firewall rule for the remote access: not removed (%d).', [Code]));
end;

procedure AddRemoteRule();
var Code: Integer;
begin
  RemoveRemoteRule();
  if not Exec(NetshExe(), 'advfirewall firewall add rule name="EmberDeck Remote Display" dir=in action=allow protocol=TCP localport=47823' +
       ' profile=private remoteip=localsubnet program="' + ExpandConstant('{app}\EmberDeck.exe') + '"', '', SW_HIDE, ewWaitUntilTerminated, Code)
     or (Code <> 0) then
  begin
    { A missing rule only means the phone cannot connect yet: the app offers it again in its setup. }
    Log(Format('Firewall rule for the remote display: netsh ended with %d.', [Code]));
    Report('warning remote ' + CustomMessage('RemoteRuleFailed'));
  end;
end;

{ /REMOTE=1 from the front end (new installations only), or the task chosen for THIS run: /TASKS="remote" on the command
  line, or ticked in a new installation. Inno restores the tasks of the previous run for an update; that alone never
  brings back a rule the person removed in the app. }
function RemoteRuleWanted(): Boolean;
begin
#ifndef TestBuild
  Result := (ExpandConstant('{param:REMOTE|0}') = '1') or
    (WizardIsTaskSelected('remote') and ((WizardForm.PrevAppDir = '') or (Pos('remote', Lowercase(ExpandConstant('{param:TASKS|}'))) > 0)));
#else
  Result := False;
#endif
end;

{ /DEVICERIGHTS=control,launch,haScripts,pcActions,pcControl,discord,approvals,files,data for a silent installation (IT): what phones
  and tablets may do ("view" for nothing), left in the installing user's registry for EmberDeck's first start, as the front
  end's rights page does (it writes the value itself and does not pass the parameter). Letters and commas only; EmberDeck
  checks the tokens itself. An update never writes it. }
function DeviceRightsParam(): String;
var Text: String; I: Integer;
begin
  Result := '';
  Text := Trim(ExpandConstant('{param:DEVICERIGHTS|}'));
  if (Text = '') or (Length(Text) > 120) then Exit;
  for I := 1 to Length(Text) do
    if not (((Text[I] >= 'a') and (Text[I] <= 'z')) or ((Text[I] >= 'A') and (Text[I] <= 'Z')) or (Text[I] = ',')) then Exit;
  Result := Text;
end;

procedure CurStepChanged(CurrentStep: TSetupStep);
var Image, StartEntry, Failure, Rights: String; Code: Integer;
begin
  if CurrentStep = ssDone then begin Report('done'); Exit; end;
  if CurrentStep <> ssPostInstall then Exit;
  if IsAdminInstallMode then begin
    InstallPawnIo();
    Report('stage service');
    { A sensor service that cannot be set up or started (a Windows policy blocks it, it stops at once, timeout) only
      means no CPU temperature and no FPS through the service. It must not skip the steps below: after an update the
      engine closed EmberDeck, and only the restart at the end brings the panel back. }
    try
      CheckExistingService();
      if not RegKeyExists(HKLM, ServiceKey) then begin
        { sc.exe needs a literal pair of quotes inside its binPath argument. }
        Image := '"\"' + ExpandConstant('{commonpf64}\EmberDeck\Sensor\EmberDeck.CpuSensor.exe') + '\""';
        RequireControl('create ' + CpuService + ' binPath= ' + Image +
          ' start= auto DisplayName= "EmberDeck CPU-Sensor"');
      end else
        RequireControl('config ' + CpuService + ' start= auto');
      CheckExistingService();
      RequireControl('description ' + CpuService + ' "' + CustomMessage('ServiceDescription') + '"');
      RequireControl('failure ' + CpuService + ' reset= 86400 actions= restart/5000/restart/30000');
      { With retries; a failure is recorded for the app and raised here for the warning below. }
      Failure := StartReader();
      { Tried (and recorded) here: DeinitializeSetup does not try again. }
      ReaderStopped := False;
      if Failure <> '' then RaiseException(Failure);
    except
      Log('Sensor service: ' + GetExceptionMessage);
      Report('warning ' + GetExceptionMessage);
    end;
    if RemoteRuleWanted() then AddRemoteRule();
  end;
  { An autostart entry that points to an older location follows the installation. }
#ifndef TestBuild
  if RegQueryStringValue(HKCU, RunKey, 'EmberDeck', StartEntry) then
    if Pos(Lowercase(ExpandConstant('{app}\EmberDeck.exe')), Lowercase(StartEntry)) = 0 then
      RegWriteStringValue(HKCU, RunKey, 'EmberDeck', '"' + ExpandConstant('{app}\EmberDeck.exe') + '" --autostart');
  Rights := DeviceRightsParam();
  if (Rights <> '') and (WizardForm.PrevAppDir = '') then
    RegWriteStringValue(HKCU, 'Software\EmberDeck', 'DeviceRights', Rights);
#endif
  Report('stage finishing');
  { An update closed EmberDeck: start it again for the signed-in user, also in silent mode. The bootstrapper
    starts it itself and passes /NOAPPRESTART. }
  if AppWasRunning and (ExpandConstant('{param:NOAPPRESTART|0}') = '0') then
    ExecAsOriginalUser(ExpandConstant('{app}\EmberDeck.exe'), '{#RestartArgs}', ExpandConstant('{app}'), SW_SHOWNORMAL, ewNoWait, Code);
end;

{ EmberDeck turned "taskbar on all displays" off for the panel; give the previous Windows value back. }
procedure RestoreTaskbar();
var Previous: AnsiString; StatePath: String; Value: Integer;
begin
  StatePath := ExpandConstant('{localappdata}\EmberDeck\taskbar-previous.txt');
  if not LoadStringFromFile(StatePath, Previous) then Exit;
  Value := StrToIntDef(Trim(String(Previous)), -1);
  if Value >= 0 then RegWriteDWordValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced', 'MMTaskbarEnabled', Value)
  else RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced', 'MMTaskbarEnabled');
  DeleteFile(StatePath);
end;

var DeleteUserData: Boolean;

{ EmberDeck's hooks and status line in Claude Code's settings. Removed at EVERY uninstall, also silently and when the
  person keeps their data: otherwise every Claude event keeps starting PowerShell for a bridge nobody listens to. A new
  installation sets them up again as usual. Runs before the program files are removed (needs scripts\Configure-Claude.ps1).
  Note: an uninstaller elevated with another administrator account works in that account's profile; "EmberDeck
  vollständig entfernen" in the app does this as the signed-in user. }
procedure RemoveClaudeHooks();
var Code: Integer;
begin
  if FileExists(ExpandConstant('{app}\scripts\Configure-Claude.ps1')) then
    Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
      '-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\scripts\Configure-Claude.ps1') +
      '" -BridgeDirectory "' + ExpandConstant('{localappdata}\EmberDeck\claude-bridge') + '" -Disable', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

{ The Windows credentials EmberDeck stored for the signed-in user ("EmberDeck/<name>", Credential Manager), removed
  together with the data folder. }
procedure RemoveUserIntegrations();
var Code: Integer;
begin
  Exec(ExpandConstant('{sys}\cmdkey.exe'), '/delete:EmberDeck/discord-id', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Exec(ExpandConstant('{sys}\cmdkey.exe'), '/delete:EmberDeck/discord-secret', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Exec(ExpandConstant('{sys}\cmdkey.exe'), '/delete:EmberDeck/discord-rpc-token', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Exec(ExpandConstant('{sys}\cmdkey.exe'), '/delete:EmberDeck/steamgriddb-key', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Exec(ExpandConstant('{sys}\cmdkey.exe'), '/delete:EmberDeck/github-token', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Exec(ExpandConstant('{sys}\cmdkey.exe'), '/delete:EmberDeck/coingecko-key', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Exec(ExpandConstant('{sys}\cmdkey.exe'), '/delete:EmberDeck/twelvedata-key', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Exec(ExpandConstant('{sys}\cmdkey.exe'), '/delete:EmberDeck/steam-key', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Exec(ExpandConstant('{sys}\cmdkey.exe'), '/delete:EmberDeck/spotify-refresh', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
var StartEntry: String; UserDone: Boolean;
begin
#ifdef TestBuild
  { Only its own running copy; nothing else of the person is touched. }
  if (Step = usUninstall) and not CloseApp() then Abort;
  Exit;
#endif
  { /USERDONE=1: started by "EmberDeck vollständig entfernen" in the app, which already gave back the taskbar setting,
    removed the autostart entry, the Claude hooks and (if asked) credentials and data as the signed-in user. }
  UserDone := ExpandConstant('{param:USERDONE|0}') = '1';
  if Step = usUninstall then begin
    { A running EmberDeck of this installation is closed first: it keeps program files in use, and on exit it could
      apply its taskbar change again after RestoreTaskbar below. }
    if not CloseApp() then begin
      if not UninstallSilent then MsgBox(CustomMessage('AppNotClosedUninstall'), mbError, MB_OK);
      Abort;
    end;
    RemoveClaudeHooks();
    { Pairing secrets of phones and tablets never stay, whatever is asked about the other data (EmberDeck is closed): the
      file, a damaged copy set aside and an unfinished write. }
    DeleteFile(ExpandConstant('{localappdata}\EmberDeck\remote-devices.bin'));
    DeleteFile(ExpandConstant('{localappdata}\EmberDeck\remote-devices.bin.broken'));
    DeleteFile(ExpandConstant('{localappdata}\EmberDeck\remote-devices.bin.tmp'));
    { Google's Android tools that EmberDeck loaded for the USB mode go with the program (never shipped, never kept):
      the whole tools folder, so an interrupted download or an older copy set aside goes as well. }
    DelTree(ExpandConstant('{localappdata}\EmberDeck\tools'), True, True, True);
    if not UserDone then begin
      { Settings, dashboards and saved tokens stay unless the person explicitly removes them (never in silent mode). }
      DeleteUserData := not UninstallSilent and DirExists(ExpandConstant('{localappdata}\EmberDeck')) and
        (MsgBox(CustomMessage('DeleteUserData'), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES);
      if DeleteUserData then RemoveUserIntegrations();
      RestoreTaskbar();
    end;
    if IsAdminInstallMode then begin
      RemoveRemoteRule();
      RemoveVpnRule();
      StopReader();
      if RegKeyExists(HKLM, ServiceKey) then RequireControl('delete ' + CpuService);
      RegDeleteKeyIncludingSubkeys(HKLM, 'SOFTWARE\EmberDeck.CpuSensor');
      RegDeleteKeyIncludingSubkeys(HKLM64, SetupStatusKey);
    end
    else if not UninstallSilent then begin
      if not RemoveUserRemoteRule() then MsgBox(CustomMessage('RemoteRuleKept'), mbInformation, MB_OK);
      if not RemoveUserVpnRule() then MsgBox(CustomMessage('VpnRuleKept'), mbInformation, MB_OK);
    end;
    if not UserDone and RegQueryStringValue(HKCU, RunKey, 'EmberDeck', StartEntry) then
      { The entry may carry --autostart after the quoted path. }
      if Pos(Lowercase(ExpandConstant('{app}\EmberDeck.exe')), Lowercase(StartEntry)) > 0 then
        RegDeleteValue(HKCU, RunKey, 'EmberDeck');
  end;
  if (Step = usPostUninstall) and DeleteUserData then
    DelTree(ExpandConstant('{localappdata}\EmberDeck'), True, True, True);
end;

{ WebView2 counts as installed only with a real version in "pv" (an empty key or 0.0.0.0 is a leftover), the same rule
  as the setup front end (Engine.WebView2Installed). }
function WebView2Present(const Root: Integer; const Key: String): Boolean;
var Version: String;
begin
  Result := RegQueryStringValue(Root, Key, 'pv', Version) and (Version <> '') and (Version <> '0.0.0.0');
end;

{ Last step of every Setup run, also after an error, a cancel or a closed window: a sensor service that StopReader
  stopped and that does not run again is started (an update used to leave it stopped when Setup ended between
  stopping and the service step). Never for "just for me" (no service) and never when it already runs. }
procedure DeinitializeSetup();
begin
  if not ReaderStopped or not IsAdminInstallMode or not RegKeyExists(HKLM, ServiceKey) or ReaderRunning() then Exit;
  Log('Sensor service was stopped by Setup and is not running: starting it again.');
  if StartReader() <> '' then Log('Sensor service could not be started again; recorded for EmberDeck.');
end;

function InitializeSetup(): Boolean;
begin
  Result := True;
  if not WebView2Present(HKLM, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}') and
     not WebView2Present(HKCU, 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}') then
  begin
    if not WizardSilent then
      MsgBox(CustomMessage('WebView2Missing'), mbInformation, MB_OK);
  end;
end;

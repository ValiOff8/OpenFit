# OpenFit

OpenFit erfasst Körpergewicht und Training in der Android-App und im Browser. Beide zeigen die Verläufe als Liste und Diagramm, speichern Einträge lokal verschlüsselt und synchronisieren mit derselben API. Ein Wiederherstellungscode öffnet die Verläufe auf einem neuen Gerät.

Im **Gewichtsdiagramm** zeigen „30 Tage“ und „90 Tage“ den Zeitraum bis zur jüngsten Messung. „Alles“ zeigt den gesamten Verlauf. Messpunkte lassen sich per Tippen oder Pfeiltasten auswählen. Offene Werte sind durch hohle Punkte gekennzeichnet.

Im **Verlauf** lassen sich auch ältere Messungen korrigieren oder löschen. Der Sync zeigt offene Änderungen, Konflikte und den letzten Abgleich seit dem Entsperren. Bei schwacher Verbindung bleiben Erfassung und Korrektur verfügbar. Löschungen werden genauso wie neue Messungen beim nächsten Abgleich übertragen.

Unter **Training** legst du eigene Übungen an und kannst sie umbenennen. Wähle eine Übung und erfasse für einen Zeitpunkt bis zu 30 Sätze mit Gewicht und Wiederholungen. Für Sätze ohne Zusatzgewicht kannst du 0 kg eingeben. Die Satzhistorie zeigt alle Sätze jedes Trainingseintrags. Im Diagramm steht pro Eintrag das höchste Satzgewicht der ausgewählten Übung. Trainingseinträge lassen sich nachträglich korrigieren oder nach Bestätigung löschen.

Übungen und Trainingseinträge lassen sich offline anlegen und bearbeiten. Bei gleichzeitigen Änderungen zeigt OpenFit die Fassung vom Server neben der lokalen Fassung. Du kannst die Serverfassung übernehmen oder deine Änderung als neue Fassung speichern.

## Lokal starten

Voraussetzungen sind .NET 10, Node.js 24 und PostgreSQL 17 (beispielsweise über Docker Compose). Für Android werden zusätzlich der .NET-MAUI-Android-Workload, Android SDK 36, JDK 21 und ein Gerät mit aktuellem Android System WebView benötigt.

Im Repo in PowerShell ausführen:

```powershell
npm ci
npm run build
docker compose up -d
$keyFile = 'openfit-keys.local.json'
if (-not (Test-Path -LiteralPath $keyFile)) {
    node server/opaque-worker.mjs --setup | Set-Content -LiteralPath $keyFile
}
$keys = Get-Content -Raw -LiteralPath $keyFile | ConvertFrom-Json
$env:OPENFIT_PAKE_SETUP = $keys.serverSetup
$env:OPENFIT_LOOKUP_KEY = $keys.lookupKey
dotnet run --project server/OpenFit.Api.csproj --no-launch-profile -- --urls http://127.0.0.1:5080
```

Die Web-App ist unter [127.0.0.1:5080](http://127.0.0.1:5080) erreichbar. Die ignorierte Schlüsseldatei gehört zum lokalen Datenbestand und muss für spätere Neustarts erhalten bleiben. Die Standardverbindung zur Datenbank ist für das lokale Compose-Setup gedacht. Für eine andere Datenbank lässt sie sich über `ConnectionStrings__OpenFit` setzen.

Für Android bei laufender API ein Gerät mit USB-Debugging oder einen Emulator verbinden und in einem zweiten Terminal ausführen:

```powershell
npm run build:android
dotnet build android/OpenFit.Android.csproj
adb reverse tcp:5080 tcp:5080
adb install -r android/bin/Debug/net10.0-android/org.openfit.prototype-Signed.apk
```

Bei Bedarf beim Android-Build `-p:AndroidSdkDirectory=…` und `-p:JavaSdkDirectory=…` setzen. Das USB-Tunneling verbindet die Debug-App mit der API auf dem Rechner. Für einen Release-Build benötigt die App eine HTTPS-URL, die beim Build als `-p:OpenFitApiOrigin=https://…` gesetzt wird.

Die API erlaubt standardmäßig 100 Kontoanfragen pro Minute und direkter IP. Das Limit lässt sich über `OpenFit__Auth__RequestsPerMinute` konfigurieren. Der Start von Registrierung, Anmeldung und Wiederherstellung ist zusätzlich auf zwölf Anfragen pro Minute je Benutzername und Vorgang begrenzt. Überschreitungen erhalten HTTP 429. Die API löscht abgelaufene Sitzungen beim Start und danach alle 15 Minuten. Hinter einem Reverse Proxy gilt das IP-Limit für die direkte Gegenstelle der API. Der öffentliche Betrieb erfordert daher ein passendes Limit am Proxy oder eine Konfiguration mit vertrauenswürdig weitergeleiteten Adressen. [ASP.NET Core Rate Limiting](https://learn.microsoft.com/aspnet/core/performance/rate-limit?view=aspnetcore-10.0)

## Den Durchlauf prüfen

1. In der Android-App registrieren, den angezeigten Code sichern und einen Gewichtseintrag speichern.
2. Im Browser anmelden und den Eintrag im Verlauf öffnen.
3. Die Weiterleitung mit `adb reverse --remove tcp:5080` entfernen. Die App mit `adb shell am force-stop org.openfit.prototype` beenden, neu öffnen und mit dem gleichen Passwort entsperren. Bei Status „Offline“ den Eintrag ändern. Nach einem weiteren erzwungenen Neustart bleibt er lokal und wird als ausstehend angezeigt. Mit `adb reverse tcp:5080 tcp:5080` wieder verbinden und die Änderung im Browser abrufen.
4. In einem frischen Browserprofil „Konto wiederherstellen“ wählen, den ursprünglichen Code eingeben und ein neues Passwort vergeben. Den neuen Code sichern und bestätigen. Der Verlauf erscheint wieder und die bisherigen Sitzungen verlieren ihren Serverzugriff.

Die Browser- und Abnahmetests nutzen getrennte Browserprofile und eine eigene Datenbank. Die Datenbank einmal anlegen, den Web-Build erzeugen und die Tests ausführen:

```powershell
docker compose exec -T db createdb -U openfit openfit_test
npm run build
npx playwright install chromium
npm test
```

Alternativ kann `OPENFIT_TEST_BROWSER=chrome` im Terminal gesetzt werden, um eine vorhandene Chrome-Installation zu verwenden. Der Test legt Testkonten mit zufälligen Namen an.

Für den gemeinsamen Test mit einem gestarteten Android-Emulator muss die Debug-APK gebaut sein. Wähle die Seriennummer aus `adb devices` und starte den Test in PowerShell:

```powershell
$env:OPENFIT_EMULATOR_SERIAL = 'emulator-5554'
npm test -- tests/android-weight-prototype.spec.ts
```

Falls `adb` nicht im PATH liegt, setze `OPENFIT_TEST_ADB` auf den Pfad zur ausführbaren Datei. Der Test installiert die APK und verbindet sie über den freien Emulator-Port 5080 mit der Test-API. Er trennt diese Verbindung für den Offline-Test und entfernt die Weiterleitung beim Aufräumen. Playwright steuert das WebView der Debug-App und zwei getrennte Desktop-Profile. Die Browser-Suite prüft zusätzlich Zeitfilter, die Diagrammauswahl per Tastatur, die Anzeige offener Änderungen und das Speichern bei einem laufenden Upload. [Playwright für Android](https://playwright.dev/docs/api/class-android)

Der zweite Emulatortest legt offline eine Übung und einen Trainingseintrag an, startet die App neu und prüft den Abgleich mit Chrome in beide Richtungen sowie die Löschbestätigung. Der [Browser-Trainingstest](tests/training.spec.ts) prüft zusätzlich Höchstwerte über mehrere Einträge, verschlüsselte Übertragung, Konflikte bei Übungsnamen und Sätzen sowie eine Löschung ohne Netz.

## Betrieb und Updates

Die [Betriebsanleitung](docs/operations.md) beschreibt den Linux-Stack mit HTTPS, das Sichern und Rücksichern der Datenbank samt Servergeheimnissen und das Signieren der Android-APK. PostgreSQL und API sind nur im Docker-Netz erreichbar. Die API spielt beim Start nummerierte Datenbankmigrationen ein.

Die [Update-Tests für Browser](tests/browser-upgrade.spec.ts) und [Android](tests/android-weight-prototype.spec.ts) prüfen, dass ausstehende Änderungen nach dem Wechsel von einem früheren Build erhalten bleiben und anschließend übertragen werden. Die Betriebsanleitung enthält die Aufrufe für die Tests mit einem gebauten Vorgänger.

## Aufbau des Prototyps

Die [Abnahme und Architektur des Prototyps](docs/prototype-acceptance.md) dokumentiert die Prüfungen, die festgelegte OPAQUE-Konfiguration, das verschlüsselte Datenformat und die Wiederherstellung.

- Die Android-App liefert dieselbe Vue-Oberfläche wie der Browser mit. MAUI verbindet sie mit der konfigurierten API. Im Browser speichert ein Service Worker die Oberfläche für den Offline-Start. Er speichert keine API-Antworten. [MAUI HybridWebView](https://learn.microsoft.com/dotnet/maui/user-interface/controls/hybridwebview)
- Die Passwortanmeldung und der Wiederherstellungscode nutzen getrennte OPAQUE-Zugänge mit `@serenity-kit/opaque 1.1.0` und Argon2id (64 MiB, 3 Iterationen, 1 Spur). Die ASP.NET-API ruft dieselbe Bibliothek über einen lokalen Node-Prozess auf. Ein zufälliger Datenschlüssel wird mit jeweils einem durch HKDF-SHA-256 abgeleiteten Schlüssel geschützt. Der Wiederherstellungscode enthält 256 zufällige Bits. [RFC 9807](https://www.rfc-editor.org/rfc/rfc9807.html) · [OPAQUE-Bibliothek](https://github.com/serenity-kit/opaque)
- Einträge und Schlüsselhüllen verwenden AES-256-GCM mit einem zufälligen 96-Bit-Nonce. Das Format `1.<nonce>.<ciphertext+tag>` kodiert die Binärteile als Base64url. Konto-ID und Eintrags-ID sind Teil der authentifizierten Zusatzdaten des Eintrags. PostgreSQL sieht die technischen Metadaten und den verschlüsselten Inhalt. Die API findet Konten über einen HMAC des normalisierten Benutzernamens.
- Für den Offline-Start schützt PBKDF2-SHA-256 mit 600.000 Iterationen und einem lokalen Zufallssalt die lokale Schlüsselhülle. Einträge, Löschungen und offene Änderungen bleiben im lokalen WebView- beziehungsweise Browser-Speicher. Sperren leert den entsperrten Zustand im Arbeitsspeicher. Für die automatische Anmeldung nach einem Offline-Start bleibt das eingegebene Passwort bis zum ersten Verbindungsversuch mit gültiger Anmeldung oder bis zum Sperren im Arbeitsspeicher. Eine vom Server abgewiesene Anmeldung muss erneut eingegeben werden.
- Der Sync lädt den kleinen Verlauf vollständig. Stabile Änderungs-IDs verhindern doppelte Übertragungen. Ausgangsversionen erkennen parallele Änderungen, und Löschmarkierungen verhindern stilles Wiederanlegen. Der Nutzer kann die Serverfassung übernehmen oder auf Basis der angezeigten Fassung neu speichern. Die Änderung der Kontozugänge und der Widerruf von Sitzungen erfolgen in derselben Datenbanktransaktion.
- App und Browser bestätigen lokale Änderungen erst, wenn die IndexedDB-Transaktion abgeschlossen ist. Die Transaktionen verwenden `strict`, damit bestätigte Änderungen einen abrupten Prozessstopp überstehen. Bestehende verschlüsselte Daten aus dem bisherigen lokalen Speicher werden beim nächsten Öffnen des Kontos übernommen. [IndexedDB-Dauerhaftigkeit](https://developer.chrome.com/blog/indexeddb-durability-mode-now-defaults-to-relaxed)
- Trainingsdaten verwenden dieselbe Schlüsselverwaltung und dasselbe Sync-Verfahren. Das authentifizierte Label `openfit-v1:training:<konto-uuid>:<eintrags-uuid>` bindet das Chiffrat an Konto und Eintrag. Übungsname, Zuordnung zur Übung, Zeitpunkt, Sätze und der Datensatztyp stehen im Chiffrat. Die API hat mit `/api/training` einen eigenen Bereich, sodass `/api/entries` weiterhin nur Körpergewicht liefert. Für den Umstieg zuerst die API aktualisieren und anschließend Browser und Android.

Der Prototyp setzt auf ein aktuelles WebView beziehungsweise einen aktuellen Browser. Lokal gespeicherte Inhalte hängen am jeweiligen Browserprofil oder der App-Installation. Bereits vorhandene lokale Kopien bleiben durch einen Sitzungswiderruf unberührt. Browser und Android vertrauen dem jeweils ausgeführten Anwendungscode. Vor einer öffentlichen Bereitstellung sind das Betriebs- und Sicherheitskonzept getrennt zu prüfen.

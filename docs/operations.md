# OpenFit ausliefern und wiederherstellen

## Linux-V-Server

Der Server benötigt Docker mit Compose v2 und einen DNS-Namen, der auf ihn zeigt. Caddy belegt TCP 80 und 443 und beschafft und erneuert das TLS-Zertifikat. Ein bereits vorhandener Reverse Proxy auf diesen Ports muss bei der Einrichtung berücksichtigt werden. Nur Caddy wird veröffentlicht. Die API wertet weitergeleitete Clientadressen ausschließlich vom konfigurierten Caddy-Host im Docker-Netz aus. Bei einem Konflikt mit lokalen Docker-Netzen `OPENFIT_PROXY_SUBNET`, `OPENFIT_PROXY_RANGE` und `OPENFIT_PROXY_IP` zusammen anpassen. Die statische Proxy-IP liegt innerhalb des Subnetzes und außerhalb des dynamischen Adressbereichs. [Automatisches HTTPS in Caddy](https://caddyserver.com/docs/automatic-https) · [Vertrauenswürdige Proxys in ASP.NET Core](https://learn.microsoft.com/aspnet/core/host-and-deploy/proxy-load-balancer)

Für die Bereitstellung den freigegebenen Quellstand auf den Server kopieren. Ein lokaler Git-Commit kann dafür mit `git archive` exportiert werden. Im entpackten Verzeichnis ausführen:

```sh
export OPENFIT_HOSTNAME=fit.example.org
export OPENFIT_STATE_DIR="$HOME/.local/state/openfit"
sh deploy/openfit.sh init
sh deploy/openfit.sh up
curl --fail "https://$OPENFIT_HOSTNAME/api/health"
```

`init` erzeugt einmalig ein Postgres-Passwort, das OPAQUE-Setup und den HMAC-Schlüssel für die Kontosuche. Das Zustandsverzeichnis bleibt zwischen Releases erhalten. Bei einem Update vorab sichern, den neuen Quellstand verwenden und mit demselben `OPENFIT_STATE_DIR`, Hostnamen und Compose-Projektnamen erneut `up` ausführen. Die App startet erst nach den in einer Transaktion angewendeten Datenbankmigrationen. Bei einem Fehler in einer Migration bleiben die bisherigen Daten und der bisherige Schemastand erhalten.

## Sicherung und Wiederanlauf

```sh
mkdir -p "$HOME/openfit-backups"
sh deploy/openfit.sh backup "$HOME/openfit-backups/openfit-$(date -u +%Y%m%dT%H%M%SZ).tar"
```

Das Archiv enthält einen konsistenten PostgreSQL-Dump, das zugehörige `server.env` und Prüfsummen. Der Zeitpunkt des Dumps bestimmt, welche synchronisierten Änderungen enthalten sind. Kopiere das Archiv in einen verschlüsselten, vom V-Server getrennten Speicher mit beschränktem Zugriff. Das Archiv enthält Servergeheimnisse und ist selbst unverschlüsselt. OPAQUE-Setup und HMAC-Schlüssel müssen gemeinsam mit der Datenbank aus demselben Sicherungsstand wiederhergestellt werden. [PostgreSQL pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html)

Die Rücksicherung auf einem frischen Host oder in einem eigenen Compose-Projekt mit separatem Zustandsverzeichnis ausführen. Für einen Test auf demselben Host zusätzlich einen anderen Domainnamen oder Port und ein freies Proxy-Subnetz verwenden. `restore` erstellt nur PostgreSQL, prüft das Archiv und schreibt in eine leere Datenbank. Danach startet `up` die API und Caddy. Für eine tatsächliche Umschaltung können Browser und APK unter der ursprünglichen HTTPS-Domain weiterarbeiten. Auf einem neuen Host beschafft Caddy das Zertifikat dafür erneut. [PostgreSQL pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html)

```sh
export OPENFIT_HOSTNAME=fit.example.org
export OPENFIT_STATE_DIR="$HOME/.local/state/openfit-restored"
export COMPOSE_PROJECT_NAME=openfit-restored
sh deploy/openfit.sh restore /pfad/zur/openfit-sicherung.tar
sh deploy/openfit.sh up
curl --fail "https://$OPENFIT_HOSTNAME/api/health"
```

Beim Wiederanlauftest mit einem Testkonto zuerst einen Gewichtseintrag und ein Training mit mehreren Sätzen synchronisieren. Nach der Rücksicherung in einem frischen Browserprofil anmelden und beide Verläufe prüfen. Die Kontowiederherstellung mit dem gesicherten Code in einem weiteren Profil prüfen. Zeitpunkt und Ergebnis zusammen mit dem verwendeten Sicherungsstand festhalten.

## Signierte Android-APK

Für Updates dieselbe Paket-ID `org.openfit.prototype`, denselben Signaturschlüssel und dieselbe API-Domain verwenden. `ApplicationVersion` muss pro ausgeliefertem Update steigen. Der Keystore und sein Passwort werden separat vom Server gesichert. Ein lokal erstellter Testschlüssel ist für Emulatortests vorgesehen. Eine bereits installierte Debug-APK kann wegen ihrer anderen Signatur nicht durch eine Release-APK aktualisiert werden. [Android-App-Signierung](https://developer.android.com/studio/publish/app-signing)

Im Beispiel für PowerShell sind `OPENFIT_RELEASE_KEYSTORE` (absoluter Pfad), `OPENFIT_RELEASE_ALIAS`, `OPENFIT_RELEASE_STORE_PASS` und `OPENFIT_RELEASE_KEY_PASS` in der Umgebung gesetzt. Die Passwortwerte über die lokale Geheimnisverwaltung in die Umgebung übernehmen.

```powershell
npm run build:android
dotnet publish android/OpenFit.Android.csproj -c Release -f net10.0-android `
  '-p:OpenFitApiOrigin=https://fit.example.org' '-p:AndroidKeyStore=true' `
  "-p:AndroidSigningKeyStore=$env:OPENFIT_RELEASE_KEYSTORE" `
  "-p:AndroidSigningKeyAlias=$env:OPENFIT_RELEASE_ALIAS" `
  '-p:AndroidSigningStorePass=env:OPENFIT_RELEASE_STORE_PASS' `
  '-p:AndroidSigningKeyPass=env:OPENFIT_RELEASE_KEY_PASS'
```

Die `*-Signed.apk` aus `android/bin/Release/net10.0-android/publish/` mit `apksigner verify --print-certs` prüfen. Für ein Update die APK über die bisherige Installation installieren und die bestehende App vorab weder deinstallieren noch ihre Daten löschen. [MAUI-Veröffentlichung per Kommandozeile](https://learn.microsoft.com/dotnet/maui/android/deployment/publish-cli?view=net-maui-10.0)

## Update-Prüfung

Die Browserdaten hängen am Ursprung (Protokoll, Host und Port). Der Service Worker lädt den neuen Web-Build im Hintergrund und aktiviert ihn, sobald alle Tabs mit dem alten Build geschlossen sind. Android behält die bestehenden lokalen Daten beim Update mit demselben Signaturschlüssel. Das verschlüsselte Format bleibt in dieser Ausgabe Version 1 und beide Builds lesen die vorhandene lokale Warteschlange.

Für den automatisierten Test `client/dist` und eine Debug-APK des Vorgänger-Commits in einem separaten Checkout bauen. Danach im aktuellen Checkout beide aktuellen Builds wie in der README beschrieben erzeugen. Falls der Emulator schon die aktuelle Debug-Version enthält, installiert der Test den älteren Debug-Build zu Beginn über `adb install -r -d`. Einen separaten Testemulator verwenden. Der eigentliche Update-Test installiert das neue APK mit `adb install -r`.

```powershell
$env:OPENFIT_TEST_BASELINE_WEB = 'C:/pfad/zum/vorgaenger/client/dist'
npm test -- tests/browser-upgrade.spec.ts

$env:OPENFIT_TEST_BASELINE_APK = 'C:/pfad/zur/vorgaenger-Signed.apk'
$env:OPENFIT_EMULATOR_SERIAL = 'emulator-5554'
npm test -- tests/android-weight-prototype.spec.ts
```

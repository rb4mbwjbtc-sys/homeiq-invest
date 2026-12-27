# HomeIQ Invest V6.0 – Stabilitätsrelease

Basis: HomeIQ Independent V5.8.2 (Marktmiete – deterministischer Fallback).
V6.0 ist ausdrücklich ein Fehlerkorrektur- und Stabilitätsrelease, kein
Neubau des Produkts. Das Design, die fünf Hauptgewichte (35/20/25/12/8),
die korrekten Renditeformeln, das bestehende lokale Speicherformat und
die vorhandenen Funktionen bleiben erhalten.

## Änderungen

- Fehlende/ungültige BFS-Leerstandsangaben werden als unbekannt behandelt,
  nicht als 0 %. Ein tatsächlicher Leerstand von 0 % bleibt zulässig.
- Lage ohne gemessene Daten wird neutral (50 Punkte, 0 % Datenabdeckung)
  bewertet. Teilabdeckung bleibt sichtbar. Keine erfundenen Datenradien.
- Mietsteigerungspotenzial nur bei Ist-Miete unter dem geschätzten Markt.
- CSV- und Mietpreisparser prüfen die Spaltenbedeutung, Einheit, Region und
  Mehrdeutigkeit. Unsichere Daten werden lieber verworfen, als als Mietpreis
  ausgegeben. Die Live-Datenschemata müssen noch gegen Originalquellen
  geprüft werden; insbesondere kann dadurch eine Quelle als nicht verfügbar
  erscheinen. Die bestehenden drei Kantons-Notfallwerte bleiben unverändert.
- Marktwertmodell: Begrenzung des Landanteils unabhängig vom Angebotspreis.
- Direkte Kaufempfehlung zusätzlich nur bei positiver Liquidität,
  max. 75 % Belehnung, vorhandener unauffälliger Marktwertprüfung,
  mind. 70 % Lage-Datenabdeckung und bekanntem Leerstand bis 2 %.
  Diese konservativen Startschwellen sind nicht bankverbindlich und sollen
  später mit realen Objekten kalibriert werden. Der Score bleibt separat.
- Validierung von Kaufpreis, negativen Kosten, Eigenkapital, Zins,
  Amortisation, Fläche, Zimmerzahl und MFH-Einheiten vor dem Speichern.
  Bestehende unplausible Datensätze bleiben lesbar, werden aber mit
  Warnungen bewertet; sie sollten korrigiert werden.
- Adress-/Objektart-/Zimmerwechsel verwerfen abgeleitete Standortdaten und
  Benchmarks; verspätete Antworten einer alten Anfrage werden ignoriert.
  Manuelle Finanzdaten bleiben erhalten.
- Markt-Timeout auf 22 Sekunden angehoben; Cache-Grösse beschränkt.
  Diagnosedaten werden in der Analyse mitgeführt. Keine Cloud-Änderungen.

## Lokal starten / Deployment

- Node.js 22.13+ (empfohlen Node 24 für die Tests).
- `npm install`, `npm run dev` für das Vite-Frontend.
- `npm run build` für den Produktionsbuild.
- Wie in der Vorversion benötigen /api/location und /api/market die
  Serverless-Umgebung (z. B. Vercel); Vite allein stellt diese Routen nicht
  bereit.
- Bestehenden Deployment-Workflow beibehalten. Vor dem Live-Deployment
  zunächst in einer separaten Preview testen.

## Prüfung

`npm test` führt die 32 regressionsbezogenen Tests ohne zusätzliche
Testbibliothek aus. Getestet wurden die ausgelieferten Berechnungen,
Score-Gewichte, Parser, API-Validierung und die Zurücksetzung der Daten.
Beide Serverless-Dateien wurden zusätzlich mit `node --check` geprüft.

In der verwendeten Prüfungsumgebung fehlen die npm-Pakete; ein
vollständiger Build, Live-API-Tests, Browser-/Mobiltests und
End-to-End-Tests des Deployments wurden daher nicht durchgeführt.
Die Tests verwenden synthetische bzw. simulierte Daten. Bereits in V5.8.2
gespeicherte Standort-/Marktdaten können alte Fehler enthalten: nach dem
Upgrade bitte Standortdaten der bestehenden Analysen neu laden.

## Bewusst nicht in V6.0 enthalten

Echte 10-km-Gemeindeinterpolation, Kantonsabdeckung über alle 26 Kantone,
Cloud-Datenbank, Login/Premium-Zahlung, neue Kostenannahmen,
Steuer-/Zins-Stresstest und neue Funktionen. Diese bleiben separate
Entwicklungsschritte. Keine Änderung an der Live-Anwendung.

---

## Historische Versionsnotizen

# HomeIQ Invest V5.7.1

## V5.7.1 – Calculation & Score Audit

Basis: stabile V5.5 ohne Bevölkerungsabfrage. Die funktionierende Standortdaten-Pipeline bleibt unverändert.

### Korrigierte Berechnungen
- Bruttorendite = Jahresmiete / Kaufpreis.
- Nettorendite = Nettoertrag vor Finanzierung / Gesamtinvestition.
- Eigenkapitalrendite = Nettoertrag nach Hypothekarzins / Eigenkapital; Amortisation wird nicht als Aufwand behandelt.
- Cash-on-Cash-Rendite = Cashflow nach Zins und Amortisation / Eigenkapital.
- Belehnung (LTV) = Hypothek / Kaufpreis.

### Score-Audit
- HomeIQ-Gewichtung bleibt 35/20/25/12/8.
- Nachfrage bleibt sichtbar, wird aber nicht zusätzlich in den Lage-Score gewichtet.
- Mikrolage bleibt sichtbar, wird aber nicht zusätzlich gewichtet.
- Mikrolage wird direkt aus den bereits berechneten Scores für ÖV, Einkauf, Schule und Verkehr abgeleitet.
- Marktfähigkeit verwendet keine Nachfrage- oder Leerstandswerte mehr, sondern nur objektbezogene Vermietbarkeitsmerkmale.

### Stabilität
- Keine neue externe Datenquelle.
- Keine Änderung an der funktionierenden Lage-/Lärm-/OSM-Pipeline.
- Ergebniswerte werden bei jedem Öffnen aus den gespeicherten Eingaben neu berechnet.

## V5.7.5
- Flächenpassung der Marktfähigkeit symmetrisch verschärft.
- Extreme Unter- und Überdimensionierung werden bei gleicher relativer Abweichung gleich behandelt.
- Ab mehr als 40 % Abweichung wird die Marktfähigkeit als Plausibilitätsregel auf maximal 60/100 begrenzt.
- Gewichtung bleibt unverändert: Zimmersegment 35 %, Flächenpassung 30 %, Objekttyp 20 %, Stockwerk/Zugänglichkeit 15 %.

## V5.7.6
- Nettorendite-Score neu kalibriert: 1.0%=10, 1.5%=20, 2.0%=35, 2.5%=50, 3.0%=65, 3.5%=80, 4.0%=90, 4.5%=97, ab 5.0%=100.
- Eigenkapitalrendite-Score neu kalibriert: 0%=0, 2%=20, 4%=40, 5%=50, 6%=60, 7%=70, 8%=80, 9%=90, ab 10%=100.
- Zwischenwerte werden linear interpoliert.
- Lagequalität, Objektqualität, Marktfähigkeit sowie die Hauptgewichtungen 35/20/25/12/8 bleiben unverändert.


## V5.8 – Marktmiete V1
- Basis V5.7.25; bestehende Score-, Lage-, Rendite- und Standortlogik unverändert.
- 4-stufige Marktmiet-Hierarchie: Angebotsmieten lokal → lokale Mietstatistik → Gemeinde-/Städtestatistik → BFS Kanton × Zimmerzahl.
- Formel: Wohnfläche × bestverfügbarer CHF/m²-Wert.
- Halbe Zimmer: lineare Interpolation.
- Bandbreite: ±5 / ±7 / ±10 / ±15 % nach Datenstufe.
- Parkplatz separat; keine Objekt-Zu-/Abschläge in V1.
- Ist-Abweichung: (Ist – Markt) / Markt.

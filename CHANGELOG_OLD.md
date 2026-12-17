# Older changes
## 3.3.0 (2026-12-12)
- (@GermanBluefox) Yacht Devices gateway over TCP: the simulated data (temperature, humidity, pressure, tanks) is sent one frame at a time, because the gateway sometimes cut off the start of a frame when several came at once and put frames with a broken CAN ID and priority 0 on the bus (logged as unknown PGNs 0, 512, 3328, 61969, 64776–64780 from the gateway's address)
- (@GermanBluefox) The warning about an unknown PGN names the sender's address, the manufacturer of a proprietary PGN and the data bytes
- (@GermanBluefox) Updated the packages
- (@GermanBluefox) Added state `mediaPlayer.unreachable` with role `indicator.maintenance.unreach` for the Fusion media player (#444)
- (@GermanBluefox) The Raymarine PGNs 130934/130935 (AIS Class B static data, the same as 129809/129810) and 65396 (AIS transmitter status) are decoded and no longer cause warnings; they get no states

## 3.2.0 (2026-12-05)
- (@GermanBluefox) Added the short form of the web component manifests (tag, name, icon, size) to `common.webComponents`, so that hosts like Aura can list the components before the adapter is installed; the build writes it with `iob-web-components sync-io-package`
- (@GermanBluefox) The used serial port of the NGT-1, the UDP port of the YDEN and the port of the SignalK server are reported to js-controller 8, which warns when a port is used twice

## 3.1.1 (2026-11-09)
- (@GermanBluefox) Web components: the heading of the wind display no longer covers a compass label, and the label of the outer ring of the AIS radar no longer sits on the "N"

## 3.1.0 (2026-11-08)
- (copilot) Adapter requires node.js >= 22.19.0 now
- (@GermanBluefox) The maps of the AIS radar and the anchor position work again: CARTO asks for an API key now, they use Esri Dark Gray and OpenStreetMap
- (@GermanBluefox) Added the web components `iob-nmea-wind`, `iob-nmea-history-chart`, `iob-nmea-autopilot`, `iob-nmea-ais-radar`, `iob-nmea-anchor-position`, `iob-nmea-instrument`, `iob-nmea-compass` and `iob-nmea-rudder` for Aura and other hosts (`common.webComponents`)
- (@GermanBluefox) The switch of the anchor position widget now arms the anchor watch instead of showing the alarm, which turns the alarm circle red; the widget "Instrument" is no longer a musical instrument in Chinese
- (@GermanBluefox) The anchor position widget can be given the chain length and the depth at drop for its swing circle; its settings show proper labels and help texts
- (@GermanBluefox) The anchor position widget speaks all languages, shows the anchor of the anchor alarm when no anchor position is chosen and loads the track from the history also for the own GNSS position; the settings "split view" and "sail trim" of the wind and autopilot widgets are translated into all languages

## 3.0.2 (2026-10-27)
- (@GermanBluefox) Deleted the states without object at the start, e.g. the AIS data of old vessels left by versions before 1.0.0 (needs js-controller 7.2.3 or newer)

## 3.0.1 (2026-10-19)
- (@GermanBluefox) Migrated widgets to React 19

## 2.0.0 (2026-08-04)
- (bluefox) Migrated to devices V3

## 1.0.3 (2026-07-08)
- (bluefox) Better decoding of motor PGNs

## 1.0.2 (2026-06-30)
- (copilot) Adapter requires node.js >= 22 now
- (bluefox) Added `seatalkPilotWindDatum.windDatumDisplay` state with the Raymarine-style port/starboard wind-angle display
- (bluefox) The autopilot device-manager widget now shows the wind datum the Raymarine way (e.g. `130°P`) with a language-dependent port/starboard letter
- (bluefox) Added the custom icon set

## 1.0.1 (2026-06-26)
* (bluefox) Implemented Raymarine autopilot support
* (bluefox) Corrected values simulation for yacht devices gateways
* (bluefox) Added support of Fusion player

## 0.4.2 (2026-01-05)
* (bluefox) Updated packages

## 0.4.0 (2025-11-30)
* (bluefox) Added support of YDEN-02/03 and YDWG-02/03 gateways

## 0.3.0 (2025-08-16)
* (bluefox) Widgets were rewritten on TypeScript
* (bluefox) Corrected errors in the widgets and in the calculations
* (bluefox) Small fix for ais data

## 0.2.2 (2024-06-20)
* (bluefox) Backend was rewritten on TypeScript
* (bluefox) Support for AIS added
* (bluefox) Valid processing of temperature, pressure and humidity

## 0.1.8 (2024-03-20)
* (bluefox) Corrected vis-2 widgets

## 0.1.1 (2024-03-19)
* (bluefox) Corrected vis-2 widgets

## 0.0.4 (2024-03-12)
* (bluefox) Fixed CI tests

## 0.0.3 (2024-03-12)
* (bluefox) Initial commit

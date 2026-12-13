# Older changes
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

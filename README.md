# Hyundai IONIQ 5 (US) — Scriptable Telemetry Widget

A dynamic iOS Home Screen widget built for [**Scriptable**](https://scriptable.app/) that displays live telemetry from Hyundai BlueLink for the IONIQ 5 (US-model), with built-in caching, token recovery, 12V battery protection, and an offline mock mode.

## Screenshots

| | |
| --- | --- |
| ![medium-locked.jpeg](images/screenshots/medium-locked.jpeg) | ![medium-unlocked.jpeg](images/screenshots/medium-unlocked.jpeg) |
| ![small-locked.jpeg](images/screenshots/small-locked.jpeg) | ![small-unlocked.jpeg](images/screenshots/small-unlocked.jpeg) |

## Features

* **Live EV & Vehicle Telemetry:** Displays high-voltage battery state of charge (`%`), estimated range (`mi`), 12V auxiliary battery percentage, door lock state (`Locked` / `Unlocked`), motion state (`Parked` or `Moving • mph`), and active climate control with target temperature.
* **Charging Rate & Completion Time:** When actively charging, shows the charging rate (`kW`) and calculated completion clock time (`Ends h:mm a` on medium/large widgets; compact `kW • h:mm a` on small widgets) derived from remaining minutes (`remainTime2.atc.value`) and status timestamp (`dateTime`).
* **Reverse Geocoding & Apple Maps Deep Link:** Converts vehicle GPS coordinates into a `City, State` label and opens the vehicle location in Apple Maps when tapping the widget.
* **Small, Medium & Large Widget Layouts:** Adapts spacing, typography, and artwork across widget sizes, including a cached IONIQ 5 render on medium and large widgets and a cached Hyundai emblem in the header.
* **Token Refresh, Retry & Cache Resilience:** Reuses cached tokens until near expiration, attempts token refresh, falls back to login on `401` / `C401_1` (`Invalid Token`) responses, and falls back to cached data with a status banner if an API call or wake cooldown occurs.
* **12V Battery & Rate-Limit Protection:** Separates routine cached telemetry reads (`CACHE_TTL_MINUTES`, default `30` min) from forced live wake-ups (`FORCE_COOLDOWN_MINUTES`, default `15` min).

## Quick Setup

1. Install **Scriptable** on iPhone or iPad and create a new script named **`BlueLink Dynamic Widget`** (or update `CONFIG.SCRIPT_NAME` to match your script name).
2. Paste `bluelink-ioniq-5-scriptable.js` into the script editor.
3. Update `CONFIG` with your credentials and vehicle details:
   * `USERNAME`: Your BlueLink account email
   * `PASSWORD`: Your BlueLink account password
   * `PIN`: Your 4-digit BlueLink service PIN
   * `VIN`: Your 17-character IONIQ 5 VIN
4. Run the script once inside Scriptable to verify authentication and cache the vehicle/emblem images in iCloud Drive.
5. Add a **Scriptable** widget to your Home Screen, choose **`BlueLink Dynamic Widget`**, and select your preferred widget size (**Small**, **Medium**, or **Large**).

## Mock Mode

Mock mode lets you preview and tweak the widget UI offline without calling Hyundai's API or waking the vehicle.

* **Enable Mock Mode:** Set `MOCK_MODE: true` inside `CONFIG`.
* **Customize Sample Data:** Edit `MOCK_TELEMETRY` (`soc`, `isCharging`, `chargeSpeedKw`, `chargeMinutesRemaining`, `rangeMiles`, `aux12vSoc`, `isLocked`, `climateOn`, `targetTemp`, `locationLabel`, `speedMph`, `inMotion`).
* **Preview Sizes:** Set `DEFAULT_PREVIEW_SIZE` to `"small"`, `"medium"`, or `"large"` and run the script directly in Scriptable.
* **Toggle Climate in Mock Mode:** Tapping the refresh icon (`arrow.clockwise`) while `MOCK_MODE: true` runs the script with `?toggleClimate=true`, flipping `climateOn` and persisting that override in `ioniq5_bluelink_cache.json` until `MOCK_TELEMETRY.climateOn` changes in code.

## Attribution & References

* **BetterBlue & BetterBlueKit** ([schmidtwmark/BetterBlue](https://github.com/schmidtwmark/BetterBlue) / [schmidtwmark/BetterBlueKit](https://github.com/schmidtwmark/BetterBlueKit)) — Reference for US Hyundai telematics endpoints, headers, and EV payload normalization.
* **bluelinky** ([Hacksore/bluelinky](https://github.com/Hacksore/bluelinky)) — Reference for unofficial Hyundai BlueLink API conventions and rate-limiting / 12V battery awareness.

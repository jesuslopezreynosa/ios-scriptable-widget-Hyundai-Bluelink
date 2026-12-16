// ============================================================================
// HYUNDAI IONIQ 5 (US) — DYNAMIC SCRIPTABLE TELEMETRY WIDGET
// ============================================================================

const CONFIG = {
    // Set to true to preview/tweak UI offline without hitting Hyundai servers
    MOCK_MODE: false,

    // Preview size when running directly inside the Scriptable app ("small" | "medium" | "large")
    DEFAULT_PREVIEW_SIZE: "small",

    // Vehicle label shown in widget header
    VEHICLE_NAME: "IONIQ 5",

    SCRIPT_NAME: "BlueLink Dynamic Widget", // Must match the exact name of this script in Scriptable
    USERNAME: "user@example.com",
    PASSWORD: "insert-password",
    PIN: "0000",
    VIN: "XXXXXXXXXXXXXXXXX", // Your 17-character 2024 IONIQ 5 VIN

    // CDN Assets & Local Cache Filenames
    CAR_IMAGE_URL: "https://cdn.jsdelivr.net/gh/jesuslopezreynosa/ios-scriptable-widget-Hyundai-Bluelink@refs/heads/main/images/vehicles/2024-IONIQ-5-white-color.png",
    CAR_IMAGE_FILENAME: "ioniq5_2024_white_cached.png",

    EMBLEM_IMAGE_URL: "https://cdn.jsdelivr.net/gh/jesuslopezreynosa/ios-scriptable-widget-Hyundai-Bluelink@refs/heads/main/images/manufacturers/hyundai-dark-mode.png",
    EMBLEM_IMAGE_FILENAME: "hyundai_emblem_dark_cached.png",

    // Rate-limit & 12V Battery Protection Settings
    CACHE_TTL_MINUTES: 30,       // Minimum age before iOS auto-refresh hits Hyundai cloud
    FORCE_COOLDOWN_MINUTES: 15,  // Minimum interval between live vehicle wake-ups
    CACHE_FILENAME: "ioniq5_bluelink_cache.json",

    // US Hyundai Telematics API Constants (per BetterBlueKit HyundaiUSAAPIClient.swift)
    API_HOST: "api.telematics.hyundaiusa.com",
    API_BASE: "https://api.telematics.hyundaiusa.com",
    CLIENT_ID: "m66129Bb-em93-SPAHYN-bZ91-am4540zp19920",
    CLIENT_SECRET: "v558o935-6nne-423i-baa8"
};

// Mock telemetry used when CONFIG.MOCK_MODE is true
// Changing climateOn here directly controls the initial mock state
const MOCK_TELEMETRY = {
    soc: 68,
    isCharging: true,
    plugStatus: 2,
    chargeSpeedKw: 8.4,
    chargeMinutesRemaining: 150,
    chargeEndAtMs: Date.now() + 42 * 60 * 1000,
    rangeMiles: 150,
    aux12vSoc: 88,
    isLocked: true,
    climateOn: false,
    targetTemp: 70,
    lat: 33.7004,
    lon: -118.5530,
    locationLabel: "Fountain Valley, CA",
    speedMph: 0,
    inMotion: false,
    fetchedAt: Date.now()
};

const THEME = {
    bgTop: new Color("#173569"),
    bgBottom: new Color("#0E2247"),
    pillBg: new Color("#FFFFFF", 0.12),
    textPrimary: new Color("#F8FAFC"),
    textSecondary: new Color("#CBD5E1"),
    textMuted: new Color("#93A8C7"),
    textSubtle: new Color("#7A93B8"),
    batteryGreen: new Color("#22C55E"),
    accentAmber: new Color("#FBBF24"),
    accentRed: new Color("#F87171"),
    accentBlue: new Color("#60A5FA")
};

// ============================================================================
// STORAGE & CDN IMAGE CACHING
// ============================================================================

class StateStore {
    constructor(filename) {
        this.fm = FileManager.iCloud();
        this.docsDir = this.fm.documentsDirectory();
        this.path = this.fm.joinPath(this.docsDir, filename);
    }

    read() {
        if (!this.fm.fileExists(this.path)) return null;
        try {
            return JSON.parse(this.fm.readString(this.path));
        } catch (e) {
            return null;
        }
    }

    write(data) {
        this.fm.writeString(this.path, JSON.stringify(data, null, 2));
    }

    async loadCachedImage(url, localFilename) {
        const imgPath = this.fm.joinPath(this.docsDir, localFilename);

        if (this.fm.fileExists(imgPath)) {
            try {
                await this.fm.downloadFileFromiCloud(imgPath);
                const cachedImg = Image.fromFile(imgPath);
                if (cachedImg) return cachedImg;
            } catch (e) {
                console.warn(`Cached image read failed for ${localFilename}, re-fetching.`);
            }
        }

        if (url) {
            try {
                const req = new Request(url);
                req.timeoutInterval = 15;
                const img = await req.loadImage();
                if (img) {
                    this.fm.writeImage(imgPath, img);
                    return img;
                }
            } catch (e) {
                console.warn(`CDN fetch failed for ${url}:`, e);
            }
        }

        return null;
    }
}

// ============================================================================
// HYUNDAI BLUELINK US API CLIENT (BETTERBLUEKIT ALIGNED)
// ============================================================================

class HyundaiUSClient {
    constructor(config) {
        this.cfg = config;
    }

    _baseHeaders() {
        return {
            "client_id": this.cfg.CLIENT_ID,
            "clientSecret": this.cfg.CLIENT_SECRET,
            "Host": this.cfg.API_HOST,
            "User-Agent": "okhttp/3.12.0",
            "Content-Type": "application/json",
            "Accept": "application/json, text/plain, */*",
            "Accept-Encoding": "gzip, deflate, br",
            "Accept-Language": "en-US,en;q=0.9",
            "Connection": "Keep-Alive"
        };
    }

    _formatPayloadTimestamp() {
        const now = new Date();
        const pad = (n) => String(n).padStart(2, "0");
        return (
            `${now.getFullYear()}` +
            `${pad(now.getMonth() + 1)}` +
            `${pad(now.getDate())}` +
            `${pad(now.getHours())}` +
            `${pad(now.getMinutes())}` +
            `${pad(now.getSeconds())}`
        );
    }

    _authorizedHeaders(accessToken, vehicleMeta = null, refresh = false) {
        const headers = {
            ...this._baseHeaders(),
            "accessToken": accessToken,
            "language": "0",
            "to": "ISS",
            "encryptFlag": "false",
            "from": "SPA",
            "offset": "-5",
            "brandIndicator": "H",
            "origin": `https://${this.cfg.API_HOST}`,
            "referer": `https://${this.cfg.API_HOST}/login`,
            "username": this.cfg.USERNAME,
            "blueLinkServicePin": this.cfg.PIN,
            "refresh": refresh ? "true" : "false",
            "payloadGenerated": this._formatPayloadTimestamp(),
            "includeNonConnectedVehicles": "Y"
        };

        if (vehicleMeta) {
            headers["gen"] = String(vehicleMeta.generation ?? "2");
            headers["registrationId"] = vehicleMeta.regId ?? "";
            headers["vin"] = this.cfg.VIN;
            headers["APPCLOUD-VIN"] = this.cfg.VIN;
        }

        return headers;
    }

    _parseTokenResponse(res, fallbackRefreshToken = null) {
        if (!res || !res.access_token) {
            throw new Error(`Auth failed: ${JSON.stringify(res)}`);
        }
        const expiresInSec = parseInt(res.expires_in, 10) || 3600;
        return {
            accessToken: res.access_token,
            refreshToken: res.refresh_token || fallbackRefreshToken,
            expiresAtMs: Date.now() + expiresInSec * 1000
        };
    }

    async login() {
        const req = new Request(`${this.cfg.API_BASE}/v2/ac/oauth/token`);
        req.method = "POST";
        req.headers = this._baseHeaders();
        req.body = JSON.stringify({
            username: this.cfg.USERNAME,
            password: this.cfg.PASSWORD
        });

        const res = await req.loadJSON();
        return this._parseTokenResponse(res, null);
    }

    async refreshToken(refreshToken) {
        const req = new Request(`${this.cfg.API_BASE}/v2/ac/oauth/token/refresh`);
        req.method = "POST";
        req.headers = this._baseHeaders();
        req.body = JSON.stringify({
            refresh_token: refreshToken
        });

        const res = await req.loadJSON();
        return this._parseTokenResponse(res, refreshToken);
    }

    async getValidAuth(cachedState, forceNewLogin = false) {
        if (forceNewLogin) {
            return await this.login();
        }

        const auth = cachedState?.auth;
        if (auth?.accessToken && auth?.expiresAtMs && Date.now() < auth.expiresAtMs - 300000) {
            return auth;
        }

        if (auth?.refreshToken) {
            try {
                return await this.refreshToken(auth.refreshToken);
            } catch (e) {
                console.warn("Token refresh failed, falling back to full login:", e);
            }
        }

        return await this.login();
    }

    _isInvalidTokenError(errOrJson) {
        const text = typeof errOrJson === "string"
            ? errOrJson
            : (errOrJson?.message || JSON.stringify(errOrJson || {}));
        return (
            text.includes("401") ||
            text.includes("C401_1") ||
            text.includes("Invalid Token") ||
            text.includes("CheckToken")
        );
    }

    async getVehicleMeta(accessToken, cachedMeta) {
        if (cachedMeta && cachedMeta.vin === this.cfg.VIN && cachedMeta.regId) {
            return cachedMeta;
        }

        const req = new Request(
            `${this.cfg.API_BASE}/ac/v2/enrollment/details/${encodeURIComponent(this.cfg.USERNAME)}`
        );
        req.method = "GET";
        req.headers = this._authorizedHeaders(accessToken, null, false);

        const data = await req.loadJSON();
        if (this._isInvalidTokenError(data)) {
            throw new Error(`Status error: ${JSON.stringify(data)}`);
        }

        const list = Array.isArray(data?.enrolledVehicleDetails) ? data.enrolledVehicleDetails : [];
        const match = list.find((item) => item?.vehicleDetails?.vin === this.cfg.VIN);
        const details = match?.vehicleDetails || {};

        return {
            vin: this.cfg.VIN,
            regId: details.regid || "",
            generation: details.vehicleGeneration || "2",
            brandIndicator: details.brandIndicator || "H"
        };
    }

    async fetchVehicleTelemetry(accessToken, vehicleMeta, cachedRead = true) {
        const req = new Request(`${this.cfg.API_BASE}/ac/v2/rcs/rvs/vehicleStatus`);
        req.method = "GET";
        req.headers = this._authorizedHeaders(accessToken, vehicleMeta, !cachedRead);

        const json = await req.loadJSON();
        if (this._isInvalidTokenError(json)) {
            throw new Error(`Status error: ${JSON.stringify(json)}`);
        }

        const vs = json?.vehicleStatus;
        if (!vs || typeof vs !== "object") {
            throw new Error(`Status error: ${JSON.stringify(json)}`);
        }

        return this._normalizeBEVPayload(vs);
    }

    _parseAirTemp(airTemp) {
        if (!airTemp || typeof airTemp !== "object") return null;
        const raw = airTemp.value;
        if (raw == null) return null;
        if (typeof raw === "number") return Math.round(raw);
        const str = String(raw).trim();
        if (/^\d+(\.\d+)?$/.test(str)) {
            return Math.round(parseFloat(str));
        }
        if (str.toUpperCase() === "HI") {
            return airTemp.unit === 1 ? 82 : 28;
        }
        if (str.toUpperCase().endsWith("H")) {
            const hexIdx = parseInt(str.slice(0, -1), 16);
            if (!Number.isNaN(hexIdx) && hexIdx >= 0 && hexIdx < 32) {
                const tempC = (28 + hexIdx) * 0.5;
                return airTemp.unit === 1 ? Math.round((tempC * 9) / 5 + 32) : Math.round(tempC * 2) / 2;
            }
        }
        return null;
    }

    _extractNumber(val) {
        if (val == null) return null;
        const n = Number(val);
        return Number.isFinite(n) ? n : null;
    }

    _normalizeBEVPayload(vs) {
        const evStatus = vs.evStatus || {};
        const drvDistance = evStatus.drvDistance?.[0]?.rangeByFuel || {};
        const rangeObj = drvDistance.evModeRange || drvDistance.totalAvailableRange || {};

        const loc = vs.vehicleLocation || {};
        const coord = loc.coord || {};
        const latRaw = this._extractNumber(coord.lat);
        const lonRaw = this._extractNumber(coord.lon);
        const hasCoords = latRaw != null && lonRaw != null && (latRaw !== 0 || lonRaw !== 0);

        const speedObj = loc.speed || { value: 0, unit: 1 };
        const rawSpeed = Number(speedObj.value || 0);
        const speedMph = speedObj.unit === 0 ? Math.round(rawSpeed * 0.621371) : Math.round(rawSpeed);

        const socVal = this._extractNumber(evStatus.batteryStatus);
        const rangeVal = rangeObj.value != null ? Math.round(Number(rangeObj.value)) : null;
        const aux12vVal = this._extractNumber(vs.battery?.batSoc);

        const parsedDate = vs.dateTime ? Date.parse(vs.dateTime) : NaN;
        const fetchedAt = !Number.isNaN(parsedDate) ? parsedDate : Date.now();

        // Charging rate & time remaining (per BetterBlueKit HyundaiUSAAPIClient+Parsing.swift)
        const remainTime2 = evStatus.remainTime2 || {};
        const atc = remainTime2.atc || {};
        const atcMinutes = this._extractNumber(atc.value);
        const chargeTimeMinutes = atcMinutes != null ? Math.max(0, Math.round(atcMinutes)) : 0;

        const realTimePower = this._extractNumber(evStatus.realTimePower);
        const standardPower = this._extractNumber(evStatus.batteryStndChrgPower) ?? 0;
        const fastPower = this._extractNumber(evStatus.batteryFstChrgPower) ?? 0;
        const rateKw = Math.max(realTimePower ?? standardPower, fastPower, 0);

        const rawBatteryCharge = Boolean(evStatus.batteryCharge);
        const waitingForSchedule =
            rawBatteryCharge && atcMinutes != null && chargeTimeMinutes === 0 && rateKw === 0;
        const isCharging = rawBatteryCharge && !waitingForSchedule;

        const chargeSpeedKw = isCharging && rateKw > 0 ? Math.round(rateKw * 10) / 10 : null;
        const chargeEndAtMs = isCharging && chargeTimeMinutes > 0
            ? fetchedAt + chargeTimeMinutes * 60 * 1000
            : null;

        return {
            soc: socVal,
            isCharging: isCharging,
            plugStatus: evStatus.batteryPlugin != null ? Number(evStatus.batteryPlugin) : 0,
            chargeSpeedKw: chargeSpeedKw,
            chargeMinutesRemaining: isCharging ? chargeTimeMinutes : null,
            chargeEndAtMs: chargeEndAtMs,
            rangeMiles: rangeVal,
            aux12vSoc: aux12vVal,
            isLocked: Boolean(vs.doorLock),
            climateOn: Boolean(vs.airCtrlOn),
            targetTemp: this._parseAirTemp(vs.airTemp),
            lat: hasCoords ? latRaw : null,
            lon: hasCoords ? lonRaw : null,
            speedMph: speedMph,
            inMotion: speedMph > 0 || Boolean(vs.engine),
            fetchedAt: fetchedAt
        };
    }
}

// ============================================================================
// FORMATTING HELPERS (GEOCODING, MAPS URL, TIMESTAMPS & CHARGING DETAILS)
// ============================================================================

async function resolveLocationLabel(lat, lon) {
    if (lat == null || lon == null) return "Location Unavailable";
    try {
        const places = await Location.reverseGeocode(lat, lon);
        if (places && places.length > 0) {
            const p = places[0];
            const city = p.locality || p.subAdministrativeArea || "";
            const state = p.administrativeArea || "";
            if (city && state) return `${city}, ${state}`;
            return city || state || `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
        }
    } catch (e) { }
    return `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
}

function buildAppleMapsURL(lat, lon) {
    if (lat == null || lon == null) return "maps://";
    return `https://maps.apple.com/?q=IONIQ+5&ll=${lat},${lon}&z=17`;
}

function formatClockTime(timestampMs) {
    if (!timestampMs) return "";
    const timeFormatter = new DateFormatter();
    timeFormatter.dateFormat = "h:mm a";
    return timeFormatter.string(new Date(timestampMs));
}

function formatLastUpdated(timestampMs, compact = false) {
    if (!timestampMs) return "";
    const updatedDate = new Date(timestampMs);
    const now = new Date();

    const isToday =
        updatedDate.getFullYear() === now.getFullYear() &&
        updatedDate.getMonth() === now.getMonth() &&
        updatedDate.getDate() === now.getDate();

    const timeStr = formatClockTime(timestampMs);

    if (isToday) {
        return timeStr;
    }

    const dateFormatter = new DateFormatter();
    dateFormatter.dateFormat = compact ? "M/d" : "MMM d";
    return `${dateFormatter.string(updatedDate)}, ${timeStr}`;
}

function buildChargingSummary(data, isSmall) {
    if (!data?.isCharging) return "";

    const kwStr = data.chargeSpeedKw != null && data.chargeSpeedKw > 0
        ? `${data.chargeSpeedKw} kW`
        : "";
    const endClock = data.chargeEndAtMs != null
        ? formatClockTime(data.chargeEndAtMs)
        : "";

    if (isSmall) {
        if (kwStr && endClock) return `${kwStr} • ${endClock}`;
        return kwStr || endClock || "Charging";
    }

    if (kwStr && endClock) return `${kwStr} • Ends ${endClock}`;
    if (endClock) return `Ends ${endClock}`;
    return kwStr || "Charging";
}

function addSmallWidgetHeader(w, data, emblemImage) {
    const header = w.addStack();
    header.layoutHorizontally();
    header.centerAlignContent();

    const titleText = header.addText(CONFIG.VEHICLE_NAME || "IONIQ 5");
    titleText.font = Font.semiboldSystemFont(12.5);
    titleText.textColor = THEME.textPrimary;
    titleText.lineLimit = 1;
    titleText.minimumScaleFactor = 0.75;

    header.addSpacer(4);

    if (data) {
        const lockPill = header.addStack();
        lockPill.layoutHorizontally();
        lockPill.centerAlignContent();
        lockPill.setPadding(2, 4, 2, 4);
        lockPill.backgroundColor = THEME.pillBg;
        lockPill.cornerRadius = 5;

        const lockSym = SFSymbol.named(data.isLocked ? "lock.fill" : "lock.open.fill");
        const lockImg = lockPill.addImage(lockSym.image);
        lockImg.tintColor = data.isLocked ? THEME.textSecondary : THEME.accentRed;
        lockImg.imageSize = new Size(7.5, 7.5);
    }

    header.addSpacer();

    if (emblemImage) {
        const emblemView = header.addImage(emblemImage);
        emblemView.imageSize = new Size(20, 10);
        emblemView.resizable = true;
        emblemView.applyFittingContentMode();
    }
}

function addSmallWidgetFooter(w, data, statusBanner) {
    const footer = w.addStack();
    footer.layoutHorizontally();
    footer.centerAlignContent();

    const motionLabel = data.inMotion ? `${data.speedMph} mph` : "Parked";
    const motionText = footer.addText(motionLabel);
    motionText.font = Font.mediumSystemFont(10);
    motionText.textColor = data.inMotion ? THEME.accentAmber : THEME.textSecondary;
    motionText.lineLimit = 1;
    motionText.minimumScaleFactor = 0.8;

    if (data.climateOn) {
        footer.addSpacer(4);

        const fanSym = SFSymbol.named("fan.fill");
        const fanImg = footer.addImage(fanSym.image);
        fanImg.tintColor = THEME.accentBlue;
        fanImg.imageSize = new Size(8.5, 8.5);

        if (data.targetTemp != null) {
            footer.addSpacer(2);
            const tempText = footer.addText(`${data.targetTemp}°`);
            tempText.font = Font.mediumSystemFont(8.5);
            tempText.textColor = THEME.accentBlue;
            tempText.lineLimit = 1;
            tempText.minimumScaleFactor = 0.8;
        }
    }

    footer.addSpacer();

    const updatedStr = formatLastUpdated(data.fetchedAt, true);
    const rightFooterStr = statusBanner ? `${statusBanner} • ${updatedStr}` : updatedStr;

    const rightFooterText = footer.addText(rightFooterStr);
    rightFooterText.font = Font.regularSystemFont(9);
    rightFooterText.textColor = THEME.textSubtle;
    rightFooterText.lineLimit = 1;
    rightFooterText.minimumScaleFactor = 0.78;

    footer.addSpacer(3);

    const reloadSym = SFSymbol.named("arrow.clockwise");
    const reloadImg = footer.addImage(reloadSym.image);
    reloadImg.tintColor = THEME.textSubtle;
    reloadImg.imageSize = new Size(9, 9);
    reloadImg.url = CONFIG.MOCK_MODE
        ? `scriptable:///run/${encodeURIComponent(CONFIG.SCRIPT_NAME)}?toggleClimate=true`
        : `scriptable:///run/${encodeURIComponent(CONFIG.SCRIPT_NAME)}?force=true`;
}

async function buildWidget(data, carImage, emblemImage, statusBanner, widgetFamily) {
    const isSmall = widgetFamily === "small";
    const isLarge = widgetFamily === "large" || widgetFamily === "extraLarge";

    const w = new ListWidget();
    w.setPadding(
        isSmall ? 16 : 13,
        isSmall ? 16 : 16,
        isSmall ? 16 : 12,
        isSmall ? 16 : 16
    );

    const grad = new LinearGradient();
    grad.colors = [THEME.bgTop, THEME.bgBottom];
    grad.locations = [0.0, 1.0];
    w.backgroundGradient = grad;

    w.url = buildAppleMapsURL(data?.lat, data?.lon);

    if (isSmall) {
        addSmallWidgetHeader(w, data, emblemImage);
        w.addSpacer();

        if (!data) {
            const errText = w.addText(statusBanner || "No vehicle data.");
            errText.font = Font.systemFont(11);
            errText.textColor = THEME.accentRed;
            w.addSpacer();
            return w;
        }

        const chargingSummary = buildChargingSummary(data, true);
        const bodyStack = w.addStack();
        bodyStack.layoutVertically();
        bodyStack.spacing = chargingSummary ? 4 : 5;

        // 1. HV Battery Icon + Percentage
        const batRow = bodyStack.addStack();
        batRow.layoutHorizontally();
        batRow.centerAlignContent();

        const batSymbolName = data.isCharging ? "battery.100.bolt" : "battery.75";
        const batSym = SFSymbol.named(batSymbolName);
        const batImg = batRow.addImage(batSym.image);
        const batColor = data.soc <= 20 ? THEME.accentRed : THEME.batteryGreen;
        batImg.tintColor = batColor;
        batImg.imageSize = new Size(25, 14);

        batRow.addSpacer(5);

        const socText = batRow.addText(data.soc != null ? `${data.soc}%` : "--%");
        socText.font = Font.boldSystemFont(22);
        socText.textColor = batColor;
        socText.lineLimit = 1;
        socText.minimumScaleFactor = 0.85;

        // 1b. Active Charging Speed & Estimated Finish
        if (chargingSummary) {
            const chargeRow = bodyStack.addStack();
            chargeRow.layoutHorizontally();
            chargeRow.centerAlignContent();

            const boltSym = SFSymbol.named("bolt.fill");
            const boltImg = chargeRow.addImage(boltSym.image);
            boltImg.tintColor = THEME.batteryGreen;
            boltImg.imageSize = new Size(8, 9);

            chargeRow.addSpacer(3);

            const chargeText = chargeRow.addText(chargingSummary);
            chargeText.font = Font.mediumSystemFont(9.5);
            chargeText.textColor = THEME.batteryGreen;
            chargeText.lineLimit = 1;
            chargeText.minimumScaleFactor = 0.8;
        }

        // 2. Range + 12V Charge
        const rangeAnd12vRow = bodyStack.addStack();
        rangeAnd12vRow.layoutHorizontally();
        rangeAnd12vRow.centerAlignContent();

        const rangeStr = data.rangeMiles != null ? `${data.rangeMiles} mi` : "-- mi";
        const rangeText = rangeAnd12vRow.addText(rangeStr);
        rangeText.font = Font.semiboldSystemFont(12.5);
        rangeText.textColor = THEME.textPrimary;
        rangeText.lineLimit = 1;
        rangeText.minimumScaleFactor = 0.85;

        rangeAnd12vRow.addSpacer(6);

        const auxStr = data.aux12vSoc != null ? `12V ${data.aux12vSoc}%` : "12V --";
        const auxText = rangeAnd12vRow.addText(auxStr);
        auxText.font = Font.lightSystemFont(9);
        auxText.textColor = (data.aux12vSoc != null && data.aux12vSoc < 60)
            ? THEME.accentAmber
            : THEME.textMuted;
        auxText.lineLimit = 1;
        auxText.minimumScaleFactor = 0.85;

        // 3. Location
        const locRow = bodyStack.addStack();
        locRow.layoutHorizontally();
        locRow.centerAlignContent();

        const pinSym = SFSymbol.named("mappin.and.ellipse");
        const pinImg = locRow.addImage(pinSym.image);
        pinImg.tintColor = THEME.accentBlue;
        pinImg.imageSize = new Size(10.5, 10.5);

        locRow.addSpacer(4);

        const locText = locRow.addText(data.locationLabel || "Locating...");
        locText.font = Font.regularSystemFont(10.5);
        locText.textColor = THEME.textSecondary;
        locText.lineLimit = 1;
        locText.minimumScaleFactor = 0.8;

        w.addSpacer();
        addSmallWidgetFooter(w, data, statusBanner);
        return w;
    }

    // --- MEDIUM & LARGE WIDGETS (UNCHANGED) ---
    const header = w.addStack();
    header.layoutHorizontally();
    header.centerAlignContent();

    const titleText = header.addText(CONFIG.VEHICLE_NAME || "IONIQ 5");
    titleText.font = Font.semiboldSystemFont(19);
    titleText.textColor = THEME.textSecondary;
    titleText.lineLimit = 1;
    titleText.minimumScaleFactor = 0.8;

    header.addSpacer(8);

    if (data) {
        const lockPill = header.addStack();
        lockPill.layoutHorizontally();
        lockPill.centerAlignContent();
        lockPill.setPadding(3, 6, 3, 6);
        lockPill.backgroundColor = THEME.pillBg;
        lockPill.cornerRadius = 7;

        const lockSym = SFSymbol.named(data.isLocked ? "lock.fill" : "lock.open.fill");
        const lockImg = lockPill.addImage(lockSym.image);
        lockImg.tintColor = data.isLocked ? THEME.textSecondary : THEME.accentRed;
        lockImg.imageSize = new Size(9, 9);

        lockPill.addSpacer(3);
        const lockTxt = lockPill.addText(data.isLocked ? "Locked" : "Unlocked");
        lockTxt.font = Font.mediumSystemFont(9);
        lockTxt.textColor = data.isLocked ? THEME.textSecondary : THEME.accentRed;
        lockTxt.lineLimit = 1;
        lockTxt.minimumScaleFactor = 0.8;
    }

    header.addSpacer();

    if (emblemImage) {
        const emblemView = header.addImage(emblemImage);
        emblemView.imageSize = new Size(42, 20);
        emblemView.resizable = true;
        emblemView.applyFittingContentMode();
    }

    w.addSpacer();

    if (!data) {
        const errText = w.addText(statusBanner || "No vehicle data.");
        errText.font = Font.systemFont(12);
        errText.textColor = THEME.accentRed;
        w.addSpacer();
        return w;
    }

    const centerRow = w.addStack();
    centerRow.layoutHorizontally();
    centerRow.centerAlignContent();

    if (carImage) {
        const carStack = centerRow.addStack();
        carStack.layoutVertically();
        carStack.centerAlignContent();

        const carView = carStack.addImage(carImage);
        carView.imageSize = isLarge ? new Size(195, 98) : new Size(156, 78);
        carView.resizable = true;
        carView.applyFittingContentMode();

        centerRow.addSpacer();
    }

    const chargingSummary = buildChargingSummary(data, false);

    const rightStack = centerRow.addStack();
    rightStack.layoutVertically();
    rightStack.spacing = chargingSummary ? 4 : 5;

    const batRow = rightStack.addStack();
    batRow.layoutHorizontally();
    batRow.centerAlignContent();

    const batSymbolName = data.isCharging ? "battery.100.bolt" : "battery.75";
    const batSym = SFSymbol.named(batSymbolName);
    const batImg = batRow.addImage(batSym.image);
    const batColor = data.soc <= 20 ? THEME.accentRed : THEME.batteryGreen;
    batImg.tintColor = batColor;
    batImg.imageSize = new Size(32, 18);

    batRow.addSpacer(6);

    const socText = batRow.addText(data.soc != null ? `${data.soc}%` : "--%");
    socText.font = Font.boldSystemFont(27);
    socText.textColor = batColor;
    socText.lineLimit = 1;
    socText.minimumScaleFactor = 0.85;

    if (chargingSummary) {
        const chargeRow = rightStack.addStack();
        chargeRow.layoutHorizontally();
        chargeRow.centerAlignContent();

        const boltSym = SFSymbol.named("bolt.fill");
        const boltImg = chargeRow.addImage(boltSym.image);
        boltImg.tintColor = THEME.batteryGreen;
        boltImg.imageSize = new Size(10, 11);

        chargeRow.addSpacer(3);

        const chargeText = chargeRow.addText(chargingSummary);
        chargeText.font = Font.mediumSystemFont(11);
        chargeText.textColor = THEME.batteryGreen;
        chargeText.lineLimit = 1;
        chargeText.minimumScaleFactor = 0.8;
    }

    const rangeAnd12vRow = rightStack.addStack();
    rangeAnd12vRow.layoutHorizontally();
    rangeAnd12vRow.centerAlignContent();

    const rangeStr = data.rangeMiles != null ? `${data.rangeMiles} mi` : "-- mi";
    const rangeText = rangeAnd12vRow.addText(rangeStr);
    rangeText.font = Font.semiboldSystemFont(14);
    rangeText.textColor = THEME.textPrimary;
    rangeText.lineLimit = 1;
    rangeText.minimumScaleFactor = 0.85;

    rangeAnd12vRow.addSpacer(8);

    const auxStr = data.aux12vSoc != null ? `12V ${data.aux12vSoc}%` : "12V --";
    const auxText = rangeAnd12vRow.addText(auxStr);
    auxText.font = Font.lightSystemFont(10);
    auxText.textColor = (data.aux12vSoc != null && data.aux12vSoc < 60)
        ? THEME.accentAmber
        : THEME.textMuted;
    auxText.lineLimit = 1;
    auxText.minimumScaleFactor = 0.85;

    const locRow = rightStack.addStack();
    locRow.layoutHorizontally();
    locRow.centerAlignContent();

    const pinSym = SFSymbol.named("mappin.and.ellipse");
    const pinImg = locRow.addImage(pinSym.image);
    pinImg.tintColor = THEME.accentBlue;
    pinImg.imageSize = new Size(13, 13);

    locRow.addSpacer(4);

    const locText = locRow.addText(data.locationLabel || "Locating...");
    locText.font = Font.regularSystemFont(13);
    locText.textColor = THEME.textSecondary;
    locText.lineLimit = 1;
    locText.minimumScaleFactor = 0.8;

    w.addSpacer();

    const footer = w.addStack();
    footer.layoutHorizontally();
    footer.centerAlignContent();

    const motionLabel = data.inMotion ? `Moving • ${data.speedMph} mph` : "Parked";
    const motionText = footer.addText(motionLabel);
    motionText.font = Font.mediumSystemFont(12);
    motionText.textColor = data.inMotion ? THEME.accentAmber : THEME.textSecondary;
    motionText.lineLimit = 1;
    motionText.minimumScaleFactor = 0.8;

    if (data.climateOn) {
        footer.addSpacer(8);

        const fanSym = SFSymbol.named("fan.fill");
        const fanImg = footer.addImage(fanSym.image);
        fanImg.tintColor = THEME.accentBlue;
        fanImg.imageSize = new Size(11, 11);

        footer.addSpacer(4);
        const climateLabel = `Climate On${data.targetTemp ? ` (${data.targetTemp}°)` : ""}`;
        const climateText = footer.addText(climateLabel);
        climateText.font = Font.mediumSystemFont(11);
        climateText.textColor = THEME.accentBlue;
        climateText.lineLimit = 1;
    }

    footer.addSpacer();

    const updatedStr = formatLastUpdated(data.fetchedAt, false);
    const rightFooterStr = statusBanner ? `${statusBanner} • ${updatedStr}` : updatedStr;

    const rightFooterText = footer.addText(rightFooterStr);
    rightFooterText.font = Font.regularSystemFont(10);
    rightFooterText.textColor = THEME.textSubtle;
    rightFooterText.lineLimit = 1;
    rightFooterText.minimumScaleFactor = 0.8;

    footer.addSpacer(5);

    const reloadSym = SFSymbol.named("arrow.clockwise");
    const reloadImg = footer.addImage(reloadSym.image);
    reloadImg.tintColor = THEME.textSubtle;
    reloadImg.imageSize = new Size(11, 11);
    reloadImg.url = CONFIG.MOCK_MODE
        ? `scriptable:///run/${encodeURIComponent(CONFIG.SCRIPT_NAME)}?toggleClimate=true`
        : `scriptable:///run/${encodeURIComponent(CONFIG.SCRIPT_NAME)}?force=true`;

    return w;
}

// ============================================================================
// MAIN EXECUTION CONTROLLER
// ============================================================================

async function main() {
    const widgetFamily = config.widgetFamily || CONFIG.DEFAULT_PREVIEW_SIZE;
    const isSmall = widgetFamily === "small";

    const store = new StateStore(CONFIG.CACHE_FILENAME);

    const [carImage, emblemImage] = await Promise.all([
        isSmall ? Promise.resolve(null) : store.loadCachedImage(CONFIG.CAR_IMAGE_URL, CONFIG.CAR_IMAGE_FILENAME),
        store.loadCachedImage(CONFIG.EMBLEM_IMAGE_URL, CONFIG.EMBLEM_IMAGE_FILENAME)
    ]);

    const cached = store.read() || {};

    if (CONFIG.MOCK_MODE) {
        let mockClimate = MOCK_TELEMETRY.climateOn;
        if (
            cached.mockClimateOverride !== undefined &&
            cached.mockClimateConfigBaseline === MOCK_TELEMETRY.climateOn
        ) {
            mockClimate = cached.mockClimateOverride;
        }

        if (args.queryParameters?.toggleClimate === "true") {
            mockClimate = !mockClimate;
            store.write({
                ...cached,
                mockClimateOverride: mockClimate,
                mockClimateConfigBaseline: MOCK_TELEMETRY.climateOn
            });
        }

        const nowMock = Date.now();
        const mockData = {
            ...MOCK_TELEMETRY,
            climateOn: mockClimate,
            fetchedAt: nowMock,
            chargeEndAtMs: MOCK_TELEMETRY.isCharging && MOCK_TELEMETRY.chargeMinutesRemaining
                ? nowMock + MOCK_TELEMETRY.chargeMinutesRemaining * 60 * 1000
                : null
        };

        const widget = await buildWidget(mockData, carImage, emblemImage, "", widgetFamily);
        if (config.runsInWidget) {
            Script.setWidget(widget);
        } else if (widgetFamily === "small") {
            await widget.presentSmall();
        } else if (widgetFamily === "large") {
            await widget.presentLarge();
        } else {
            await widget.presentMedium();
        }
        Script.complete();
        return;
    }

    const isForceRequested = args.queryParameters?.force === "true";

    let telemetry = cached.telemetry || null;
    let auth = cached.auth || null;
    let vehicleMeta = cached.vehicleMeta || null;
    let lastForceWakeAt = cached.lastForceWakeAt || 0;
    let statusBanner = "";

    const now = Date.now();
    const cacheAgeMs = telemetry ? now - telemetry.fetchedAt : Infinity;
    const cacheExpired = cacheAgeMs > CONFIG.CACHE_TTL_MINUTES * 60 * 1000;

    let shouldFetch = false;
    let wakeCar = false;

    if (isForceRequested) {
        const cooldownMs = CONFIG.FORCE_COOLDOWN_MINUTES * 60 * 1000;
        if (now - lastForceWakeAt >= cooldownMs) {
            shouldFetch = true;
            wakeCar = true;
        } else {
            const waitMin = Math.ceil((cooldownMs - (now - lastForceWakeAt)) / 60000);
            statusBanner = `Cooldown (${waitMin}m)`;
        }
    } else if (cacheExpired || !telemetry) {
        shouldFetch = true;
        wakeCar = false;
    }

    if (shouldFetch) {
        const client = new HyundaiUSClient(CONFIG);
        try {
            auth = await client.getValidAuth(cached, false);

            let freshTelemetry;
            try {
                vehicleMeta = await client.getVehicleMeta(auth.accessToken, vehicleMeta);
                freshTelemetry = await client.fetchVehicleTelemetry(
                    auth.accessToken,
                    vehicleMeta,
                    !wakeCar
                );
            } catch (apiErr) {
                if (!client._isInvalidTokenError(apiErr)) {
                    throw apiErr;
                }
                auth = await client.getValidAuth(cached, true);
                vehicleMeta = await client.getVehicleMeta(auth.accessToken, null);
                freshTelemetry = await client.fetchVehicleTelemetry(
                    auth.accessToken,
                    vehicleMeta,
                    !wakeCar
                );
            }

            freshTelemetry.locationLabel = await resolveLocationLabel(freshTelemetry.lat, freshTelemetry.lon);

            telemetry = freshTelemetry;
            if (wakeCar) lastForceWakeAt = now;

            store.write({ ...cached, auth, vehicleMeta, telemetry, lastForceWakeAt });
        } catch (err) {
            console.error(err);
            if (client._isInvalidTokenError(err)) {
                store.write({ ...cached, auth: null });
            }
            statusBanner = "API Error (Cached)";
        }
    }

    const widget = await buildWidget(telemetry, carImage, emblemImage, statusBanner, widgetFamily);

    if (config.runsInWidget) {
        Script.setWidget(widget);
    } else if (widgetFamily === "small") {
        await widget.presentSmall();
    } else if (widgetFamily === "large") {
        await widget.presentLarge();
    } else {
        await widget.presentMedium();
    }

    Script.complete();
}

await main();
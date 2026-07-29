import { state } from "../state/app_instance";
import { liveGlobal, staticGlobal, type GlobalDescriptors } from "../runtime/globals";
import { importPanelConfig, readPanelConfigJson, withSerializedCards } from "../api/config_api";
export function installAppBackupModule(): GlobalDescriptors {
    // ── Export / Import ────────────────────────────────────────────────────
    function backupExportScreenSizeSlug(this: any, value?: any) {
        value = String(value || "").trim().toLowerCase();
        if (!value)
            return "screen";
        value = value.replace(/\binches\b/g, "inch").replace(/\bin\b/g, "inch");
        value = value.replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "");
        return value || "screen";
    }
    function backupExportFileDate(this: any, value?: any) {
        return value.getFullYear() + "-" +
            String(value.getMonth() + 1).padStart(2, "0") + "-" +
            String(value.getDate()).padStart(2, "0");
    }
    function backupExportFileName(this: any, value?: any) {
        var date: any = value || new Date();
        return "espcontrol-" + backupExportScreenSizeSlug(CFG.screenSize) + "-" +
            backupExportFileDate(date) + ".json";
    }
    function downloadBackupJson(this: any, json?: any) {
        var blob: any = new Blob([json], { type: "application/json" });
        var url: any = URL.createObjectURL(blob);
        var name: any = backupExportFileName();
        var a: any = document.createElement("a");
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }
    // The envelope as this page sees it, built from in-memory state.
    //
    // Export reads the panel's own copy instead (see exportConfig), so this is now
    // primarily the import path's serializer: the imported values are applied to
    // state, then this turns them back into one envelope for a single atomic POST.
    // It is also the export fallback when the panel has no config API.
    function backupEnvelopeFromState(this: any) {
        return createBackupConfig({
            device: DEVICE_ID,
            slots: NUM_SLOTS,
            exported_at: new Date().toISOString(),
            grid: state.grid,
            sizes: state.sizes,
            button_order: serializeGrid(state.grid),
            button_on_color: state.onColor,
            buttons: state.buttons,
            subpages: state.subpages,
            settings: {
                indoor_temp_enable: state._indoorOn,
                outdoor_temp_enable: state._outdoorOn,
                clock_bar_temperature_entities: serializeClockBarTemperatureEntities(clockBarTemperatureEntities()),
                indoor_temp_entity: state.indoorEntity,
                outdoor_temp_entity: state.outdoorEntity,
                temperature_unit: normalizeTemperatureUnit(state.temperatureUnit),
                clock_bar: state.clockBarOn,
                clock_bar_time: state.clockBarTimeOn,
                network_status_icon: state.networkStatusOn,
                voice_services: state.voiceServicesOn,
                alarm_delay_audio: state.alarmDelayAudioOn,
                alarm_delay_tts: state.alarmDelayTtsOn,
                alarm_delay_entry_announcement: state.alarmDelayEntryAnnouncement,
                alarm_delay_exit_announcement: state.alarmDelayExitAnnouncement,
                alarm_delay_beep_volume: state.alarmDelayBeepVolume,
                alarm_delay_final_countdown: state.alarmDelayFinalCountdown,
                temperature_degree_symbol: state.temperatureDegreeSymbolOn,
                subpage_chevron: state.subpageChevronsOn,
                timezone: state.timezone,
                language: normalizeLanguage(state.language),
                clock_format: state.clockFormat,
                ntp_server_1: state.ntpServer1,
                ntp_server_2: state.ntpServer2,
                ntp_server_3: state.ntpServer3,
                screensaver_mode: getActiveScreensaverMode(),
                presence_sensor_entity: state.presenceEntity,
                media_player_sleep_prevention: state.mediaPlayerSleepPreventionOn,
                media_player_sleep_prevention_entity: state.mediaPlayerSleepPreventionEntity || state.coverArtMediaPlayerEntity,
                cover_art_screensaver: state.coverArtScreensaverOn,
                cover_art_media_player_entity: state.coverArtMediaPlayerEntity,
                cover_art_secondary_media_player_entity: state.coverArtSecondaryMediaPlayerEntity,
                cover_art_attribute_conditions: state.coverArtAttributeConditions,
                cover_art_delay: state.coverArtDelay,
                cover_art_track_overlay_duration: state.coverArtTrackOverlayDuration,
                cover_art_hide_external_input: state.coverArtHideExternalInputOn,
                home_assistant_artwork_protocol: normalizeHomeAssistantArtworkProtocol(state.homeAssistantArtworkProtocol),
                home_assistant_artwork_port: normalizeHomeAssistantArtworkPort(state.coverArtHomeAssistantPort),
                firmware_auto_update: !!state.autoUpdate,
                firmware_update_frequency: state.updateFrequency,
                screensaver_action: normalizeScreensaverAction(state.screensaverAction),
                clock_screensaver: state.clockScreensaverOn,
                clock_brightness: state.clockBrightnessDay,
                clock_brightness_day: state.clockBrightnessDay,
                clock_brightness_night: state.clockBrightnessNight,
                screensaver_dimmed_brightness: normalizeScreensaverDimmedBrightness(state.screensaverDimmedBrightness),
                screensaver_timeout: state.screensaverTimeout,
                home_screen_timeout: state.homeScreenTimeout,
                screen_rotation: state.screenRotation,
            },
            screen: {
                brightness_day: Math.round(state.brightnessDayVal),
                brightness_night: Math.round(state.brightnessNightVal),
                automatic_brightness: !!state.automaticBrightnessEnabled,
                brightness_dawn_time: normalizeTimeOfDay(state.brightnessDawnTime, "06:00"),
                brightness_dusk_time: normalizeTimeOfDay(state.brightnessDuskTime, "18:00"),
                schedule_trigger: normalizeScheduleTrigger(state.scheduleTrigger, state.scheduleEnabled),
                schedule_enabled: !!state.scheduleEnabled,
                schedule_sensor_activation: normalizeScheduleSensorActivation(state.scheduleSensorActivation),
                schedule_on_hour: normalizeHour(state.scheduleOnHour, 6),
                schedule_off_hour: normalizeHour(state.scheduleOffHour, 23),
                schedule_mode: normalizeScheduleMode(state.scheduleMode),
                schedule_wake_timeout: normalizeScheduleWakeTimeout(state.scheduleWakeTimeout),
                schedule_wake_brightness: normalizeScheduleWakeBrightness(state.scheduleWakeBrightness),
                schedule_dimmed_brightness: normalizeScheduleDimmedBrightness(state.scheduleDimmedBrightness),
                schedule_clock_brightness: normalizeScheduleClockBrightness(state.scheduleClockBrightness),
                schedule_clock_text_color: normalizeHexColor(state.scheduleClockTextColor, "FFFFFF"),
            },
        });
    }
    // Export reads the envelope from the panel rather than rebuilding it from this
    // page's state. The device serves the same v2 envelope from GET /api/config, and
    // its version is strictly better: every card carries the `raw` string the panel
    // actually stores, so a restore is byte-exact instead of re-encoded, and the file
    // cannot disagree with what is really saved.
    //
    // Falls back to this page's own snapshot when the panel has no config API - older
    // firmware, or the documentation preview, which has no device behind it at all.
    function exportConfig(this: any) {
        return readPanelConfigJson(_deviceApi).then(function (this: any, outcome?: any) {
            if (outcome.kind === "panel") {
                downloadBackupJson(outcome.json);
                return;
            }
            showBanner("Exported from this page - the panel's own copy was unavailable", "warning");
            downloadBackupJson(JSON.stringify(backupEnvelopeFromState(), null, 2));
        });
    }
    // Sends the freshly imported configuration to the panel as one request.
    //
    // The envelope is built from this page's state, which importConfig has already
    // populated with the planned values, so the layout remapping and the version 1
    // migration stay in the browser where they live - and where they must stay, since
    // the firmware refuses version 1 envelopes outright.
    function backupApplyToPanel(this: any) {
        var envelope: any = withSerializedCards(backupEnvelopeFromState(), serializeButtonConfig);
        return importPanelConfig(_deviceApi, envelope).then(function (this: any, outcome?: any) {
            if (outcome.kind === "applied") {
                showBanner("Configuration imported successfully", "success");
                if (outcome.warning)
                    showBanner(outcome.warning, "warning");
                return;
            }
            showBanner(outcome.message, "error");
            // This page is now showing values the panel rejected. Reloading is the
            // only honest way back: state is rebuilt from the device, so what is on
            // screen is what is really saved.
            setTimeout(function (this: any) { location.reload(); }, 6000);
        });
    }
    function importConfig(this: any) {
        var input: any = document.createElement("input");
        input.type = "file";
        input.accept = ".json";
        input.style.display = "none";
        function cleanupInput(this: any) {
            if (input.parentNode)
                input.parentNode.removeChild(input);
        }
        input.addEventListener("cancel", cleanupInput);
        input.addEventListener("change", function (this: any) {
            if (!input.files || !input.files[0]) {
                cleanupInput();
                return;
            }
            var reader: any = new FileReader();
            reader.onerror = function (this: any) {
                cleanupInput();
                showBanner("Invalid file \u2014 could not read backup", "error");
            };
            reader.onload = function (this: any) {
                var data: any;
                try {
                    data = JSON.parse(reader.result);
                }
                catch (_) {
                    showBanner("Invalid file \u2014 could not parse JSON", "error");
                    cleanupInput();
                    return;
                }
                var backupPlan: any;
                try {
                    backupPlan = planBackupImport(data, { device: DEVICE_ID, slots: NUM_SLOTS });
                }
                catch (e) {
                    showBanner((e as any).backupMessage || "Invalid config file \u2014 missing required fields", "error");
                    cleanupInput();
                    return;
                }
                for (var warningIdx: any = 0; warningIdx < backupPlan.warnings.length; warningIdx++) {
                    showBanner(backupPlan.warnings[warningIdx], "warning");
                }
                // Nothing below writes to the panel. The planned values are applied to
                // this page's state, then sent as one POST /api/config/import at the
                // end of this handler - see backupApplyToPanel(). Previously this
                // function made ~60 individual entity writes, so a value the panel
                // rejected part way through left it half configured with no way to
                // tell.
                for (var i: any = 0; i < NUM_SLOTS; i++) {
                    state.buttons[i] = backupNormalizeButtonConfig(backupPlan.buttons[i]);
                }
                state.subpages = {};
                state.subpageRaw = {};
                for (var subpageKey in backupPlan.subpages) {
                    state.subpages[subpageKey] = backupPlan.subpages[subpageKey];
                }
                applyImportedButtonOrder(backupPlan.button_order, backupPlan.importedSizes);
                state.onColor = backupPlan.config.button_on_color;
                if (els.setOnColor && els.setOnColor._syncColor)
                    els.setOnColor._syncColor(state.onColor);
                if (backupPlan.settings) {
                    var s: any = backupPlan.settings;
                    var importedSettings: any = EspControlModel.normalizeBackupPanelSettings(s, {
                        timezone: state.timezone,
                        language: state.language,
                        clockFormat: state.clockFormat,
                        clockFormatOptions: state.clockFormatOptions,
                        ntpDefaults: NTP_SERVER_DEFAULTS,
                        ntpServer1: state.ntpServer1,
                        ntpServer2: state.ntpServer2,
                        ntpServer3: state.ntpServer3,
                        coverArtHomeAssistantProtocol: state.homeAssistantArtworkProtocol,
                        coverArtHomeAssistantPort: state.coverArtHomeAssistantPort,
                        autoUpdate: state.autoUpdate,
                        updateFrequency: state.updateFrequency,
                        updateFrequencyOptions: state.updateFreqOptions,
                        screenRotationOptions: allScreenRotationOptions(),
                    });
                    state._clockBarTemperatureVisibilityReceived = true;
                    state._outdoorOn = importedSettings.outdoorTempEnable;
                    state._indoorOn = importedSettings.indoorTempEnable;
                    applyClockBarTemperatureEntities(importedSettings.clockBarTemperatureEntities, false);
                    var importedTimezone: any = importedSettings.timezone;
                    var importedTemperatureUnit: any = importedSettings.temperatureUnit;
                    var importedLanguage: any = importedSettings.language;
                    var importedClockFormat: any = importedSettings.clockFormat;
                    var importedNtpServer1: any = importedSettings.ntpServer1;
                    var importedNtpServer2: any = importedSettings.ntpServer2;
                    var importedNtpServer3: any = importedSettings.ntpServer3;
                    var importedScreensaverMode: any = importedSettings.screensaverMode;
                    var importedScreensaverAction: any = importedSettings.screensaverAction;
                    var importedScreensaverDimmedBrightness: any = importedSettings.screensaverDimmedBrightness;
                    var importedClockBrightnessDay: any = importedSettings.clockBrightnessDay;
                    var importedClockBrightnessNight: any = importedSettings.clockBrightnessNight;
                    var importedScreenRotation: any = importedSettings.screenRotation;
                    state.clockBarTemperatureEntities = importedSettings.clockBarTemperatureEntities;
                    state._clockBarTemperatureEntitiesReceived = true;
                    state._indoorOn = importedSettings.indoorTempEnable;
                    state._outdoorOn = importedSettings.outdoorTempEnable;
                    state.indoorEntity = importedSettings.indoorTempEntity;
                    state.outdoorEntity = importedSettings.outdoorTempEntity;
                    state.temperatureUnit = importedTemperatureUnit;
                    state.clockBarOn = importedSettings.clockBar;
                    state.clockBarTimeOn = importedSettings.clockBarTime;
                    state.networkStatusOn = importedSettings.networkStatusIcon;
                    state.voiceServicesOn = importedSettings.voiceServices;
                    state.alarmDelayAudioOn = importedSettings.alarmDelayAudio;
                    state.alarmDelayTtsOn = importedSettings.alarmDelayTts;
                    state.alarmDelayEntryAnnouncement = importedSettings.alarmDelayEntryAnnouncement;
                    state.alarmDelayExitAnnouncement = importedSettings.alarmDelayExitAnnouncement;
                    state.alarmDelayBeepVolume = importedSettings.alarmDelayBeepVolume;
                    state.alarmDelayFinalCountdown = importedSettings.alarmDelayFinalCountdown;
                    state.temperatureDegreeSymbolOn = importedSettings.temperatureDegreeSymbol;
                    state.subpageChevronsOn = importedSettings.subpageChevron;
                    state.timezone = importedTimezone;
                    state.language = importedLanguage;
                    state.clockFormat = importedClockFormat;
                    state.ntpServer1 = importedNtpServer1;
                    state.ntpServer2 = importedNtpServer2;
                    state.ntpServer3 = importedNtpServer3;
                    state.customNtpServers = hasCustomNtpServers();
                    state.screensaverMode = importedScreensaverMode;
                    state._screensaverModeReceived = true;
                    state.presenceEntity = importedSettings.presenceSensorEntity;
                    state.mediaPlayerSleepPreventionOn = importedSettings.mediaPlayerSleepPrevention;
                    state.mediaPlayerSleepPreventionEntity = importedSettings.mediaPlayerSleepPreventionEntity;
                    state.coverArtScreensaverOn = importedSettings.coverArtScreensaver;
                    state.coverArtMediaPlayerEntity = importedSettings.coverArtMediaPlayerEntity;
                    state.coverArtSecondaryMediaPlayerEntity = importedSettings.coverArtSecondaryMediaPlayerEntity;
                    state.coverArtAttributeConditions = importedSettings.coverArtAttributeConditions;
                    state.coverArtDelay = importedSettings.coverArtDelay;
                    state.coverArtTrackOverlayDuration = importedSettings.coverArtTrackOverlayDuration;
                    state.coverArtHideExternalInputOn = importedSettings.coverArtHideExternalInput;
                    state.homeAssistantArtworkProtocol = importedSettings.coverArtHomeAssistantProtocol;
                    state.coverArtHomeAssistantPort = importedSettings.coverArtHomeAssistantPort;
                    state.autoUpdate = importedSettings.autoUpdate;
                    state.updateFrequency = importedSettings.updateFrequency;
                    state.screensaverAction = importedScreensaverAction;
                    state._screensaverActionReceived = true;
                    state.clockScreensaverOn = importedScreensaverAction === "clock";
                    state.clockBrightnessDay = importedClockBrightnessDay;
                    state.clockBrightnessNight = importedClockBrightnessNight;
                    state.screensaverDimmedBrightness = importedScreensaverDimmedBrightness;
                    state.screensaverTimeout = importedSettings.screensaverTimeout;
                    state.homeScreenTimeout = importedSettings.homeScreenTimeout;
                    state.screenRotation = importedScreenRotation;
                    syncTemperatureUi();
                    syncClockBarUi();
                    syncAlarmDelayAudioUi();
                    if (els.setTemperatureUnit)
                        els.setTemperatureUnit.value = state.temperatureUnit;
                    syncInput(els.setPresence, state.presenceEntity);
                    syncMediaPlayerSleepPreventionUi();
                    syncInput(els.setCoverArtMediaPlayer, state.coverArtMediaPlayerEntity);
                    syncInput(els.setCoverArtSecondaryMediaPlayer, state.coverArtSecondaryMediaPlayerEntity);
                    syncInput(els.setCoverArtConditions, state.coverArtAttributeConditions);
                    syncCoverArtScreensaverUi();
                    if (els.setAutoUpdate)
                        els.setAutoUpdate.checked = state.autoUpdate;
                    if (els.setUpdateFreq)
                        els.setUpdateFreq.value = state.updateFrequency;
                    syncFirmwareUpdateUi();
                    if (els.setTimezone)
                        els.setTimezone.value = state.timezone;
                    syncLanguageSelect();
                    if (els.setClockFormat)
                        els.setClockFormat.value = state.clockFormat;
                    syncNtpServerUi();
                    syncClockScreensaverControls();
                    syncScreensaverTimeoutUi();
                    syncIdleUi();
                    if (els.setScreenRotation)
                        els.setScreenRotation.value = state.screenRotation;
                    syncPreviewOrientation();
                    if (els.setSsMode)
                        els.setSsMode(getActiveScreensaverMode());
                    updateTempPreview();
                }
                var screenSettings: any = backupPlan.screen;
                if (screenSettings) {
                    var importedScreenSettings: any = EspControlModel.normalizeBackupScreenSettings(screenSettings, {
                        scheduleWakeBrightness: state.scheduleWakeBrightness,
                        scheduleDimmedBrightness: state.scheduleDimmedBrightness,
                        scheduleClockBrightness: state.scheduleClockBrightness,
                        scheduleClockTextColor: state.scheduleClockTextColor,
                        scheduleSensorActivation: state.scheduleSensorActivation,
                    });
                    state.brightnessDayVal = importedScreenSettings.brightnessDayVal;
                    state.brightnessNightVal = importedScreenSettings.brightnessNightVal;
                    state.automaticBrightnessEnabled = importedScreenSettings.automaticBrightnessEnabled;
                    state.brightnessDawnTime = importedScreenSettings.brightnessDawnTime;
                    state.brightnessDuskTime = importedScreenSettings.brightnessDuskTime;
                    state.scheduleTrigger = importedScreenSettings.scheduleTrigger;
                    state.scheduleEnabled = importedScreenSettings.scheduleEnabled;
                    state.scheduleSensorActivation = importedScreenSettings.scheduleSensorActivation;
                    state.scheduleOnHour = importedScreenSettings.scheduleOnHour;
                    state.scheduleOffHour = importedScreenSettings.scheduleOffHour;
                    state.scheduleMode = importedScreenSettings.scheduleMode;
                    state.scheduleWakeTimeout = importedScreenSettings.scheduleWakeTimeout;
                    state.scheduleWakeBrightness = importedScreenSettings.scheduleWakeBrightness;
                    state.scheduleDimmedBrightness = importedScreenSettings.scheduleDimmedBrightness;
                    state.scheduleClockBrightness = importedScreenSettings.scheduleClockBrightness;
                    state.scheduleClockTextColor = importedScreenSettings.scheduleClockTextColor;
                    if (els.setDayBrightness) {
                        els.setDayBrightness.value = state.brightnessDayVal;
                        els.setDayBrightnessVal.textContent = Math.round(state.brightnessDayVal) + "%";
                    }
                    if (els.setNightBrightness) {
                        els.setNightBrightness.value = state.brightnessNightVal;
                        els.setNightBrightnessVal.textContent = Math.round(state.brightnessNightVal) + "%";
                    }
                    syncScreenScheduleUi();
                }
                state.selectedSlots = [];
                state.lastClickedSlot = -1;
                renderPreview();
                renderButtonSettings();
                switchTab("screen");
                cleanupInput();
                backupApplyToPanel();
            };
            reader.readAsText(input.files[0]);
        });
        document.body.appendChild(input);
        input.click();
    }
    return {
        "backupExportScreenSizeSlug": staticGlobal(backupExportScreenSizeSlug),
        "backupExportFileDate": staticGlobal(backupExportFileDate),
        "backupExportFileName": staticGlobal(backupExportFileName),
        "backupEnvelopeFromState": staticGlobal(backupEnvelopeFromState),
        "backupApplyToPanel": staticGlobal(backupApplyToPanel),
        "exportConfig": staticGlobal(exportConfig),
        "importConfig": staticGlobal(importConfig),
    };
}

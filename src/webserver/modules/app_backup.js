// ── Export / Import ────────────────────────────────────────────────────

function backupExportScreenSizeSlug(value) {
  value = String(value || "").trim().toLowerCase();
  if (!value) return "screen";
  value = value.replace(/\binches\b/g, "inch").replace(/\bin\b/g, "inch");
  value = value.replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "");
  return value || "screen";
}

function backupExportFileDate(value) {
  return value.getFullYear() + "-" +
    String(value.getMonth() + 1).padStart(2, "0") + "-" +
    String(value.getDate()).padStart(2, "0");
}

function backupExportFileName(value) {
  var date = value || new Date();
  return "espcontrol-" + backupExportScreenSizeSlug(CFG.screenSize) + "-" +
    backupExportFileDate(date) + ".json";
}

function downloadBackupJson(json) {
  var blob = new Blob([json], { type: "application/json" });
  var url = URL.createObjectURL(blob);
  var name = backupExportFileName();
  var a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// The envelope as the browser sees it, built from in-memory state.
//
// Export reads from the panel instead (see exportConfig), so this is the import
// path's serializer: the imported values are applied to state, then this turns
// them back into one envelope for a single atomic POST. It is also the export
// fallback when the panel has no config API.
function backupEnvelopeFromState() {
  return createBackupConfig({
    device: DEVICE_ID,
    slots: NUM_SLOTS,
    exported_at: new Date().toISOString(),
    grid: state.grid,
    sizes: state.sizes,
    button_order: serializeGrid(state.grid),
    button_on_color: state.onColor,
    button_off_color: state.offColor,
    sensor_card_color: state.sensorColor,
    buttons: state.buttons,
    subpages: state.subpages,
    settings: {
      indoor_temp_enable: state._indoorOn,
      outdoor_temp_enable: state._outdoorOn,
      clock_bar_temperature_entities: serializeClockBarTemperatureEntities(clockBarTemperatureEntities()),
      theme: normalizeTheme(state.theme),
      indoor_temp_entity: state.indoorEntity,
      outdoor_temp_entity: state.outdoorEntity,
      temperature_unit: normalizeTemperatureUnit(state.temperatureUnit),
      clock_bar: state.clockBarOn,
      clock_bar_layout: CLOCK_BAR_FIXED_LAYOUT_STRING,
      clock_bar_time: state.clockBarTimeOn,
      network_status_icon: state.networkStatusOn,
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
      media_player_sleep_prevention_entity: state.coverArtMediaPlayerEntity,
      cover_art_screensaver: state.coverArtScreensaverOn,
      cover_art_media_player_entity: state.coverArtMediaPlayerEntity,
      cover_art_attribute_conditions: state.coverArtAttributeConditions,
      cover_art_delay: state.coverArtDelay,
      cover_art_track_overlay_duration: state.coverArtTrackOverlayDuration,
      cover_art_hide_external_input: state.coverArtHideExternalInputOn,
      home_assistant_artwork_port: normalizeHomeAssistantArtworkPort(state.coverArtHomeAssistantPort),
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

// Export reads the envelope from the panel rather than rebuilding it from browser
// state. The device serves the same v2 envelope from GET /api/config, and its
// version is strictly better: every card carries the `raw` string the panel
// actually stores, so a restore is byte-exact instead of re-encoded, and the file
// cannot disagree with what is really saved.
//
// Falls back to the browser's own snapshot if the panel has no config API - older
// firmware, or the docs preview, which has no device behind it at all.
function exportConfig() {
  fetch("/api/config", { headers: { Accept: "application/json" } })
    .then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.text();
    })
    .then(function (json) {
      downloadBackupJson(json);
    })
    .catch(function () {
      showBanner("Exported from this page - the panel's own copy was unavailable", "warning");
      downloadBackupJson(JSON.stringify(backupEnvelopeFromState(), null, 2));
    });
}

// Sends the freshly imported configuration to the panel as one atomic request.
//
// The envelope is built from browser state, which importConfig has already
// populated with the planned values, so the layout remapping and v1 migration stay
// in the browser where they live - the panel refuses v1 envelopes outright. Cards
// are given their `raw` string because a browser-built envelope has none and the
// firmware imports cards from `raw`.
//
// /api/config/import is atomic by default: it validates everything first and
// applies nothing if any value fails, so a rejected import cannot leave the panel
// half-configured. It also commits to flash itself, so no separate apply is needed.
function backupApplyToPanel() {
  var envelope = backupEnvelopeFromState();
  envelope.buttons = (envelope.buttons || []).map(function (button, index) {
    var withRaw = { slot: index + 1, raw: serializeButtonConfig(button) };
    for (var field in button) withRaw[field] = button[field];
    return withRaw;
  });

  fetch("/api/config/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(envelope),
  })
    .then(function (response) {
      return response.json().then(function (report) {
        return { ok: response.ok, report: report };
      }, function () {
        return { ok: response.ok, report: null };
      });
    })
    .then(function (result) {
      if (result.ok && result.report && result.report.ok) {
        showBanner("Configuration imported successfully", "success");
        if (result.report.warning) showBanner(result.report.warning, "warning");
        return;
      }
      showBanner(backupImportFailureMessage(result.report), "error");
      // The page is now showing values the panel rejected. Reloading is the only
      // honest way back: state is rebuilt from the device, so what is on screen is
      // what is really saved.
      setTimeout(function () { location.reload(); }, 6000);
    })
    .catch(function () {
      showBanner("Import failed - could not reach the panel. Nothing was changed.", "error");
      setTimeout(function () { location.reload(); }, 6000);
    });
}

function backupImportFailureMessage(report) {
  var failures = [];
  var results = (report && report.results) || [];
  for (var i = 0; i < results.length && failures.length < 3; i++) {
    var entry = results[i];
    if (!entry || entry.result === "ok" || entry.result === "unchanged" ||
        entry.result === "not_present") continue;
    failures.push(entry.key + " (" + entry.result + ")");
  }
  if (report && report.message) return "Import rejected - " + report.message;
  if (!failures.length) return "Import failed - the panel applied nothing";
  return "Import failed, nothing was applied - " + failures.join(", ");
}

function importConfig() {
  var input = document.createElement("input");
  input.type = "file";
  input.accept = ".json";
  input.style.display = "none";

  function cleanupInput() {
    if (input.parentNode) input.parentNode.removeChild(input);
  }

  input.addEventListener("cancel", cleanupInput);
  input.addEventListener("change", function () {
    if (!input.files || !input.files[0]) {
      cleanupInput();
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () {
      cleanupInput();
      showBanner("Invalid file \u2014 could not read backup", "error");
    };
    reader.onload = function () {
      var data;
      try { data = JSON.parse(reader.result); } catch (_) {
        showBanner("Invalid file \u2014 could not parse JSON", "error");
        cleanupInput();
        return;
      }

      var backupPlan;
      try {
        backupPlan = planBackupImport(data, { device: DEVICE_ID, slots: NUM_SLOTS });
      } catch (e) {
        showBanner(e.backupMessage || "Invalid config file \u2014 missing required fields", "error");
        cleanupInput();
        return;
      }
      for (var warningIdx = 0; warningIdx < backupPlan.warnings.length; warningIdx++) {
        showBanner(backupPlan.warnings[warningIdx], "warning");
      }

      // Nothing below writes to the panel. The planned values are applied to
      // browser state, then sent as one atomic POST /api/config/import at the end
      // of this handler - see backupApplyToPanel(). Previously this function made
      // ~60 individual entity writes, so a value the panel rejected part way
      // through left the panel half-configured with no way to tell.
      for (var i = 0; i < NUM_SLOTS; i++) {
        state.buttons[i] = backupNormalizeButtonConfig(backupPlan.buttons[i]);
      }

      state.subpages = {};
      state.subpageRaw = {};
      for (var subpageKey in backupPlan.subpages) {
        state.subpages[subpageKey] = backupPlan.subpages[subpageKey];
      }

      applyImportedButtonOrder(backupPlan.button_order, backupPlan.importedSizes);
      state.onColor = backupPlan.config.button_on_color;
      state.offColor = backupPlan.config.button_off_color;
      state.sensorColor = backupPlan.config.sensor_card_color;

      if (els.setOnColor && els.setOnColor._syncColor) els.setOnColor._syncColor(state.onColor);
      if (els.setOffColor && els.setOffColor._syncColor) els.setOffColor._syncColor(state.offColor);
      if (els.setSensorColor && els.setSensorColor._syncColor) els.setSensorColor._syncColor(state.sensorColor);

      if (backupPlan.settings) {
        var s = backupPlan.settings;
        var importedSettings = EspControlModel.normalizeBackupPanelSettings(s, {
          timezone: state.timezone,
          language: state.language,
          clockBarLayout: CLOCK_BAR_FIXED_LAYOUT_STRING,
          clockFormat: state.clockFormat,
          clockFormatOptions: state.clockFormatOptions,
          ntpDefaults: NTP_SERVER_DEFAULTS,
          ntpServer1: state.ntpServer1,
          ntpServer2: state.ntpServer2,
          ntpServer3: state.ntpServer3,
          coverArtHomeAssistantPort: state.coverArtHomeAssistantPort,
          screenRotationOptions: allScreenRotationOptions(),
        });

        state._clockBarTemperatureVisibilityReceived = true;
        state._outdoorOn = importedSettings.outdoorTempEnable;
        state._indoorOn = importedSettings.indoorTempEnable;
        applyClockBarTemperatureEntities(importedSettings.clockBarTemperatureEntities, false);
        applyClockBarLayoutValue(CLOCK_BAR_FIXED_LAYOUT_STRING);
        var importedTimezone = importedSettings.timezone;
        var importedTheme = normalizeTheme(s.theme || state.theme);
        var importedTemperatureUnit = importedSettings.temperatureUnit;
        var importedLanguage = importedSettings.language;
        var importedClockFormat = importedSettings.clockFormat;
        var importedNtpServer1 = importedSettings.ntpServer1;
        var importedNtpServer2 = importedSettings.ntpServer2;
        var importedNtpServer3 = importedSettings.ntpServer3;
        var importedScreensaverMode = importedSettings.screensaverMode;
        var importedScreensaverAction = importedSettings.screensaverAction;
        var importedScreensaverDimmedBrightness = importedSettings.screensaverDimmedBrightness;
        var importedClockBrightnessDay = importedSettings.clockBrightnessDay;
        var importedClockBrightnessNight = importedSettings.clockBrightnessNight;
        var importedScreenRotation = importedSettings.screenRotation;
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
        state.temperatureDegreeSymbolOn = importedSettings.temperatureDegreeSymbol;
        state.subpageChevronsOn = importedSettings.subpageChevron;
        state.timezone = importedTimezone;
        state.language = importedLanguage;
        state.theme = importedTheme;
        state.clockFormat = importedClockFormat;
        state.ntpServer1 = importedNtpServer1;
        state.ntpServer2 = importedNtpServer2;
        state.ntpServer3 = importedNtpServer3;
        state.customNtpServers = hasCustomNtpServers();
        state.screensaverMode = importedScreensaverMode;
        state._screensaverModeReceived = true;
        state.presenceEntity = importedSettings.presenceSensorEntity;
        state.mediaPlayerSleepPreventionOn = importedSettings.mediaPlayerSleepPrevention;
        state.mediaPlayerSleepPreventionEntity = importedSettings.coverArtMediaPlayerEntity;
        state.coverArtScreensaverOn = importedSettings.coverArtScreensaver;
        state.coverArtMediaPlayerEntity = importedSettings.coverArtMediaPlayerEntity;
        state.coverArtAttributeConditions = importedSettings.coverArtAttributeConditions;
        state.coverArtDelay = importedSettings.coverArtDelay;
        state.coverArtTrackOverlayDuration = importedSettings.coverArtTrackOverlayDuration;
        state.coverArtHideExternalInputOn = importedSettings.coverArtHideExternalInput;
        state.coverArtHomeAssistantPort = importedSettings.coverArtHomeAssistantPort;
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
        if (els.setTemperatureUnit) els.setTemperatureUnit.value = state.temperatureUnit;
        syncInput(els.setPresence, state.presenceEntity);
        syncMediaPlayerSleepPreventionUi();
        syncInput(els.setCoverArtMediaPlayer, state.coverArtMediaPlayerEntity);
        syncInput(els.setCoverArtConditions, state.coverArtAttributeConditions);
        syncCoverArtScreensaverUi();
        syncThemeUi();
        if (els.setTimezone) els.setTimezone.value = state.timezone;
        syncLanguageSelect();
        if (els.setClockFormat) els.setClockFormat.value = state.clockFormat;
        syncNtpServerUi();
        syncClockScreensaverControls();
        syncScreensaverTimeoutUi();
        syncIdleUi();
        if (els.setScreenRotation) els.setScreenRotation.value = state.screenRotation;
        syncPreviewOrientation();
        if (els.setSsMode) els.setSsMode(getActiveScreensaverMode());
        updateTempPreview();

      }

      var screenSettings = backupPlan.screen;
      if (screenSettings) {
        var importedScreenSettings = EspControlModel.normalizeBackupScreenSettings(screenSettings, {
          scheduleWakeBrightness: state.scheduleWakeBrightness,
          scheduleDimmedBrightness: state.scheduleDimmedBrightness,
          scheduleClockBrightness: state.scheduleClockBrightness,
          scheduleClockTextColor: state.scheduleClockTextColor,
        });
        state.brightnessDayVal = importedScreenSettings.brightnessDayVal;
        state.brightnessNightVal = importedScreenSettings.brightnessNightVal;
        state.automaticBrightnessEnabled = importedScreenSettings.automaticBrightnessEnabled;
        state.brightnessDawnTime = importedScreenSettings.brightnessDawnTime;
        state.brightnessDuskTime = importedScreenSettings.brightnessDuskTime;
        state.scheduleTrigger = importedScreenSettings.scheduleTrigger;
        state.scheduleEnabled = importedScreenSettings.scheduleEnabled;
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

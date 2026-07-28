"""ESPHome external component stub for espcontrol.

Registers this directory as an include path so public C++ headers
(button_grid.h, clock_bar.h, icons.h, sun_calc.h, temperature_unit.h) are available to
lambdas in device YAML configs. button_grid.h is the compatibility facade for
the smaller button_grid_*.h implementation headers.
No YAML schema — all config is handled by the YAML packages.
"""
import esphome.codegen as cg
import esphome.config_validation as cv
import os

CODEOWNERS = ["@jtenniswood"]

# config_api.h includes json_util.h to parse request bodies. web_server v3 already
# pulls json in transitively, but depending on that is fragile - declare it.
AUTO_LOAD = ["json"]

CONF_ACTION_RESPONSES = "action_responses"
CONF_CONFIG_API_MAX_BODY = "config_api_max_body"

# Xtensa targets only. -mtext-section-literals is not a RISC-V option, so passing
# it to an ESP32-C*/H*/P4 build is a hard compiler error.
_XTENSA_VARIANTS = frozenset({"ESP32", "ESP32S2", "ESP32S3", "ESP32S31"})


def _add_xtensa_literal_flag():
    """Interleave literal pools into .text on Xtensa.

    Every espcontrol component header is header-only inline, so all ~1.2 MB of it
    lands in the single generated src/main.cpp (28k+ lines). Xtensa's l32r can only
    reach a literal within 256 KB of the instruction, and main.cpp.o has outgrown
    that: adding config_api.h made the link fail with

        dangerous relocation: l32r: literal target out of range
        (try using text-section-literals)

    This is the fix the toolchain itself names. It places each literal pool next to
    the code that uses it instead of collecting them into distant .literal.*
    sections, so the distance stops depending on how large main.cpp has grown.
    Costs a little .text padding; buys headroom for the header-only design.
    """
    try:
        from esphome.components.esp32 import get_esp32_variant
    except ImportError:
        return  # not an ESP32 build; nothing to do
    try:
        variant = get_esp32_variant()
    except Exception:  # noqa: BLE001 - variant is unavailable outside an esp32 build
        return
    if variant in _XTENSA_VARIANTS:
        cg.add_build_flag("-mtext-section-literals")


CONFIG_SCHEMA = cv.Schema(
    {
        cv.Optional(CONF_ACTION_RESPONSES, default=True): cv.boolean,
        # Largest request body the config API will read. The default covers every
        # shipping profile - the widest (20 slots, 8 subpage chunks) tops out
        # around 20 KB - and is here as an escape hatch, not a per-device knob.
        # See the ESPCONTROL_CONFIG_API_MAX_BODY comment in config_api.h.
        cv.Optional(CONF_CONFIG_API_MAX_BODY, default=32768): cv.int_range(
            min=1024, max=131072
        ),
    }
)


async def to_code(config):
    comp_dir = os.path.dirname(os.path.abspath(__file__))
    cg.add_build_flag(f"-I{comp_dir}")
    _add_xtensa_literal_flag()
    cg.add_global(cg.RawStatement('#include "clock_bar.h"'), prepend=True)
    cg.add_global(cg.RawStatement('#include "backlight.h"'), prepend=True)
    # config_api.h is NOT added as a global include: ESPHome already copies every
    # component header into the build tree and includes it from src/esphome.h.
    # Adding it here too would include it a second time via the -I source path
    # above, which is a different file path and so defeats #pragma once.
    cg.add_define(
        "ESPCONTROL_CONFIG_API_MAX_BODY", config[CONF_CONFIG_API_MAX_BODY]
    )
    if config[CONF_ACTION_RESPONSES]:
        cg.add_define("USE_API_HOMEASSISTANT_ACTION_RESPONSES")
        cg.add_define("USE_API_HOMEASSISTANT_ACTION_RESPONSES_JSON")

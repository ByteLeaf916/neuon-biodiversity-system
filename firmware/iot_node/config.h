#pragma once
// config.h - all settings for the node. Normally only this file needs editing.
// Sensors: DHT11, 3 x LDR, soil moisture, raindrop (DO pin), MPU6050.

// Wi-Fi and MQTT broker settings and credentials are NOT stored in this file.
// Copy secrets.example.h to secrets.h (ignored by git) and fill it in. It defines:
//   WIFI_SSID, WIFI_PASSWORD (2.4 GHz only; university Wi-Fi blocks the broker, use a hotspot)
//   MQTT_HOST, MQTT_PORT (the laptop running Mosquitto, same network as the ESP32)
//   MQTT_USER, MQTT_PASSWORD (broker login for this node; see backend/docs/camera-alert-contract.md)
#include "secrets.h"
#include "mqtt_ca_cert.h"

#define DEVICE_ID        "node-001"      // must be different on every node
#define FW_VERSION       "2.5.1-tls"
#define SCHEMA_VERSION   2               // telemetry message format version

// Topics
#define TOPIC_BASE       "niah/devices/" DEVICE_ID
#define TOPIC_TELEMETRY  TOPIC_BASE "/telemetry"  // readings + events
#define TOPIC_STATUS     TOPIC_BASE "/status"     // online / offline (retained)
#define TOPIC_CMD        TOPIC_BASE "/cmd"        // commands to the node

// MPU6050 on/off (false = run without it)
#define USE_MPU6050      true

// Pins
#define PIN_I2C_SDA      21   // MPU6050
#define PIN_I2C_SCL      22   // MPU6050
#define PIN_DHT          4
#define PIN_LDR1         34
#define PIN_LDR2         36   // VP
#define PIN_LDR3         39   // VN
#define PIN_SOIL         32
#define PIN_RAIN         35   // rain module DO, LOW = wet
#define PIN_BUZZER       25
#define PIN_LED_GREEN    26
#define PIN_LED_RED      27

// Reading interval (events are always sent straight away)
#define DEMO_MODE              true     // true = every 10 s for demos
#if DEMO_MODE
  #define SAMPLE_INTERVAL_MS    10000UL  // 10 s
#else
  #define SAMPLE_INTERVAL_MS   900000UL  // 15 min
#endif

// Timing
#define EVENT_COOLDOWN_MS      3000UL  // min gap between repeated jolt / tilt messages
#define LDR_SAMPLE_MS           200UL  // light check rate
#define RAIN_SAMPLE_MS          500UL  // rain check rate

// Light (each LDR is compared with its own learned normal level)
// Calibration: covered 0-5 %, torch at demo distance 141-193 % of normal
#define LDR_COVER_FRAC         0.52f   // below 52 % ...
#define LDR_COVER_HOLD_MS      2000UL  // ... for 2 s = covered
#define LDR_COVER_CLEAR        0.70f   // above 70 % = uncovered
#define LDR_BRIGHT_FRAC        1.20f   // above 120 % ...
#define LDR_BRIGHT_HOLD_MS     1000UL  // ... for 1 s = torch
#define LDR_BRIGHT_CLEAR       1.10f   // below 110 % = torch gone
#define LDR_BRIGHT_CAP         3900    // max raw value needed for "bright"
#define LDR_MIN_NORMAL         150     // normal below this = night
#define LDR_NORM_ALPHA         0.003f  // how fast normal follows slow changes
#define LDR_BRIGHT_ADAPT_MS    600000UL // bright for 10 min = new normal

// Night rule (dark room: 0, torch: 2490-3035)
#define NIGHT_LIGHT_ABOVE_RAW  1245    // above this at night = light at the plant
#define NIGHT_LIGHT_CLEAR_RAW   622    // below this = dark again
#define NIGHT_HOLD_MS          1000UL  // must last 1 s (ignores flashes)

// MPU6050 (still 0.6, light tap 2.2, knock 5.7, bump 13.9, tilt on purpose 37.6 deg)
#define IMU_SAMPLE_MS            50UL  // 20 readings a second
#define JOLT_THRESHOLD_MS2      4.0f   // m/s^2 from gravity = jolt (light taps ignored)
#define TILT_ALERT_DEG         30.0f   // degrees from installed position = tilt
#define TILT_HOLD_MS           1000UL  // tilt must last 1 s

// Soil (lower = wetter; to be updated after recalibration)
#define SOIL_DRY_RAW           3400
#define SOIL_WET_RAW           2700

// Rain (blue dial on the module sets how wet counts as rain)
//#define RAIN_CONFIRM_SAMPLES      2    // 2 checks in a row before changing state
// Rain (analog: lower reading = wetter; set from your dry and wet readings)
#define RAIN_WET_BELOW         1000   // below this = wet
#define RAIN_DRY_ABOVE         1100   // above this = dry again
#define RAIN_CONFIRM_SAMPLES      2   // 2 checks in a row before changing state

// Local alert (buzzer + red LED)
#define ALERT_HOLD_MS         10000UL  // stays on 10 s after the last trigger
#define ALERT_MUTE_MS         30000UL  // "silence" mutes it for 30 s
#define ALERT_ON_LIGHT         true    // also alert on covered / torch / light at night
#define BUZZER_PASSIVE         true   // false = active buzzer, true = passive piezo

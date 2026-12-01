/*
  IoT sensor node - Smart Ground-Truthing (NodeMCU ESP32)
  Sensors: DHT11, 3 x LDR, soil moisture, raindrop (AO, analog), MPU6050.

  Sends a JSON reading over MQTT every SAMPLE_INTERVAL_MS, and straight away on an event:
    light_covered, light_bright, light_at_night, light_clear,
    rain_start, rain_stop, jolt, tilt
  Commands on the cmd topic: silence, test_alert, calibrate, alarm

  Libraries: MQTT (Joel Gaehwiler), ArduinoJson v7, DHT sensor library (Adafruit),
             Adafruit MPU6050
  Board: ESP32 Dev Module. Keep iot_node.ino and config.h in a folder named iot_node.
*/

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <MQTT.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <math.h>
#include <time.h>
#include "config.h"
#if __has_include(<esp_random.h>)
  #include <esp_random.h>
#else
  #include <esp_system.h>
#endif
#if USE_MPU6050
  #include <Wire.h>
  #include <Adafruit_MPU6050.h>
  #include <Adafruit_Sensor.h>
#endif

// LDR rules: each LDR learns its own normal level and is judged against it
enum LdrState : uint8_t { LDR_NORMAL = 0, LDR_COVERED = 1, LDR_BRIGHT = 2, LDR_NIGHT_LIGHT = 3 };
enum LdrChange : uint8_t { LDR_NO_CHANGE = 0, LDR_WENT_COVERED, LDR_WENT_BRIGHT, LDR_WENT_NORMAL, LDR_WENT_NIGHT_LIGHT };

struct LdrTracker {
  float norm = 0;                 // learned normal level
  LdrState state = LDR_NORMAL;
  LdrState cand = LDR_NORMAL;     // state waiting to be confirmed
  uint32_t candSince = 0;
  uint32_t stateSince = 0;
  int pct = 100;                  // reading as % of normal

  void reset(float level) {
    norm = level;
    state = cand = LDR_NORMAL;
    candSince = stateSince = 0;
    pct = 100;
  }

  // false = too dark, night rule is used instead
  bool active() const { return norm >= LDR_MIN_NORMAL; }

  LdrChange update(int v, uint32_t now) {
    float n = norm < 1.0f ? 1.0f : norm;
    float p = 100.0f * (float)v / n;
    pct = (int)(p > 9999.0f ? 9999.0f : p + 0.5f);

    float brightAbove = norm * LDR_BRIGHT_FRAC;
    if (brightAbove > LDR_BRIGHT_CAP) brightAbove = LDR_BRIGHT_CAP;

    if (state == LDR_NORMAL) {
      LdrState want = LDR_NORMAL;
      if (active()) {
        if ((float)v < norm * LDR_COVER_FRAC) want = LDR_COVERED;
        else if ((float)v > brightAbove) want = LDR_BRIGHT;
      } else if (v > NIGHT_LIGHT_ABOVE_RAW) {
        want = LDR_NIGHT_LIGHT;                       // light at night
      }
      if (want == LDR_NORMAL) {                       // keep learning normal
        cand = LDR_NORMAL;
        norm += ((float)v - norm) * LDR_NORM_ALPHA;
        return LDR_NO_CHANGE;
      }
      if (cand != want) {                             // start timing
        cand = want;
        candSince = now;
        return LDR_NO_CHANGE;
      }
      uint32_t hold = (want == LDR_COVERED) ? LDR_COVER_HOLD_MS
                    : (want == LDR_BRIGHT) ? LDR_BRIGHT_HOLD_MS : NIGHT_HOLD_MS;
      if ((uint32_t)(now - candSince) >= hold) {      // held long enough
        state = want;
        stateSince = now;
        if (want == LDR_COVERED) return LDR_WENT_COVERED;
        if (want == LDR_BRIGHT) return LDR_WENT_BRIGHT;
        return LDR_WENT_NIGHT_LIGHT;
      }
      return LDR_NO_CHANGE;
    }

    if (state == LDR_COVERED) {
      if ((float)v > norm * LDR_COVER_CLEAR) {
        state = cand = LDR_NORMAL;
        return LDR_WENT_NORMAL;
      }
      return LDR_NO_CHANGE;
    }

    if (state == LDR_NIGHT_LIGHT) {
      if (v < NIGHT_LIGHT_CLEAR_RAW) {                // dark again
        state = cand = LDR_NORMAL;
        return LDR_WENT_NORMAL;
      }
      if ((uint32_t)(now - stateSince) >= LDR_BRIGHT_ADAPT_MS) {   // lit for 10 min: new normal
        norm = (float)v;
        state = cand = LDR_NORMAL;
        return LDR_WENT_NORMAL;
      }
      return LDR_NO_CHANGE;
    }

    // LDR_BRIGHT
    float clearBelow = norm * LDR_BRIGHT_CLEAR;
    if (clearBelow > brightAbove * 0.92f) clearBelow = brightAbove * 0.92f;   // keep a gap below bright
    if ((float)v < clearBelow) {
      state = cand = LDR_NORMAL;
      return LDR_WENT_NORMAL;
    }
    if ((uint32_t)(now - stateSince) >= LDR_BRIGHT_ADAPT_MS) {   // bright for 10 min: new normal
      norm = (float)v;
      state = cand = LDR_NORMAL;
      return LDR_WENT_NORMAL;
    }
    return LDR_NO_CHANGE;
  }
};

// Rain rule: state changes after RAIN_CONFIRM_SAMPLES matching checks
struct RainTracker {
  bool wet = false;
  uint8_t count = 0;

  // returns +1 = became wet, -1 = became dry, 0 = no change
  int update(bool wetNow) {
    bool want = wetNow;
    if (want == wet) { count = 0; return 0; }
    if (++count >= RAIN_CONFIRM_SAMPLES) {
      wet = want;
      count = 0;
      return wet ? 1 : -1;
    }
    return 0;
  }
};

// Globals
WiFiClientSecure net;
MQTTClient mqtt(1024);
DHT dht(PIN_DHT, DHT11);
bool clockSyncStarted = false;

// one bit per event; EVENT_NAMES must match the bit order
enum : uint16_t { EV_COVER = 1, EV_BRIGHT = 2, EV_CLEAR = 4, EV_RAIN_ON = 8, EV_RAIN_OFF = 16,
                  EV_JOLT = 32, EV_TILT = 64, EV_NIGHT = 128 };
static const int NUM_EVENTS = 8;
static const char *EVENT_NAMES[NUM_EVENTS] = {"light_covered", "light_bright", "light_clear",
                                              "rain_start", "rain_stop", "jolt", "tilt", "light_at_night"};
static const char *STATE_NAMES[4] = {"normal", "covered", "bright", "night_light"};
static const int LDR_PINS[3] = {PIN_LDR1, PIN_LDR2, PIN_LDR3};

// latest readings
float g_tempC = NAN, g_hum = NAN;
int g_soilRaw = 0;
int g_rainRaw = 0;                // rain plate, lower = wetter
int g_ldrRaw[3] = {0, 0, 0};

LdrTracker ldr[3];
RainTracker rain;

#if USE_MPU6050
Adafruit_MPU6050 mpu;
bool imuOk = false;
float baseX = 0, baseY = 0, baseZ = 1;    // installed "down" direction
float smX = 0, smY = 0, smZ = 9.81f;      // smoothed acceleration
float tiltDeg = 0, joltPeak = 0;
uint32_t tiltSince = 0, lastImuMs = 0, lastImuTry = 0;
bool tilting = false;
#endif

// events and alert
uint16_t pendingEvents = 0;
uint32_t lastEventMs[NUM_EVENTS] = {0, 0, 0, 0, 0, 0, 0, 0};
uint32_t alertUntil = 0, muteUntil = 0;
bool sendNow = false;          // send a reading as soon as possible
bool recalPending = false;     // "calibrate" command received

// timers
uint32_t lastSample = 0, lastWifiTry = 0, lastMqttTry = 0;
uint32_t lastLdrMs = 0, lastRainMs = 0, seqNo = 0, bootMs = 0;

// Buzzer
void buzzerBegin() {
#if BUZZER_PASSIVE
  #if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
    ledcAttach(PIN_BUZZER, 2000, 8);
  #else
    ledcSetup(0, 2000, 8);
    ledcAttachPin(PIN_BUZZER, 0);
  #endif
#else
  pinMode(PIN_BUZZER, OUTPUT);
  digitalWrite(PIN_BUZZER, LOW);
#endif
}

void buzzerSet(bool on) {
#if BUZZER_PASSIVE
  #if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
    ledcWrite(PIN_BUZZER, on ? 128 : 0);
  #else
    ledcWrite(0, on ? 128 : 0);
  #endif
#else
  digitalWrite(PIN_BUZZER, on ? HIGH : LOW);
#endif
}

// Helpers
// average of n analog readings; first 2 are thrown away (ADC settles after switching pins)
int readAvg(int pin, int n = 16) {
  analogRead(pin);
  analogRead(pin);
  long sum = 0;
  for (int i = 0; i < n; i++) sum += analogRead(pin);
  return (int)(sum / n);
}

float r1(float v) { return roundf(v * 10.0f) / 10.0f; }   // 1 decimal place

// new random UUID (version 4) from the ESP32 hardware random generator
void newUuid(char *out) {                 // out must hold 37 chars
  uint8_t b[16];
  for (int i = 0; i < 16; i += 4) {
    uint32_t r = esp_random();
    memcpy(b + i, &r, 4);
  }
  b[6] = (b[6] & 0x0F) | 0x40;            // version 4
  b[8] = (b[8] & 0x3F) | 0x80;            // standard variant
  snprintf(out, 37, "%02x%02x%02x%02x-%02x%02x-%02x%02x-%02x%02x-%02x%02x%02x%02x%02x%02x",
           b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7],
           b[8], b[9], b[10], b[11], b[12], b[13], b[14], b[15]);
}

bool isAlertActive() { return (int32_t)(alertUntil - millis()) > 0; }

// MPU6050
#if USE_MPU6050
// save the current position as the installed position
void calibrateImu() {
  if (!imuOk) return;
  float sx = 0, sy = 0, sz = 0;
  const int N = 30;
  for (int i = 0; i < N; i++) {
    sensors_event_t a, g, t;
    mpu.getEvent(&a, &g, &t);
    sx += a.acceleration.x; sy += a.acceleration.y; sz += a.acceleration.z;
    delay(20);
  }
  sx /= N; sy /= N; sz /= N;
  float m = sqrtf(sx * sx + sy * sy + sz * sz);
  if (m < 1.0f) return;                  // bad reading, keep the old one
  baseX = sx / m; baseY = sy / m; baseZ = sz / m;
  smX = sx; smY = sy; smZ = sz;
  tiltDeg = 0; joltPeak = 0; tilting = false;
  Serial.println("IMU baseline set (current position = installed position).");
}

bool startImu() {
  if (!mpu.begin()) return false;
  mpu.setAccelerometerRange(MPU6050_RANGE_8_G);
  mpu.setFilterBandwidth(MPU6050_BAND_21_HZ);
  imuOk = true;
  delay(200);
  calibrateImu();
  return true;
}

void sampleImu() {
  uint32_t now = millis();
  if (!imuOk) {
    if (now - lastImuTry > 30000UL) {     // not found: retry every 30 s
      lastImuTry = now;
      if (startImu()) Serial.println("MPU6050 found.");
    }
    return;
  }
  if (now - lastImuMs < IMU_SAMPLE_MS) return;
  lastImuMs = now;

  sensors_event_t a, g, t;
  mpu.getEvent(&a, &g, &t);
  float ax = a.acceleration.x, ay = a.acceleration.y, az = a.acceleration.z;

  // jolt = difference from normal gravity
  float mag = sqrtf(ax * ax + ay * ay + az * az);
  float dev = fabsf(mag - 9.81f);
  if (dev > joltPeak) joltPeak = dev;
  if (dev > JOLT_THRESHOLD_MS2) pendingEvents |= EV_JOLT;

  // tilt = angle from the installed position
  smX = smX * 0.8f + ax * 0.2f;
  smY = smY * 0.8f + ay * 0.2f;
  smZ = smZ * 0.8f + az * 0.2f;
  float sm = sqrtf(smX * smX + smY * smY + smZ * smZ);
  if (sm > 1.0f) {
    float d = (smX * baseX + smY * baseY + smZ * baseZ) / sm;
    d = constrain(d, -1.0f, 1.0f);
    tiltDeg = acosf(d) * 57.29578f;
  }
  if (tiltDeg > TILT_ALERT_DEG) {
    if (!tilting) { tilting = true; tiltSince = now; }
    else if (now - tiltSince >= TILT_HOLD_MS) pendingEvents |= EV_TILT;
  } else {
    tilting = false;
  }
}
#endif

// Light
// learn each LDR's normal level (about 1 s)
void learnLight() {
  long sum[3] = {0, 0, 0};
  const int N = 10;
  for (int k = 0; k < N; k++) {
    for (int i = 0; i < 3; i++) sum[i] += readAvg(LDR_PINS[i], 8);
    delay(100);
  }
  for (int i = 0; i < 3; i++) {
    int level = (int)(sum[i] / N);
    ldr[i].reset((float)level);
    g_ldrRaw[i] = level;
  }
  Serial.print("Normal light level:  LDR1 = ");
  Serial.print(ldr[0].norm, 0);
  Serial.print("   LDR2 = ");
  Serial.print(ldr[1].norm, 0);
  Serial.print("   LDR3 = ");
  Serial.println(ldr[2].norm, 0);
  if (!ldr[0].active() || !ldr[1].active() || !ldr[2].active()) {
    Serial.println("   (an LDR reads very dark: covered/torch events stay off for it until it sees light)");
  }
}

void sampleLight() {
  uint32_t now = millis();
  if (now - lastLdrMs < LDR_SAMPLE_MS) return;
  lastLdrMs = now;

  bool wentNormal = false;
  for (int i = 0; i < 3; i++) {
    int v = readAvg(LDR_PINS[i], 8);
    g_ldrRaw[i] = v;
    switch (ldr[i].update(v, now)) {
      case LDR_WENT_COVERED: pendingEvents |= EV_COVER;  break;
      case LDR_WENT_BRIGHT:  pendingEvents |= EV_BRIGHT; break;
      case LDR_WENT_NIGHT_LIGHT: pendingEvents |= EV_NIGHT; break;
      case LDR_WENT_NORMAL:  wentNormal = true;          break;
      default: break;
    }
  }
  bool allNormal = (ldr[0].state == LDR_NORMAL && ldr[1].state == LDR_NORMAL && ldr[2].state == LDR_NORMAL);
  if (wentNormal && allNormal) pendingEvents |= EV_CLEAR;
}

// Rain (analog: lower reading = wetter)
void sampleRain() {
  uint32_t now = millis();
  if (now - lastRainMs < RAIN_SAMPLE_MS) return;
  lastRainMs = now;
  g_rainRaw = readAvg(PIN_RAIN, 8);
  // two thresholds so it doesn't flicker between wet and dry
  bool wetNow = rain.wet ? (g_rainRaw < RAIN_DRY_ABOVE) : (g_rainRaw < RAIN_WET_BELOW);
  int change = rain.update(wetNow);
  if (change > 0) pendingEvents |= EV_RAIN_ON;
  else if (change < 0) pendingEvents |= EV_RAIN_OFF;
}

// Slow sensors (read only when a periodic reading is sent)
void sampleSlow() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  g_tempC = isnan(t) ? NAN : t;                  // failed read is sent as null
  g_hum = isnan(h) ? NAN : h;
  g_soilRaw = readAvg(PIN_SOIL, 32);
}

// MQTT
void publishStatus(const char *state) {
  char buf[96];
  snprintf(buf, sizeof(buf), "{\"device_id\":\"%s\",\"status\":\"%s\",\"fw\":\"%s\"}", DEVICE_ID, state, FW_VERSION);
  mqtt.publish(TOPIC_STATUS, buf, true, 1);
}

void publishReading(const char *eventName, bool periodic) {
  JsonDocument doc;
  char uuid[37];
  newUuid(uuid);
  doc["schema_version"] = SCHEMA_VERSION;
  doc["message_id"] = uuid;                      // unique per message (backend uses it to drop duplicates)
  doc["device_id"] = DEVICE_ID;
  doc["seq"] = ++seqNo;
  doc["event"] = eventName;                      // "periodic" or an event name
  doc["uptime_s"] = (millis() - bootMs) / 1000UL;
  doc["rssi"] = WiFi.RSSI();

  if (isnan(g_tempC)) doc["temp_c"] = nullptr; else doc["temp_c"] = r1(g_tempC);
  if (isnan(g_hum)) doc["humidity"] = nullptr; else doc["humidity"] = r1(g_hum);

  doc["ldr1"] = g_ldrRaw[0];
  doc["ldr2"] = g_ldrRaw[1];
  doc["ldr3"] = g_ldrRaw[2];
  doc["ldr1_pct"] = ldr[0].pct;                  // % of normal
  doc["ldr2_pct"] = ldr[1].pct;
  doc["ldr3_pct"] = ldr[2].pct;
  doc["ldr1_state"] = STATE_NAMES[ldr[0].state];
  doc["ldr2_state"] = STATE_NAMES[ldr[1].state];
  doc["ldr3_state"] = STATE_NAMES[ldr[2].state];
  doc["light_max"] = max(g_ldrRaw[0], max(g_ldrRaw[1], g_ldrRaw[2]));

#if USE_MPU6050
  doc["imu_ok"] = imuOk;
  if (imuOk) {
    doc["tilt_deg"] = r1(tiltDeg);
    doc["jolt_peak"] = r1(joltPeak);
  } else {
    doc["tilt_deg"] = nullptr;
    doc["jolt_peak"] = nullptr;
  }
#endif

  doc["soil_raw"] = g_soilRaw;
  doc["soil_pct"] = (int)constrain(map(g_soilRaw, SOIL_DRY_RAW, SOIL_WET_RAW, 0, 100), 0, 100);
  doc["rain_raw"] = g_rainRaw;                   // lower = wetter
  doc["raining"] = rain.wet;

  doc["local_alert"] = isAlertActive();

  char buf[900];
  size_t n = serializeJson(doc, buf, sizeof(buf));
  Serial.print("-> ");
  Serial.println(buf);

  if (mqtt.connected()) {
    if (!mqtt.publish(TOPIC_TELEMETRY, buf, (int)n, false, 1)) {
      Serial.println("   publish failed");
    }
  } else {
    Serial.println("   (MQTT offline - not sent)");
  }

#if USE_MPU6050
  if (periodic) joltPeak = 0;                     // jolt_peak = biggest since last periodic
#endif
}

// commands: plain text or {"cmd":"..."}
void onMqttMessage(String &topic, String &payload) {
  Serial.print("<- cmd: ");
  Serial.println(payload);
  String cmd = payload;
  JsonDocument doc;
  if (deserializeJson(doc, payload) == DeserializationError::Ok && doc["cmd"].is<const char *>()) {
    cmd = doc["cmd"].as<String>();
  }
  cmd.trim();
  if (cmd == "silence") {
    alertUntil = 0;
    muteUntil = millis() + ALERT_MUTE_MS;
  } else if (cmd == "test_alert") {
    alertUntil = millis() + 3000UL;
  } else if (cmd == "alarm") {                    // from the camera: same alarm as a node event
    if ((int32_t)(muteUntil - millis()) <= 0) alertUntil = millis() + ALERT_HOLD_MS;
  } else if (cmd == "calibrate") {
    recalPending = true;                          // done in loop()
  }
}

void connectMqtt() {
  mqtt.setWill(TOPIC_STATUS, "{\"device_id\":\"" DEVICE_ID "\",\"status\":\"offline\"}", true, 1);
  Serial.print("Connecting to MQTT broker... ");
  if (mqtt.connect(DEVICE_ID, MQTT_USER, MQTT_PASSWORD)) {
    Serial.println("connected.");
    mqtt.subscribe(TOPIC_CMD, 1);
    publishStatus("online");
    sendNow = true;                               // first reading right away
  } else {
    Serial.print("failed (error ");
    Serial.print((int)mqtt.lastError());
    Serial.println(").");
  }
}

// reconnect Wi-Fi every 20 s and MQTT every 5 s if lost
void maintainConnections() {
  uint32_t now = millis();
  if (WiFi.status() != WL_CONNECTED) {
    if (lastWifiTry == 0 || now - lastWifiTry > 20000UL) {
      lastWifiTry = now;
      Serial.println("Connecting to Wi-Fi...");
      WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    }
    return;
  }
  // Certificate validity cannot be checked until the ESP32 has a real UTC clock.
  if (time(nullptr) < 1700000000) {
    if (!clockSyncStarted) {
      Serial.println("Synchronizing clock for MQTT TLS...");
      configTime(0, 0, "pool.ntp.org", "time.nist.gov");
      clockSyncStarted = true;
    }
    return;
  }
  if (!mqtt.connected() && (lastMqttTry == 0 || now - lastMqttTry > 5000UL)) {
    lastMqttTry = now;
    connectMqtt();
  }
}

// Events and outputs
void handleEvents() {
  if (!pendingEvents) return;
  uint32_t now = millis();
  for (int i = 0; i < NUM_EVENTS; i++) {
    uint16_t bit = 1 << i;
    if (!(pendingEvents & bit)) continue;
    pendingEvents &= ~bit;

    bool alertWorthy = (bit == EV_JOLT) || (bit == EV_TILT) ||
                       (ALERT_ON_LIGHT && (bit == EV_COVER || bit == EV_BRIGHT || bit == EV_NIGHT));
    if (alertWorthy && (int32_t)(muteUntil - now) <= 0) alertUntil = now + ALERT_HOLD_MS;

    // jolt / tilt: limit repeated messages
    if (bit == EV_JOLT || bit == EV_TILT) {
      if (lastEventMs[i] != 0 && now - lastEventMs[i] < EVENT_COOLDOWN_MS) continue;
      lastEventMs[i] = now;
    }
    publishReading(EVENT_NAMES[i], false);
  }
}

void updateOutputs() {
  uint32_t now = millis();
  bool alertOn = isAlertActive();
  buzzerSet(alertOn && ((now / 250) % 2 == 0));
  digitalWrite(PIN_LED_RED, alertOn ? HIGH : LOW);
  if (mqtt.connected()) digitalWrite(PIN_LED_GREEN, HIGH);                       // solid = connected
  else digitalWrite(PIN_LED_GREEN, ((now / 500) % 2 == 0) ? HIGH : LOW);          // blinking = not connected
}

// Setup / loop
void setup() {
  Serial.begin(115200);
  delay(300);
  bootMs = millis();
  Serial.println();
  Serial.println("IoT node " DEVICE_ID " starting, firmware " FW_VERSION);

  pinMode(PIN_LED_GREEN, OUTPUT);
  pinMode(PIN_LED_RED, OUTPUT);
  buzzerBegin();

  // self-test: both LEDs + a beep
  digitalWrite(PIN_LED_GREEN, HIGH); digitalWrite(PIN_LED_RED, HIGH);
  buzzerSet(true); delay(150); buzzerSet(false);
  delay(250);
  digitalWrite(PIN_LED_GREEN, LOW); digitalWrite(PIN_LED_RED, LOW);

  dht.begin();
#if USE_MPU6050
  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  if (startImu()) Serial.println("MPU6050 found.");
  else Serial.println("MPU6050 not found - continuing without it (will retry).");
#else
  Serial.println("MPU6050 is switched off (USE_MPU6050 is false in config.h).");
#endif

  WiFi.mode(WIFI_STA);
  net.setCACert(MQTT_CA_CERT);
  mqtt.begin(MQTT_HOST, MQTT_PORT, net);
  mqtt.setKeepAlive(30);
  mqtt.setTimeout(5000);
  mqtt.onMessage(onMqttMessage);

  Serial.println("Keep the LDRs uncovered and untorched for a second: learning normal light...");
  learnLight();
  sampleSlow();
  lastSample = millis();
  Serial.println("Running.");
}

void loop() {
  maintainConnections();
  mqtt.loop();

  sampleLight();                                  // no delay() in loop on purpose
  sampleRain();
#if USE_MPU6050
  sampleImu();
#endif

  if (recalPending) {
    recalPending = false;
    learnLight();
#if USE_MPU6050
    calibrateImu();
#endif
  }

  uint32_t now = millis();
  if (sendNow || now - lastSample >= SAMPLE_INTERVAL_MS) {
    sendNow = false;
    lastSample = now;
    sampleSlow();
    publishReading("periodic", true);
  }

  handleEvents();
  updateOutputs();
}

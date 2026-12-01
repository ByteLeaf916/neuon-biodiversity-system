# Hardware MQTT contract v2

This contract is based on Hadeil's `iot_node` firmware 2.4.1. The backend implementation is ready for this envelope, but physical ESP32 verification remains pending. Sensor thresholds stay firmware-owned and are not duplicated in the backend.

## Telemetry topic and delivery

- Topic: `niah/devices/<deviceId>/telemetry`
- QoS: 1
- Retained: false
- Device ID: case-sensitive ASCII letters, digits, and hyphens; 1–64 characters
- Maximum MQTT payload: 100 KB
- The topic device ID is authoritative. The payload `device_id` must match it exactly.
- Broker credentials and ACLs must restrict each node to its own topics.

The default backend subscription is `niah/devices/+/telemetry`. The parser temporarily recognizes the legacy `devices/<deviceId>/telemetry` namespace for version-one rollout compatibility.

## Required payload

```json
{
  "schema_version": 2,
  "message_id": "550e8400-e29b-41d4-a716-446655440000",
  "device_id": "node-001",
  "seq": 42,
  "event": "periodic",
  "uptime_s": 3600,
  "rssi": -58,
  "temp_c": 28.4,
  "humidity": 76.0,
  "ldr1": 1262,
  "ldr2": 1336,
  "ldr3": 1860,
  "ldr1_pct": 100,
  "ldr2_pct": 99,
  "ldr3_pct": 101,
  "ldr1_state": "normal",
  "ldr2_state": "normal",
  "ldr3_state": "normal",
  "light_max": 1860,
  "imu_ok": true,
  "tilt_deg": 0.4,
  "jolt_peak": 0.6,
  "soil_raw": 3050,
  "soil_pct": 50,
  "raining": false,
  "local_alert": false
}
```

Exactly these fields are accepted. `message_id` must be an RFC-variant UUID version 1–8 and unique per device message. The existing reboot-resetting `seq` value does not replace it.

`rain_raw` is optional (integer 0 to 4095, lower is wetter). Firmware 2.5.0 with the analog rain input sends it even though its integration notes say it was removed; it is validated and stored as a nullable column (migration `20261114000200-add-rain-raw`). Any other extra field is still rejected.

`event` accepts `periodic`, `light_covered`, `light_bright`, `light_at_night`, `light_clear`, `rain_start`, `rain_stop`, `jolt`, or `tilt`. Light states accept `normal`, `covered`, `bright`, or `night_light`.

Raw light and soil values are integers from 0 through 4095. Soil percentage and humidity are 0 through 100. Light percentages allow 0 through 1000 because they are relative to a learned baseline and may exceed 100. RSSI is an integer from -127 through 0. Tilt is 0 through 180 degrees and jolt is non-negative.

Failed DHT values may be null. When `imu_ok` is false, `tilt_deg` and `jolt_peak` must both be null; when true, both must be finite numbers.

## Time and persistence

The firmware has no real-time clock and sends no observation timestamp. The backend stores `observed_at` as null and assigns `received_at` from its own clock immediately before insertion. This is receipt time, not proof of when the physical observation occurred.

Unique `(device_id, message_id)` handles QoS 1 duplicates and races. An identical normalized replay returns duplicate without inserting. Reuse with changed content is rejected as `MESSAGE_CONFLICT`. Database failures are logged without payloads or credentials and are not automatically retried.

## Outside this ingestion slice

Firmware status on `niah/devices/<id>/status` and commands on `niah/devices/<id>/cmd` are not consumed or published by the backend yet. Do not enable remote commands until authorization, auditing, and an explicit command API are agreed. Alerts and Socket.IO event contracts also remain future work.

The migration `20261029000100-add-hardware-telemetry-fields.js` must be applied before version-two ingestion. Its rollback restores version-one non-null columns and therefore requires coordination if version-two rows containing null sensor or observation values exist.

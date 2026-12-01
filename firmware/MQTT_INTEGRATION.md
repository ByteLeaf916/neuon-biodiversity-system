# IoT Node – MQTT Integration Notes

Firmware: `iot_node.ino` + `config.h` (version 2.5.0), NodeMCU ESP32, Arduino IDE.
Sensor thresholds in `config.h` are from the first calibration and will be updated later;
the topics and message format below will not change because of that.

**New in 2.5.0:** every telemetry message now starts with `schema_version` (2) and `message_id`
(a new random UUID for each message). Use `message_id` to drop duplicate deliveries.

**Changes since 2.2.0** (please update the backend/dashboard if you already use these fields):
- The sound sensor was removed: the field `sound_pp` and the event `noise` no longer exist.
- The rain sensor now uses its digital output, so `rain_raw` no longer exists; use `raining` (true/false).
- The MPU6050 is now switched on: `imu_ok`, `tilt_deg`, `jolt_peak` and the events `jolt` and `tilt` are now sent.

## Connection

| Setting | Value |
|---|---|
| Protocol | MQTT 3.1.1 over TCP (library: arduino-mqtt by Joel Gaehwiler) |
| Broker | `MQTT_HOST`, `MQTT_PORT` in `secrets.h` (TLS proof port 18884) |
| Client ID | the node's `DEVICE_ID`, e.g. `node-001` (must be unique per node) |
| Username / password | `MQTT_USER` / `MQTT_PASSWORD` in `config.h` (sent on connect; ignored if the broker allows anonymous) |
| Keep-alive | 30 s (broker marks the node offline about 45 s after it disappears) |
| Reconnect | Wi-Fi retried every 20 s, MQTT every 5 s |

## Topics

`<id>` = the node's `DEVICE_ID`.

| Topic | Direction | QoS | Retained | Content |
|---|---|---|---|---|
| `niah/devices/<id>/telemetry` | node → broker | 1 | no | JSON reading (periodic or event), see below |
| `niah/devices/<id>/status` | node → broker | 1 | yes | `{"device_id":"node-001","status":"online","fw":"2.5.0"}` on connect |
| `niah/devices/<id>/status` (last will) | broker | 1 | yes | `{"device_id":"node-001","status":"offline"}` if the node drops off |
| `niah/devices/<id>/cmd` | backend → node | 1 | no | command, see below |

To receive every node with one subscription:
`niah/devices/+/telemetry` and `niah/devices/+/status`.

## When messages are sent

- **Periodic reading:** every 15 minutes (`SAMPLE_INTERVAL_MS`). With `DEMO_MODE true` in `config.h` it is every 10 seconds.
  A periodic reading is also sent straight after every (re)connect.
- **Event reading:** sent immediately when something happens (same JSON, `event` set to the event name).
  `jolt` and `tilt` repeat at most every 3 s while they last.

## Telemetry JSON

Example (periodic):

```json
{"schema_version":2,"message_id":"aa8e1631-79a9-4f13-9ccc-b66577a65a54",
 "device_id":"node-001","seq":42,"event":"periodic","uptime_s":3600,"rssi":-58,
 "temp_c":28.4,"humidity":76.0,
 "ldr1":1262,"ldr2":1336,"ldr3":1860,"ldr1_pct":100,"ldr2_pct":99,"ldr3_pct":101,
 "ldr1_state":"normal","ldr2_state":"normal","ldr3_state":"normal","light_max":1860,
 "imu_ok":true,"tilt_deg":0.4,"jolt_peak":0.6,
 "soil_raw":3050,"soil_pct":50,"raining":false,"local_alert":false}
```

| Field | Type | Meaning |
|---|---|---|
| `schema_version` | int | message format version, currently 2 |
| `message_id` | string | random UUID (version 4), different for every message; a QoS 1 redelivery of the same message keeps the same ID |
| `device_id` | string | node ID |
| `seq` | int | message counter, restarts at 1 when the node reboots |
| `event` | string | `periodic` or an event name (list below) |
| `uptime_s` | int | seconds since the node started |
| `rssi` | int | Wi-Fi signal strength, dBm |
| `temp_c` | float or null | air temperature, °C (DHT11); null if the read failed |
| `humidity` | float or null | relative humidity, % (DHT11); null if the read failed |
| `ldr1`, `ldr2`, `ldr3` | int | raw light, 0 (dark) to 4095 (bright) |
| `ldr1_pct` … `ldr3_pct` | int | reading as % of that LDR's own learned normal level |
| `ldr1_state` … `ldr3_state` | string | `normal`, `covered`, `bright` or `night_light` |
| `light_max` | int | highest of the three raw LDR values |
| `soil_raw` | int | raw soil value (lower = wetter) |
| `soil_pct` | int | soil moisture, 0 (dry) to 100 (wet) |
| `raining` | bool | true while the plate is wet |
| `local_alert` | bool | true while the node's buzzer and red LED are on |
| `imu_ok` | bool | true when the MPU6050 is working |
| `tilt_deg` | float or null | degrees the node leans away from its installed position; null if `imu_ok` is false |
| `jolt_peak` | float or null | biggest knock in m/s² (periodic: since the last periodic message); null if `imu_ok` is false |

**Event names** (`event` field):

| Event | Meaning |
|---|---|
| `light_covered` | an LDR stayed far below its normal level for 2 s (covered) |
| `light_bright` | an LDR stayed far above its normal level for 1 s (e.g. a torch) |
| `light_at_night` | it is dark (night) and an LDR saw light for 1 s (e.g. a torch at night) |
| `light_clear` | all three LDRs are back to normal |
| `rain_start` / `rain_stop` | the rain plate became wet / dried |
| `jolt` | the node or pot was knocked (more than 4 m/s² away from normal gravity) |
| `tilt` | the node leans more than 30° from its installed position for 1 s |

**Timestamps:** the node has no real-time clock, so messages carry no date/time.
Please timestamp each message on the backend when it arrives.

## Commands (topic `niah/devices/<id>/cmd`)

Send either plain text or JSON, e.g. `silence` or `{"cmd":"silence"}`.

| Command | Effect |
|---|---|
| `silence` | stops the local buzzer/red LED and mutes it for 30 s |
| `test_alert` | runs the buzzer and red LED for 3 s |
| `calibrate` | node re-learns its normal light level and its installed position (do it in normal light, nothing covering the LDRs, node standing in place) |

## Quick test with Mosquitto

```
mosquitto_sub -h <broker-ip> -t "niah/#" -v
mosquitto_pub -h <broker-ip> -t "niah/devices/node-001/cmd" -m "test_alert"
```

## Adding more nodes

Flash the same firmware; change only `DEVICE_ID` (and Wi-Fi/broker settings if needed) in `config.h`.
No backend change is needed if it subscribes with the `+` wildcard.

export const ESP32_FIRMWARE_CODE = `/*
 * Sol Couvoirs — ESP32 Fail-Safe Monitoring Firmware
 * Architecture: XM-18 (Autonomous Control) + ESP32 (Monitoring / Telemetry / Alarms)
 * Safety Rule: NEVER connect 220V AC directly to ESP32 pins.
 *              Use PC817 Optocouplers or 220V Isolated Relays for GPIO 18 & GPIO 19.
 */

#include <WiFi.h>
#include <WebServer.h>
#include <HTTPClient.h>
#include <ArduinoOTA.h>
#include <Wire.h>
#include <Adafruit_SHT31.h>
#include <esp_task_wdt.h>
#include <time.h>

// ===== Configuration (inject via build_flags or WiFiManager in production) =====
#ifndef COUVOIR_ID
  #define COUVOIR_ID "sol-couvoir-01"
#endif
#ifndef WIFI_SSID
  #define WIFI_SSID "YOUR_FARM_WIFI"
#endif
#ifndef WIFI_PASS
  #define WIFI_PASS "YOUR_WIFI_PASSWORD"
#endif
#ifndef API_INGEST_URL
  #define API_INGEST_URL "https://your-sol-couvoirs-host/api/couvoirs/" COUVOIR_ID "/telemetry"
#endif

// ===== Hardware Pinout =====
constexpr uint8_t PIN_I2C_SDA       = 21; // SHT30 SDA (or swap GPIO 4 for DHT22)
constexpr uint8_t PIN_I2C_SCL       = 22; // SHT30 SCL
constexpr uint8_t PIN_HEATER_SENSE  = 18; // Isolated Optocoupler PC817 (Active LOW)
constexpr uint8_t PIN_TURNER_SENSE  = 19; // Isolated Optocoupler PC817 (Active LOW)
constexpr uint8_t PIN_BUZZER        = 23; // Active Buzzer (3.3V transistor driver)

// ===== Timing & Safety Thresholds =====
constexpr unsigned long LIVE_PUSH_INTERVAL_MS    = 5000UL;   // Every 5 seconds
constexpr unsigned long HISTORY_PUSH_INTERVAL_MS = 900000UL; // Every 15 minutes
constexpr uint32_t WDT_TIMEOUT_SEC               = 15;       // Hardware Watchdog

constexpr float TEMP_LOW_ALARM  = 36.8f;
constexpr float TEMP_HIGH_ALARM = 38.4f;
constexpr float HUM_LOW_ALARM   = 42.0f;
constexpr float HUM_HIGH_ALARM  = 80.0f;

Adafruit_SHT31 sht30 = Adafruit_SHT31();
WebServer server(80);

struct TelemetryState {
  bool sensorOk = false;
  float temp = 0.0f;
  float hum = 0.0f;
  bool heaterOn = false;
  bool turnerOn = false;
  bool alarm = false;
  uint32_t uptimeSec = 0;
  uint64_t updatedAtMs = 0;
} state;

unsigned long lastLivePush = 0;
unsigned long lastHistoryPush = 0;
unsigned long lastWifiAttempt = 0;

uint64_t getServerEpochMs() {
  struct timeval tv;
  gettimeofday(&tv, nullptr);
  if (tv.tv_sec < 1700000000) return (uint64_t)millis(); // fallback before NTP sync
  return ((uint64_t)tv.tv_sec * 1000ULL) + (tv.tv_usec / 1000ULL);
}

String buildJsonPayload() {
  String json = "{";
  json += "\\"couvoirId\\":\\"" + String(COUVOIR_ID) + "\\",";
  json += "\\"sensorOk\\":" + String(state.sensorOk ? "true" : "false") + ",";
  json += "\\"temp\\":" + String(state.sensorOk ? state.temp : 0.0f, 2) + ",";
  json += "\\"hum\\":" + String(state.sensorOk ? state.hum : 0.0f, 1) + ",";
  json += "\\"heaterOn\\":" + String(state.heaterOn ? "true" : "false") + ",";
  json += "\\"turnerOn\\":" + String(state.turnerOn ? "true" : "false") + ",";
  json += "\\"alarm\\":" + String(state.alarm ? "true" : "false") + ",";
  json += "\\"uptimeSec\\":" + String(state.uptimeSec) + ",";
  json += "\\"updatedAt\\":" + String((unsigned long long)state.updatedAtMs);
  json += "}";
  return json;
}

void readSensors() {
  float t = sht30.readTemperature();
  float h = sht30.readHumidity();

  if (isnan(t) || isnan(h) || t < -10.0f || t > 80.0f || h < 0.0f || h > 100.0f) {
    state.sensorOk = false;
  } else {
    state.sensorOk = true;
    state.temp = t;
    state.hum = h;
  }

  // Optocoupler PC817 outputs pull LOW when 220V load is active
  state.heaterOn = (digitalRead(PIN_HEATER_SENSE) == LOW);
  state.turnerOn = (digitalRead(PIN_TURNER_SENSE) == LOW);

  bool outOfRange = !state.sensorOk ||
                    state.temp < TEMP_LOW_ALARM || state.temp > TEMP_HIGH_ALARM ||
                    state.hum < HUM_LOW_ALARM   || state.hum > HUM_HIGH_ALARM;
  state.alarm = outOfRange;
  digitalWrite(PIN_BUZZER, state.alarm ? HIGH : LOW);

  state.uptimeSec = millis() / 1000UL;
  state.updatedAtMs = getServerEpochMs();
}

void handleApiStatus() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  server.sendHeader("Cache-Control", "no-store");
  server.send(200, "application/json", buildJsonPayload());
}

void ensureWifiConnected() {
  if (WiFi.status() == WL_CONNECTED) return;
  if (millis() - lastWifiAttempt < 10000UL) return;
  lastWifiAttempt = millis();
  WiFi.disconnect();
  WiFi.begin(WIFI_SSID, WIFI_PASS);
}

void pushCloudTelemetry(bool recordHistory) {
  if (WiFi.status() != WL_CONNECTED) return;
  HTTPClient http;
  String url = String(API_INGEST_URL) + (recordHistory ? "?history=1" : "");
  http.setTimeout(3500);
  http.begin(url);
  http.addHeader("Content-Type", "application/json");
  // Production: add Bearer device token from secure storage
  http.POST(buildJsonPayload());
  http.end();
}

void setup() {
  Serial.begin(115200);

  pinMode(PIN_HEATER_SENSE, INPUT_PULLUP);
  pinMode(PIN_TURNER_SENSE, INPUT_PULLUP);
  pinMode(PIN_BUZZER, OUTPUT);
  digitalWrite(PIN_BUZZER, LOW);

  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  sht30.begin(0x44);

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  configTime(0, 0, "pool.ntp.org", "time.google.com");

  server.on("/api/status", HTTP_GET, handleApiStatus);
  server.on("/api/status", HTTP_OPTIONS, []() {
    server.sendHeader("Access-Control-Allow-Origin", "*");
    server.sendHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    server.send(204);
  });
  server.begin();

  // Over-The-Air Firmware Updates
  ArduinoOTA.setHostname(COUVOIR_ID);
  ArduinoOTA.begin();

  // Enable Hardware Watchdog Timer
  esp_task_wdt_init(WDT_TIMEOUT_SEC, true);
  esp_task_wdt_add(nullptr);
}

void loop() {
  esp_task_wdt_reset();
  ArduinoOTA.handle();
  server.handleClient();
  ensureWifiConnected();

  unsigned long now = millis();
  if (now - lastLivePush >= LIVE_PUSH_INTERVAL_MS) {
    lastLivePush = now;
    readSensors();
    bool saveHistory = (now - lastHistoryPush >= HISTORY_PUSH_INTERVAL_MS) || state.alarm;
    if (saveHistory) lastHistoryPush = now;
    pushCloudTelemetry(saveHistory);
  }
}
`;

export const FIREBASE_RTDB_RULES = `{
  "rules": {
    "couvoirs": {
      "$couvoirId": {
        ".read": "auth != null && (root.child('members/' + $couvoirId + '/' + auth.uid).exists() || root.child('admins/' + auth.uid).val() === true)",
        "live": {
          ".write": "auth != null && (auth.token.deviceId === $couvoirId || root.child('admins/' + auth.uid).val() === true)",
          ".validate": "newData.hasChildren(['couvoirId','sensorOk','temp','hum','heaterOn','turnerOn','alarm','uptimeSec','updatedAt'])",
          "couvoirId": { ".validate": "newData.isString() && newData.val() === $couvoirId" },
          "sensorOk":  { ".validate": "newData.isBoolean()" },
          "temp":      { ".validate": "newData.isNumber() && newData.val() >= -10 && newData.val() <= 80" },
          "hum":       { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 100" },
          "heaterOn":  { ".validate": "newData.isBoolean()" },
          "turnerOn":  { ".validate": "newData.isBoolean()" },
          "alarm":     { ".validate": "newData.isBoolean()" },
          "uptimeSec": { ".validate": "newData.isNumber() && newData.val() >= 0" },
          "updatedAt": { ".validate": "newData.isNumber()" }
        },
        "history": {
          ".indexOn": ["ts"],
          "$pointId": {
            ".write": "auth != null && (auth.token.deviceId === $couvoirId || root.child('admins/' + auth.uid).val() === true)",
            ".validate": "newData.hasChildren(['ts','temp','hum','heaterOn','turnerOn','sensorOk','alarm'])"
          }
        },
        "alerts": {
          ".indexOn": ["ts"],
          ".write": "auth != null && (auth.token.deviceId === $couvoirId || root.child('members/' + $couvoirId + '/' + auth.uid).exists())"
        }
      }
    }
  }
}`;

export const TIMESCALEDB_MIGRATION_SQL = `-- Enterprise Migration Path: PostgreSQL + TimescaleDB
CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE couvoirs (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  branch          TEXT NOT NULL,
  capacity        INTEGER NOT NULL CHECK (capacity > 0),
  sensor_model    TEXT NOT NULL DEFAULT 'SHT30',
  temp_min        NUMERIC(4,2) NOT NULL DEFAULT 37.20,
  temp_max        NUMERIC(4,2) NOT NULL DEFAULT 37.90,
  hum_min         NUMERIC(4,1) NOT NULL DEFAULT 50.0,
  hum_max         NUMERIC(4,1) NOT NULL DEFAULT 60.0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE couvoir_telemetry (
  recorded_at     TIMESTAMPTZ NOT NULL,
  couvoir_id      TEXT NOT NULL REFERENCES couvoirs(id) ON DELETE CASCADE,
  sensor_ok       BOOLEAN NOT NULL,
  temp            NUMERIC(5,2) NOT NULL,
  hum             NUMERIC(5,1) NOT NULL,
  heater_on       BOOLEAN NOT NULL,
  turner_on       BOOLEAN NOT NULL,
  alarm           BOOLEAN NOT NULL,
  uptime_sec      INTEGER NOT NULL
);

SELECT create_hypertable('couvoir_telemetry', 'recorded_at');
CREATE INDEX idx_telemetry_couvoir_time ON couvoir_telemetry (couvoir_id, recorded_at DESC);

-- Automatic 48-hour retention policy (matches Sol Couvoirs dashboard policy)
SELECT add_retention_policy('couvoir_telemetry', INTERVAL '48 hours');`;

export const PINOUT_TABLE = [
  {
    pin: 'GPIO 21 / 22 (أو GPIO 4)',
    signal: 'I2C SDA/SCL (SHT30) أو DATA (DHT22)',
    direction: 'إدخال رقمي',
    isolation: 'لا يحتاج (3.3V منخفض الجهد)',
    note: 'الحساس المستقل لمراقبة الحرارة والرطوبة بعيداً عن تيار الهواء المباشر.',
  },
  {
    pin: 'GPIO 18',
    signal: 'حالة السخان (XM-18 Heater)',
    direction: 'إدخال (INPUT_PULLUP)',
    isolation: 'إلزامي: Optocoupler PC817 أو ريلاي معزول 220V',
    note: 'قراءة LOW تعني أن السخان في حالة تسخين نشط.',
  },
  {
    pin: 'GPIO 19',
    signal: 'حالة محرك التقليب (XM-18 Turner)',
    direction: 'إدخال (INPUT_PULLUP)',
    isolation: 'إلزامي: Optocoupler PC817 أو ريلاي معزول 220V',
    note: 'يتحقق من انتظام دورات التقليب الآلي للبيض.',
  },
  {
    pin: 'GPIO 23',
    signal: 'جرس الإنذار المحلي (Active Buzzer)',
    direction: 'إخراج رقمي (OUTPUT)',
    isolation: 'مقاومة + ترانزستور قيادة 2N2222 / S8050',
    note: 'ينطلق محلياً حتى عند انقطاع الإنترنت أو تعطل السحابة.',
  },
];

export const QA_CHECKLIST_ITEMS = [
  {
    id: 'qa-isolation',
    category: 'الأمان الكهربائي',
    title: 'التحقق من العزل الكهربائي الكامل (PC817 / Relay 220V) بين XM-18 وأطراف ESP32',
  },
  {
    id: 'qa-sensor-placement',
    category: 'الهندسة والعتاد',
    title: 'تثبيت حساس SHT30 بعيداً عن السخان وفتحة التهوية المباشرة وفي منتصف مستوى البيض',
  },
  {
    id: 'qa-calibration',
    category: 'المعايرة',
    title: 'معايرة قراءة الحساس المستقل مقابل ترمومتر زئبقي أو مرجعي بدقة ±0.1°C',
  },
  {
    id: 'qa-offline-30s',
    category: 'البرمجيات والاختبار',
    title: 'اختبار كشف الانقطاع التلقائي Offline بعد مرور 30 ثانية بدون تحديث بيانات',
  },
  {
    id: 'qa-audio-alarm',
    category: 'الإنذارات',
    title: 'اختبار الإنذار الصوتي (Web Audio API) وجرس Buzzer عند تجاوز 38.4°C أو عطل الحساس',
  },
  {
    id: 'qa-emi-test',
    category: 'التداخل الكهرومغناطيسي',
    title: 'اختبار استقرار قراءات ESP32 عند تشغيل وإطفاء السخانات ومحرك التقليب (EMI Test)',
  },
  {
    id: 'qa-power-recovery',
    category: 'الموثوقية',
    title: 'محاكاة انقطاع الكهرباء والإنترنت والتحقق من إعادة الاتصال التلقائي وعمل Watchdog',
  },
  {
    id: 'qa-4g-bandwidth',
    category: 'الأداء الميداني',
    title: 'التحقق من سرعة تحميل اللوحة واستقرار البث السحابي على شبكة 4G ضعيفة',
  },
  {
    id: 'qa-retention-48h',
    category: 'البيانات والأمن',
    title: 'التحقق من التنظيف التلقائي للسجلات الأقدم من 48 ساعة وتصدير ملف CSV سليم بالعربية',
  },
];
